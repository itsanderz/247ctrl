import {decodeArgs,meter,observe} from './continuity.mjs'
import {spawn,execFile} from 'node:child_process'
import {createInterface} from 'node:readline'

export const retryDelay = failures => failures>15?300000:Math.min(30000,2000 * 1.5 ** (failures-1))
export const playlist = (dir,{path=dir+'/queue.txt',realtime=true}={}) =>
 [...(realtime?['-re']:[]),'-stream_loop','-1','-f','concat','-safe','1','-i',path]
export const copy = ['-map','0:v:0','-map','0:a:0','-c','copy']
export const quiet = ['-hide_banner','-loglevel','error','-nostdin']

// Small, per-session trail for the operator. Only local status messages and
// counters go here, never FFmpeg stderr, names, URLs or command arguments.
function remember(job,message){
 job.history.unshift({at:Date.now(),message})
 if(job.history.length>12)job.history.pop()
}

// FFmpeg includes destination URLs, tokens and server-supplied text in errors.
// Only fixed messages can leave this classifier. A generic I/O error is ambiguous.
function publisherHint(text){
 if(/already (?:publishing|being published)|another publisher is active/i.test(text))return 'Destination reports another publisher. Check for an active stream.'
 if(/NetStream\.Publish\.BadName/i.test(text))return 'Publish rejected. Check the stream key and whether another publisher is active.'
 if(/authentication failed|invalid stream key|NetStream\.Publish\.Denied|401 Unauthorized|403 Forbidden/i.test(text))return 'Destination rejected publishing. Check authentication and stream permissions.'
 if(/failed to resolve hostname|name or service not known|temporary failure in name resolution/i.test(text))return 'Cannot resolve the destination host. Check the address and DNS.'
 if(/connection refused/i.test(text))return 'Destination connection refused. Check the address and port.'
 if(/connection timed out|operation timed out/i.test(text))return 'Destination connection timed out. Check network and platform status.'
 if(/connection reset by peer|broken pipe/i.test(text))return 'Destination connection lost. Check network and platform status.'
 return ''
}

// Sender cadence is a warning only. Never tear down a healthy socket on load alone.
export function cadence(expected){
 let base,slow=0,good=0,degraded=false
 return (now,frames)=>{
  if(!(expected>0&&frames>0))return
  if(!base){base={now,frames};return}
  if(now-base.now<10000)return
  const rate=1000*(frames-base.frames)/(now-base.now)
  base={now,frames}
  if(rate<expected*.92){slow++;good=0}else{good++;slow=0}
  if(slow>=3)degraded=true
  if(good>=2)degraded=false
  return {rate:Math.round(rate*10)/10,degraded}
 }
}

// Probe one receiver at a time. The oldest deadline wins, even during outages.
export function dueReceiver(jobs,now=performance.now()){
 if(jobs.some(j=>j.probe))return
 return jobs.filter(j=>j.status==='running'&&j.autoCheck&&j.monitor&&j.probeDue<=now)
  .sort((a,b)=>a.probeDue-b.probeDue)[0]
}
export function scheduleCheck(job,delay){
 if(!job.autoCheck)return
 job.probeDue=performance.now()+delay
 job.nextCheck=Date.now()+delay
}
export function recordCheck(job,ok){
 const clean=ok&&!job.issues.length
 job.missed=clean?0:(job.missed||0)+1
 job.needsCheck=!clean
 job.awaitingReceiver=false
 scheduleCheck(job,job.missed===1?15000:job.missed===2?60000:300000)
}

