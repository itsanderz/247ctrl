// One independent event loop per running channel. Packets, pipes and all
// renditions stay together. The dashboard only receives bounded snapshots.
import {Worker,workerData,parentPort} from 'node:worker_threads'
import {subscribe} from 'node:diagnostics_channel'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {createRelay,replaceReaders} from './relay.js'
import {removePlaylist} from './playlists.mjs'
import {supervise,scheduleCheck} from './supervisor.js'
import {createIncidentContext} from './incident-context.mjs'

const waiting=0,ready=1,installed=2,rejected=3,committing=4
const compact=clips=>clips.map(({id,frames,duration})=>({id,frames,duration}))
// Thread CPU excludes time spent waiting for storage or a CPU time slice.
// Older runtimes lack this counter. Diagnostics must never stop playback.
function loopSample(){
 let previous
 return ()=>{
  try{
   const usage=process.threadCpuUsage?.()
   if(!usage)return
   const total=usage.user+usage.system,last=previous
   previous=total
   if(last!==undefined&&total>=last)return Math.round((total-last)/100)/10
  }catch{previous=undefined}
 }
}
function signal(gate,value){
 Atomics.store(gate,0,value)
 Atomics.notify(gate,0)
}

// The filesystem scan yields. Its finalizer expires at the next event-loop
// turn. Only after the engine rechecks every candidate may the dashboard
// promote files. The engine then adopts all renditions or rolls them back.
async function reserve(gate){
 if(Atomics.compareExchange(gate,0,waiting,ready)!==waiting)throw Error('Switch cancelled')
 Atomics.notify(gate,0)
 // The old feed must keep draining while the dashboard is replacing
 // files. Expire only an unclaimed reservation. Each change owns a new
 // gate, and the stored verdict also covers notifications we missed.
 await Atomics.waitAsync(gate,0,ready,80).value
 if(Atomics.compareExchange(gate,0,ready,rejected)===committing)
  await Atomics.waitAsync(gate,0,committing).value
 if(Atomics.load(gate,0)!==installed)throw Error('Switch cancelled')
}

function run({pulse}){
 const readers=[],jobs=new Map()
 const send=value=>parentPort.postMessage(value)
 const note=(message,level)=>send({note:message,level})
 let pending,stopping=false,inFlight=false,beat=performance.now(),delay
 subscribe('child_process',({process:child})=>{
  child.once('spawn',()=>{
   send({started:child.pid})
   child.once('close',()=>send({ended:child.pid}))
  })
 })
 function snapshot(){
  return {states:readers.map(r=>r.state),jobs:[...jobs].map(([id,job])=>[id,{...job}]),delay}
 }
 const sample=loopSample()
 sample()
 const clock=setInterval(()=>{
  const now=performance.now()
  const threadCpuMs=sample()
  if(now-beat>250)delay={at:Date.now(),ms:now-beat,threadCpuMs}
  beat=now
  Atomics.add(pulse,0,1)
  if(!inFlight){
   inFlight=true
   send({snapshot:snapshot()})
  }
 },50)
 function change({id,entries,options,gate,began}){
  const group=entries.map(({index,path})=>({reader:readers[index],path}))
  const task=pending={id,gate}
  function done(ok,cancelled){
   if(pending!==task)return
   pending=null
   if(!ok){
    // Reader loss before claim revokes readiness. After claim the disk
    // verdict belongs to the dashboard. Do not reopen a partially replaced
    // list or report rollback. Exit this worker so verified recovery uses
    // the final verdict after the dashboard returns from its transaction.
    const status=Atomics.compareExchange(gate,0,ready,rejected)
    if(!stopping&&(status===committing||status===installed))process.exit(1)
    signal(gate,rejected)
   }
   // Adoption clears the old playhead. The held keyframes populate the
   // new playheads synchronously when the whole group is released. Never
   // publish the intermediate state with no current recording.
   const complete=()=>send({complete:id,ok,cancelled,snapshot:snapshot()})
   if(ok)queueMicrotask(complete)
   else complete()
  }
  try{
   if(options.when==='end'&&readers[0].state.clip?.began!==began)return done(false,false)
   replaceReaders(group,()=>reserve(gate),done,{...options,continuous:true,validate:signal=>new Promise(resolve=>{
    task.resume=()=>resolve(()=>{})
    signal.addEventListener('abort',()=>resolve(null),{once:true})
    send({validate:id})
   })})
  }catch{done(false,false)}
 }
 parentPort.on('message',m=>{
  if(stopping)return
  if(m.ack){inFlight=false;return}
  if(m.reader){
   const {dir,url,policy,fps,clips,rehearse,resume}=m.reader
   readers.push(createRelay(dir,url,note,policy,fps,clips,rehearse,resume,
    (privateList,opened)=>send({privateList,opened})))
  }else if(m.output){
   const {id,output,dir,index,fps}=m
   const job=supervise(output,dir,readers[index],(message,level)=>send({note:message,level,id}),
    ()=>{jobs.delete(id);send({removed:id})},()=>send({failed:id}),fps)
   jobs.set(id,job)
  }else if(m.replace)change(m.replace)
  else if(m.checked&&pending?.id===m.checked)pending.resume?.()
  else if(m.cancel&&pending?.id===m.cancel)readers[0].cancel()
  else if(m.retry){try{jobs.get(m.retry)?.retry()}catch{/* automatic retry won */}}
  else if(m.remove)jobs.get(m.remove)?.stop()
  else if(m.stop){
   stopping=true
   clearInterval(clock)
   for(const r of readers)r.stop()
   for(const job of jobs.values())job.stop()
   parentPort.close()
  }
 })
}
if(workerData?.playoutEngine)run(workerData)