// Each output owns its timer and process. Only public counters enter API state.
export function supervise(output,dir,relay,note,remove,onFailed,expected=0){
 const job={name:output.name,frame:0,fps:0,updated:0,retries:0,failures:0,nextRetry:0,lastError:'',
  history:[],queueMs:0,queueBytes:0,peakQueueBytes:0,backpressureRestarts:0,congested:false}
 let proc,timer,watch,stopped=false,reason,downSince
 job.autoCheck=!!(output.monitor&&output.autoCheck)
 Object.defineProperty(job,'probeDue',{value:Infinity,writable:true})
 Object.defineProperties(job,{outputId:{value:output.id},monitor:{value:output.monitor},probe:{value:null,writable:true}})
 function resetProbe(){
  const old=job.probe
  job.probe=null
  old?.kill('SIGKILL')
  job.nextCheck=0;job.probeDue=Infinity
  // The first receiver result belongs to this connection, even when it
  // matches the last sample from the previous publishing session.
  job.lastVerified=undefined
  if(!job.needsCheck){job.issues=[];job.peakDriftMs=null}
  delete job.picture
  job.delivery=output.monitor?'unchecked':'unknown';job.checked=0
 }
 function start(){
  if(stopped||proc)return
  resetProbe()
  Object.assign(job,{status:'starting',started:Date.now(),outputUs:0,frame:0,updated:0,fps:0,nextRetry:0})
  reason=''
  const sample=cadence(expected)
  const began=performance.now()
  let progress=began
  job.degraded=false;job.rate=null
  const input=relay?['-analyzeduration','500000','-f','flv','-i','pipe:0']:playlist(dir)
  const target=!output.url?['-f','null','-']:output.url.startsWith('srt://')?
   ['-f','mpegts',output.url]:['-f','flv',output.url]
  proc=spawn('ffmpeg',[...quiet,'-threads','1','-progress','pipe:1',...input,...copy,...target],{windowsHide:true,stdio:[relay?'pipe':'ignore','pipe',output.url?'pipe':'ignore']})
  const child=proc
  let hint='',tail=''
  child.stderr?.on('data',chunk=>{
   if(stopped||child!==proc||hint)return
   // Bound retained text even if a peer never terminates its error line.
   const text=tail+chunk.toString('utf8',0,8192)
   hint=publisherHint(text)
   tail=hint?'':text.slice(-96)
  })
  // Measure how long the local pipe has been backed up, not network latency.
  // Brief bursts (including large keyframes) do not trigger a warning.
  let pressureSince
  let lastVideo,lastAudio
  const detach=relay?.subscribe(child,(bytes,now,overflow,video)=>{
   if(stopped||child!==proc)return
   const last=video?lastVideo:lastAudio
   if(video)lastVideo=now
   else lastAudio=now
   if(last!=null&&now-last>=180)job.packetGap={at:Date.now(),ms:Math.round(now-last),track:video?'video':'audio'}
   job.queueBytes=bytes
   job.peakQueueBytes=Math.max(job.peakQueueBytes,bytes)
   if(bytes>=256*1024)pressureSince??=now
   else pressureSince=undefined
   job.queueMs=pressureSince===undefined?0:Math.round(now-pressureSince)
   if(overflow){
    reason='Publisher queue exceeded 4 MiB'
    job.backpressureRestarts++
    return
   }
   const congested=job.queueMs>=1000
   if(congested!==job.congested){
    job.congested=congested
    const message=congested?'Publisher queue backed up. Check upload speed and CPU.':'Publisher queue cleared.'
    remember(job,message)
    note(message,congested?'warning':'info')
   }
  })
  child.on('error',()=>{if(child===proc&&!stopped)reason||='Could not launch FFmpeg'})
  createInterface({input:child.stdout}).on('line',line=>{
   // A dying publisher can still flush progress after its queue overflows.
   if(stopped||child!==proc||reason)return
   const [key,value]=line.split('=')
   if(key==='fps')job.fps=Number(value)
   // Some FFmpeg builds omit video counters for stream copy. Once real
   // frame counts are available, audio timestamps must not mask a video stall.
   const n=Number(value)
   if(!Number.isFinite(n))return
   if(key==='frame'&&n>job.frame)job.frame=n
   else if(key==='out_time_us'&&!job.frame&&n>job.outputUs)job.outputUs=n
   else return
   hint=tail=''
   progress=performance.now()
   if(!job.updated){
    scheduleCheck(job,job.retries?3000:10000)
    if(!job.retries)remember(job,'Sender started')
   }
   if(!job.updated&&job.retries){
    job.recoveredAt=Date.now()
    job.recoveryMs=Math.round(progress-downSince)
    job.outageAt=null
    remember(job,'Sender resumed after '+(job.recoveryMs/1000).toFixed(1)+' s')
    note('Output progress resumed.');job.lastError=''
   }
   job.updated=Date.now();job.status='running'
   const window=sample(progress,job.frame)
   if(window){
    if(window.degraded!==job.degraded){
     const message=window.degraded?'Frame rate low for 30 seconds. Check upload and CPU.':'Frame rate recovered.'
     remember(job,message)
     note(message,window.degraded?'warning':'info')
    }
    Object.assign(job,window)
   }
   if(progress-began>60000)job.failures=0
  })
  let stalled=false
  watch=setInterval(()=>{
   if(stopped||child!==proc)return
   if(performance.now()-progress>(job.updated?10000:20000)){
    if(!reason)stalled=!!job.updated
    reason||='Frame progress stalled';child.kill('SIGKILL')
   }
  },1000)
  child.once('close',code=>{
   clearInterval(watch);detach?.();proc=null;resetProbe()
   job.queueBytes=job.queueMs=0;job.congested=false
   if(stopped){remove(job);return}
   job.lastError=reason||hint||'Publisher exited ('+(code??'signal')+')'
   remember(job,job.lastError)
   // A silent stall starts at the last sender progress, including the time
   // spent waiting for the watchdog. Failed reconnects share that outage.
   if(job.outageAt==null){
    downSince=stalled?progress:performance.now()
    job.outageAt=stalled?job.updated:Date.now()
   }
   job.awaitingReceiver=job.autoCheck
   job.failures++
   if(!output.url&&!relay){
    job.status='failed';onFailed?.();note('Failed. Stop and check settings.','error');return
   }
   if(job.failures===16)note('Extended outage. Retrying every five minutes. Check the key and platform status.','warning')
   // One fast reconnect after a stable run. Retain backoff for bad endpoints.
   const delay=job.failures===1&&job.updated?500:Math.round(retryDelay(job.failures))
   job.status='retrying';job.nextRetry=Date.now()+delay;job.retries++
   // A manual retry may already have failed and scheduled a longer backoff.
   const next=setTimeout(()=>{if(timer===next)start()},delay)
   timer=next
   note(job.lastError+' • retry in '+Math.ceil(delay/1000)+'s','warning')
  })
 }
 Object.defineProperty(job,'retry',{value(){
  if(stopped||proc||job.status!=='retrying')throw Error('Wait for the next retry window.')
  remember(job,'Manual retry requested')
  clearTimeout(timer);note('Retry requested.');start()
 }})
 Object.defineProperty(job,'stop',{value(){
  if(stopped)return
  resetProbe();stopped=true;job.status='stopping';clearTimeout(timer);clearInterval(watch)
  if(!proc)return remove(job)
  proc.kill('SIGTERM')
  setTimeout(()=>proc?.kill('SIGKILL'),2500).unref()
 }})
 start()
 return job
}