function running(pid){
 try{process.kill(pid,0)}catch(e){return e.code!=='ESRCH'}
 // A terminated Worker can leave unreaped children on Linux. kill(pid,0)
 // succeeds for zombies even though their pipes and sockets are closed.
 // Only a definitive exit permits replacement. A process name can contain
 // spaces or parentheses, so locate the end of comm before reading state.
 if(process.platform==='linux'){
  try{
   const stat=readFileSync('/proc/'+pid+'/stat','utf8')
   const end=stat.lastIndexOf(')')
   if(end>0&&stat.slice(end+1,end+4)===' Z ')return false
  }catch{/* Unknown status. Recheck on the next recovery tick. */}
 }
 return true
}

export function createEngine(note,rebuild,{timeout=5000,incidents=[],onFault}={}){
 const readers=[],jobs=new Map(),children=new Set(),privateLists=new Set()
 const pulse=new Int32Array(new SharedArrayBuffer(4))
 const lifetime=new AbortController()
 const context=createIncidentContext({dir:()=>readers[0]?.config.dir,signal:lifetime.signal})
 let thread,stopping=false,restarting=false,change,serial=0,timer,shutdown
 let lastTick=performance.now(),lastPulse=0,lastBeat=lastTick,failures=0,started=lastTick,lastDelay,draining
 let sampled=lastTick,cpu=process.cpuUsage(),cpuPct
 const send=msg=>thread?.postMessage(msg)
 function incident(kind,ms,slot,at=Date.now(),threadCpuMs){
  const buffer=readers[0]?.state.buffer
  incidents.unshift({at,kind,ms:Math.round(ms),slot,cpuPct,threadCpuMs,rssMiB:Math.round(process.memoryUsage.rss()/1048576),
   context:context.snapshot(at,ms,threadCpuMs),
   reserveMs:buffer?.aheadMs,underruns:buffer?.underruns,slowReads:buffer?.slowReads,
   queueBytes:Math.max(0,...[...jobs.values()].map(j=>j.job.queueBytes||0))})
  if(incidents.length>20)incidents.pop()
 }
 function finish(ok,cancelled=false){
  const task=change
  if(!task)return
  change=null
  task.abort.abort()
  if(!ok)signal(task.gate,rejected)
  for(const reader of readers){
   delete reader.state.pending
   reader.state.update=ok?'applied':cancelled?'cancelled':'rejected'
   if(ok){reader.config.clips=task.clips;reader.config.resume=null}
  }
  task.done(ok,cancelled)
 }
 function cancel(){
  if(!change||change.committed)throw Error('The planned change is no longer pending.')
  send({cancel:change.id})
  finish(false,true)
 }
 async function validate(task){
  try{
   const finalize=await task.validate(task.abort.signal)
   if(task!==change||stopping||typeof finalize!=='function')throw Error()
   send({checked:task.id})
   // No disk or requests in this short rendezvous, just the worker's
   // in-memory readiness check. A late response cannot authorize a cut.
   Atomics.wait(task.gate,0,waiting,80)
   if(task.when==='time'&&Date.now()<task.at)throw Error()
   if(Atomics.compareExchange(task.gate,0,ready,committing)!==ready)throw Error()
   const cpu=loopSample()
   cpu()
   const started=performance.now()
   try{
    task.commit(finalize)
    task.committed=true
    signal(task.gate,installed)
   }finally{
    const elapsed=performance.now()-started
    if(elapsed>=100)incident(task.committed?'queue-commit':'queue-rollback',elapsed,undefined,Date.now(),cpu())
   }
  }catch(error){
   if(task!==change)return
   if(error?.playlistRollbackFailed){
    // Disk may contain mixed renditions. The exit handler rebuilds all
    // lists from the last accepted queue before any publisher can restart.
    restarting=true
    void thread.terminate()
    return
   }
   signal(task.gate,rejected)
   send({cancel:task.id})
   finish(false)
  }
 }
 function replace(entries,commit,done,options){
  const {when,at,persistent,restore,single}=options
  if(stopping||restarting||change||!restore&&readers.some(r=>r.state.backup!=='ready'))
   throw Error('Wait for the current playlist to be ready.')
  if(when==='end'&&readers.some(r=>!r.state.clip))throw Error('The current clip length is unknown. Use Apply now.')
  const id=randomUUID(),gate=new Int32Array(new SharedArrayBuffer(4)),clips=compact(options.clips)
  change={id,when,at,clips,commit,done,gate,validate:options.validate,abort:new AbortController()}
  for(const r of readers){
   r.state.pending={id,when,persistent,at:when==='time'?at:null}
   r.state.update=when==='now'?'checking':'scheduled'
  }
  send({replace:{id,began:readers[0].state.clip?.began,entries:entries.map(({reader,path})=>({index:reader.index,path})),
   options:{when,at,persistent,restore,single,clips},gate}})
 }
 function resetProbe(job){
  const old=job.probe
  job.probe=null;old?.kill('SIGKILL')
  job.nextCheck=0;job.probeDue=Infinity
  job.delivery=job.monitor?'unchecked':'unknown'
  delete job.lastVerified;delete job.picture
  job.checked=0
  if(!job.needsCheck){job.peakDriftMs=null;job.issues=[]}
 }
 function remove(id){
  const item=jobs.get(id)
  if(item){jobs.delete(id);resetProbe(item.job);item.remove(item.job)}
 }
 function reflect(snapshot){
  if(snapshot.delay&&snapshot.delay.at!==lastDelay){
   lastDelay=snapshot.delay.at
   incident('playback-loop',snapshot.delay.ms,undefined,lastDelay,snapshot.delay.threadCpuMs)
  }
  snapshot.states.forEach((state,i)=>{
   const r=readers[i]
   if(!r)return
   // The dashboard owns the public switch token. Never resurrect a
   // cancelled plan from a snapshot already in transit.
   if(change)state.pending={...r.state.pending,...(state.pending?.deferred?{deferred:true}:{})}
   else{
    if(r.state.update)state.update=r.state.update
    delete state.pending
   }
   r.state=state
  })
  for(const [id,info] of snapshot.jobs){
   const item=jobs.get(id)
   if(!item||item.stopped)continue
   const {job}=item
   if(info.packetGap&&info.packetGap.at!==job.packetGap?.at)
    incident('publisher-'+info.packetGap.track,info.packetGap.ms,id,info.packetGap.at)
   const active=info.status==='running',was=job.status==='running'
   if(was&&!active)resetProbe(job)
   const {autoCheck,nextCheck,delivery,issues,checked,peakDriftMs,awaitingReceiver,history,...sender}=info
   const alerts=job.history.filter(e=>e.message.startsWith('Receiver '))
   Object.assign(job,{outageAt:null,packetGap:undefined},sender)
   job.history=[...history,...alerts].sort((a,b)=>b.at-a.at).slice(0,12)
   if(!active&&info.outageAt)job.awaitingReceiver=job.autoCheck
   if(active&&!was)scheduleCheck(job,job.retries?3000:10000)
  }
 }
 function spawn(){
  lastBeat=started=performance.now()
  lastPulse=Atomics.load(pulse,0)
  thread=new Worker(new URL(import.meta.url),{workerData:{playoutEngine:true,pulse},execArgv:[]})
  thread.on('message',m=>{
   if(m.started)children.add(m.started)
   if(m.ended)children.delete(m.ended)
   if(m.privateList){
    if(m.opened)privateLists.add(m.privateList)
    else privateLists.delete(m.privateList)
   }
   if(m.removed)remove(m.removed)
   if(stopping||restarting)return
   if(m.snapshot){
    reflect(m.snapshot)
    if(!m.complete)send({ack:true})
   }
   if(m.note)(m.id?jobs.get(m.id)?.notify:note)?.(m.note,m.level)
   if(m.failed)jobs.get(m.failed)?.failed()
   if(m.validate&&m.validate===change?.id)void validate(change)
   if(m.complete&&m.complete===change?.id)finish(m.ok,m.cancelled)
  })
  let workerError
  thread.on('error',error=>{
   workerError=error
   incident('engine-error',performance.now()-lastBeat)
  })
  thread.once('exit',exitCode=>{
   thread=null
   clearTimeout(shutdown)
   // A terminated worker cannot run the FFmpeg close handlers. Reclaim
   // only its private Windows reader copies, never a staged queue file.
   for(const file of privateLists)removePlaylist(file,note)
   privateLists.clear()
   if(stopping){for(const id of jobs.keys())remove(id);return}
   try{onFault?.(workerError?'error':restarting?'watchdog':'exit',workerError,exitCode)}catch{}
   restarting=true
   if(change){
    // If the files were promoted but adoption was not acknowledged,
    // the old playhead is meaningless in the newly committed queue.
    if(change.committed)for(const reader of readers)delete reader.state.clip
    finish(!!change.committed)
   }
   draining=performance.now()
   for(const {job} of jobs.values()){
    resetProbe(job)
    job.awaitingReceiver=job.autoCheck
    job.status='retrying';job.updated=0
   }
   for(const reader of readers)reader.state.backup='offline'
   incident('engine-exit',performance.now()-lastBeat)
   note('Playback stopped responding. Checking the queue before reconnecting.','warning')
   if(performance.now()-started>60000)failures=0
   timer=setTimeout(recover,Math.min(30000,500*2**Math.min(failures++,6)))
  })
  for(const r of readers)send({reader:r.config})
  for(const item of jobs.values())if(!item.stopped)send(item.params)
 }
 async function recover(){
  if(stopping)return
  // A killed worker closes both pipe ends. Never overlap a publisher that
  // is still finishing a socket write. Never signal a recycled process ID.
  for(const pid of children)if(!running(pid))children.delete(pid)
  if(children.size){
   if(performance.now()-draining>=10000){
    note('Waiting for the previous media processes to close before reconnecting.','warning')
    draining=Infinity
   }
   timer=setTimeout(recover,500)
   return
  }
  try{
   const index=(readers[0]?.state.clip?.position||1)-1
   await rebuild(index,lifetime.signal)
   if(stopping)return
   for(const r of readers){
    r.config.resume={index,frame:0}
    r.state={backup:'warming',source:'waiting',live:r.config.url?'connecting':'inactive'}
   }
   restarting=false
   spawn()
   note('Playback restarted from the current recording. Check destination previews.')
  }catch{
   if(stopping)return
   note('Playback recovery is waiting for the verified recordings.','warning')
   timer=setTimeout(recover,10000)
  }
 }
 spawn()
 const sample=loopSample()
 sample()
 const watch=setInterval(()=>{
  const now=performance.now(),beat=Atomics.load(pulse,0)
  const threadCpuMs=sample()
  if(now-sampled>=1000){
   const usage=process.cpuUsage()
   cpuPct=Math.round((usage.system+usage.user-cpu.system-cpu.user)/(10*(now-sampled)))
   cpu=usage;sampled=now
  }
  if(now-lastTick>400)incident('dashboard-loop',now-lastTick,undefined,Date.now(),threadCpuMs)
  lastTick=now
  if(!thread||restarting)return
  if(beat!==lastPulse){
   lastPulse=beat;lastBeat=now
  }else if(now-lastBeat>timeout){
   restarting=true
   incident('engine-timeout',now-lastBeat)
   void thread.terminate()
  }
 },100)
 function reader(dir,url,policy,fps,clips,rehearse,resume){
  const config={dir,url,policy,fps,clips:compact(clips),rehearse,resume}
  const r={index:readers.length,state:{backup:'warming',source:'waiting',live:url?'connecting':'inactive'},
   config,cancel,replace:(path,commit,done,opts)=>replace([{reader:r,path}],commit,done,{...opts,single:true})}
  readers.push(r)
  send({reader:config})
  return r
 }
 function publish(output,dir,reader,notify,removeJob,failed,fps){
  const id=++serial
  const job={name:output.name,status:'starting',frame:0,updated:0,retries:0,history:[],autoCheck:!!(output.monitor&&output.autoCheck)}
  Object.defineProperties(job,{outputId:{value:output.id},monitor:{value:output.monitor},
   probe:{value:null,writable:true},probeDue:{value:Infinity,writable:true},
   retry:{value(){
    if(job.status!=='retrying'||restarting)throw Error('Wait for the next retry window.')
    send({retry:id})
   }},
   stop:{value(){
    const item=jobs.get(id)
    if(!item||item.stopped)return
    item.stopped=true;job.status='stopping'
    resetProbe(job)
    if(thread)send({remove:id})
    else remove(id)
   }}})
  resetProbe(job)
  const params={id,output:{name:output.name,url:output.url},dir,index:reader.index,fps}
  jobs.set(id,{job,params,notify,remove:removeJob,failed})
  send(params)
  return job
 }
 return {reader,publish,replace,incidents,stop(){
  if(stopping)return
  stopping=true
  clearInterval(watch);clearTimeout(timer)
  lifetime.abort()
  if(change)finish(!!change.committed,true)
  if(thread){
   send({stop:true})
   shutdown=setTimeout(()=>void thread?.terminate(),3500)
  }else for(const id of jobs.keys())remove(id)
 }}
}