// A short, operator-requested receiver sample. Decode both tracks, discard the
// content and require time to advance independently on each. Never log the URL.
// Compare a short sequence against several possible playback delays. A match
// suggests similar pictures only. Avoid definitive results for static scenes.
const thumbnail=['-map','0:v:0','-vf','fps=1,scale=16:9:flags=area,format=gray','-threads','1','-f','rawvideo']
export function comparePictures(actual,reference){
 const pixels=144
 const frames=Math.floor(actual.length/pixels)
 if(frames<5||reference.length<actual.length)return 'unknown'
 let best=Infinity,motion=0
 for(let i=pixels;i<frames*pixels;i++)motion+=Math.abs(actual[i]-actual[i-pixels])
 for(let j=0;j+frames*pixels<=reference.length;j+=pixels){
  let total=0
  for(let i=0;i<frames*pixels;i++)total+=Math.abs(actual[i]-reference[j+i])
  best=Math.min(best,total/(frames*pixels))
 }
 if(best>35)return 'different'
 if(best<12&&motion/((frames-1)*pixels)>2)return 'similar'
 return 'unknown'
}
export function verify(job,report=()=>{},reference=null){
 if(job.status!=='running'||!job.monitor||job.probe)throw Error('Start sending to a monitored output first.')
 const child=spawn('ffmpeg',['-nostdin','-nostats','-hide_banner','-rw_timeout','5000000',
  '-analyzeduration','3000000','-threads','2','-i',job.monitor,'-t','7',...decodeArgs(3,{receiver:true}),
  ...(reference?['-t','7',...thumbnail,'pipe:3']:[])],
  {stdio:reference?['ignore','pipe','pipe','pipe']:['ignore','pipe','pipe']})
 let sample=Buffer.alloc(0)
 if(reference){
  child.stdio[3].on('data',buf=>{if(sample.length<144*7)sample=Buffer.concat([sample,buf]).subarray(0,144*7)})
  child.stdio[3].on('error',()=>{})
  job.picture='checking'
 }
 job.probe=child;job.delivery='checking';job.nextCheck=0
 const m=meter()
 observe(child,m)
 let expired=false
 const timeout=setTimeout(()=>{expired=true;child.kill('SIGKILL')},15000)
 child.on('error',()=>{})
 child.once('close',code=>{
  clearTimeout(timeout)
  if(job.probe!==child)return
  job.probe=null;job.checked=Date.now()
  const incomplete=m.incompleteTrack()
  job.delivery=!expired&&code===0&&!incomplete&&m.advanced(3)?'confirmed':'unconfirmed'
  job.issues=[...m.seen]
  job.peakDriftMs=m.advanced(1)?m.peakMs:null
  recordCheck(job,job.delivery==='confirmed')
  const result=job.delivery==='confirmed'?'Receiver audio and video sampled':
   expired?'Receiver unconfirmed · sample timed out':
   incomplete?'Receiver unconfirmed · incomplete '+incomplete+' sample':'Receiver unconfirmed'
  const message=result+(job.issues.length?' · '+job.issues.join(', '):'')
  if(job.history[0]?.message!==message)remember(job,message)
  report(job.delivery==='confirmed')
  if(!reference)return
  job.picture='unknown'
  if(job.delivery!=='confirmed')return
  const checked=job.checked
  execFile('ffmpeg',[...quiet,'-protocol_whitelist','file','-ss',String(reference.start),'-threads','2','-i',reference.path,'-t','46',...thumbnail,'pipe:1'],
   {encoding:'buffer',timeout:15000,maxBuffer:16384},(err,buf)=>{
    if(err||job.checked!==checked||job.probe||!reference.current())return
    job.picture=comparePictures(sample,buf)
    reference.report(job.picture)
   })
 })
}
