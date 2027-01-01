// node scripts/benchmark-playout.mjs [--seconds 120] [--archive [--recovery]]
// Recovery adds 70 seconds without edits, searches or votes, then 30 seconds of load.
// --stress saturates archive edits and searches with recovery every ten minutes.
// --endurance runs continuously for 48 hours by default. It includes the
// archive and hourly idle/reload cycles. See docs/ARCHITECTURE.md.
// Add --switch-faults for recurring delayed queue commits and rollbacks, or
// --certify on an isolated host for an uninjected run of at least 48 hours.
// Requires FFmpeg + FFprobe on PATH. All data and RTMP endpoints are temporary.
import assert from 'node:assert/strict'
import {execFile,fork,spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {subscribe} from 'node:diagnostics_channel'
import {once} from 'node:events'
import fs,{linkSync} from 'node:fs'
import {copyFile,mkdtemp,readFile,rm,stat,writeFile} from 'node:fs/promises'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {basename,dirname,join,resolve} from 'node:path'
import {createInterface} from 'node:readline'
import {Readable} from 'node:stream'
import {setTimeout as wait} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {runInNewContext} from 'node:vm'
import {playoutPlan,recoveryCycles,reserveBenchmark} from './playout-plan.mjs'
import {dashboardTiming,gateFailures,incidentReport} from './playout-gates.mjs'

const run=promisify(execFile),loopback='127.0.0.1',mib=1024**2
const rounded=n=>Math.round(n*10)/10
const now=()=>performance.now()
const alive=p=>p.pid&&p.exitCode===null&&p.signalCode===null
const isHost=process.send&&process.argv[2]==='--host'
const plan=playoutPlan(process.argv.slice(isHost?3:2))
const {endurance,stress,timed,archive,recovery}=plan
const caption=text=>'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n'+text+'\n'

// Compare intervals across the server and test driver using UTC start times.
// Durations use monotonic clocks. Keep one peak per kind, never a trace of
// every request, frame or filesystem call over a multi-day run.
function record(peaks,kind,began,ms,detail){
 if(!peaks[kind]||peaks[kind].ms<ms)peaks[kind]={at:Math.round(performance.timeOrigin+began),ms,...detail}
}
function report(peaks){
 return Object.fromEntries(Object.entries(peaks).map(([kind,event])=>
  [kind,{...event,at:new Date(event.at),ms:rounded(event.ms)}]))
}

// Only the disposable benchmark host is instrumented. Do not log filenames,
// serialized state or request bodies. Distinguish the source of state renames.
function observeSyncIO(){
 let peaks={}
 for(const method of ['writeFileSync','renameSync']){
  const original=fs[method]
  fs[method]=function(file,...args){
   const began=now()
   try{return original.call(this,file,...args)}
   finally{
    const ms=now()-began
    if(ms>=25){
     const name=typeof file==='string'?basename(file):''
     const category=name.startsWith('activity.json')?'activity':
      name==='state.json.tmp'?'state':name.startsWith('state.json.history-')?'history':
      name.startsWith('state.json.rating-')?'rating':name.startsWith('state.json.captions-')||
      /\.(vtt|caption-source)\./.test(name)?'captions':'other'
     record(peaks,method,began,ms,{category})
    }
   }
  }
 }
 return ()=>{const result=peaks;peaks={};return result}
}

// Run the actual server in a separate process. Track its own children only.
async function host(){
 const workers=new Set()
 let media={}
 const playback=new WeakSet()
 const {observeEngine,installDelays}=await import('./playout-delays.mjs')
 const delays=plan.slowDisk?installDelays():null
 let engineStalls=0,lastDelay
 observeEngine(plan.slowReader,worker=>{
  playback.add(worker)
  worker.on('message',m=>{if(m.started)workers.add(m.started);if(m.ended)workers.delete(m.ended)})
  worker.on('message',m=>{
   const delay=m.snapshot?.delay
   if(delay&&delay.at!==lastDelay){
    lastDelay=delay.at
    if(!media.playbackLoop||media.playbackLoop.ms<delay.ms)
     media.playbackLoop={at:delay.at-Math.round(delay.ms),ms:delay.ms,threadCpuMs:delay.threadCpuMs}
   }
   if(!m.measurement)return
   const {peaks,stalls}=m.measurement
   engineStalls=stalls
   for(const [kind,event] of Object.entries(peaks))
    if(!media[kind]||media[kind].ms<event.ms)media[kind]=event
  })
 })
 let dashboardHold
 process.on('message',m=>{
  if(plan.stallDashboard&&m==='block-dashboard'){
   const start=now()
   Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,3500)
   dashboardHold={at:performance.timeOrigin+start,ms:now()-start}
  }
 })
 subscribe('child_process',({process:child})=>{
  child.once('spawn',()=>workers.add(child.pid))
  child.once('close',()=>workers.delete(child.pid))
 })
 process.once('disconnect',()=>process.emit('SIGTERM'))
 // Exclude the long-lived playback worker. Observe archive retirement even on
 // Node versions without getHeapStatistics. Never force a collection.
 let thread,heap,pending=false
 if(recovery)process.on('worker',worker=>queueMicrotask(()=>{
  if(playback.has(worker))return
  thread=worker
  heap=null
  worker.once('exit',()=>{if(thread===worker)thread=heap=null})
 }))
 async function sampleHeap(worker){
  pending=true
  try{
   const {total_heap_size,used_heap_size,external_memory}=await worker.getHeapStatistics()
   if(thread===worker)heap={heapTotal:total_heap_size,heapUsed:used_heap_size,external:external_memory}
  }catch(error){
   if(error.code!=='ERR_WORKER_NOT_RUNNING')throw error
  }finally{pending=false}
 }
 const switches=plan.switchFaults?(await import('./playout-switches.mjs')).installSwitchFaults():null
 const syncIO=observeSyncIO()
 const injected=()=>switches?switches():dashboardHold?{recentHolds:[dashboardHold]}:
  plan.slowReader?{...delays?.(),stalls:engineStalls}:delays?.()
 await import('../server.js')
 let heartbeat=now(),delay=0,delayAt
 setInterval(()=>{
  const t=now()
  if(t-heartbeat>delay){
   delay=t-heartbeat
   delayAt=Math.round(performance.timeOrigin+heartbeat)
  }
  heartbeat=t
 },10).unref()
 setInterval(()=>{
  const {system,user}=process.cpuUsage()
  // Keep RSS and heartbeat sampling independent of a busy search thread.
  if(thread?.getHeapStatistics&&!pending)void sampleHeap(thread)
  const memory=recovery?{...process.memoryUsage(),threadId:thread?.threadId,heap,
   resources:process.getActiveResourcesInfo().length}:{rss:process.memoryUsage.rss()}
  if(process.connected)process.send({time:now(),sampleAt:performance.timeOrigin+now(),delay,delayAt,media,syncIO:syncIO(),injected:injected(),cpu:(system+user)/1e6,...memory,pids:[...workers]})
  media={}
  delay=0
 },250).unref()
}

async function ports(){
 const sockets=[]
 try{
  for(let i=0;i<6;i++){
   const socket=createServer()
   sockets.push(socket)
   await once(socket.listen(0,loopback),'listening')
  }
  return sockets.map(socket=>socket.address().port)
 }finally{for(const socket of sockets)socket.close()}
}

// OS counters for the reader + publishers and sinks. CPU is % of one core.
async function sample(pids,options){
 try{
  let rows
  if(process.platform==='win32'){
   const command='Get-Process -Id '+pids.join(',')+' | Select-Object Id,WorkingSet64,CPU | ConvertTo-Json -Compress'
   const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],options)
   rows=JSON.parse(stdout).map(({Id,WorkingSet64,CPU})=>({id:Id,rss:WorkingSet64,cpu:CPU}))
  }else{
   const hz=Number((await run('getconf',['CLK_TCK'],options)).stdout)
   rows=await Promise.all(pids.map(async id=>{
    const data=await readFile('/proc/'+id+'/stat','utf8')
    const fields=data.slice(data.lastIndexOf(')')+2).split(' ')
    const status=await readFile('/proc/'+id+'/status','utf8')
    return {id,cpu:(+fields[11]+ +fields[12])/hz,rss:Number(status.match(/VmRSS:\s+(\d+)/)[1])*1024}
   }))
  }
  return {time:now(),rows}
 }catch{return null}
}
function usage(start,end,ids){
 if(!start||!end||!ids.length)return null
 const sum=(s,key)=>ids.reduce((n,id)=>n+s.rows.find(r=>r.id===id)?.[key],0)
 const cpu=(sum(end,'cpu')-sum(start,'cpu'))*100000/(end.time-start.time)
 const rss=sum(end,'rss')/mib
 return Number.isFinite(cpu+rss)?{cpuPct:rounded(cpu),rssMiB:rounded(rss)}:null
}

async function benchmark(seconds){
 const [port,...sinks]=await ports(),base='http://'+loopback+':'+port
 const outputs=sinks.map((p,i)=>({id:randomUUID(),name:'Sink '+i,url:'rtmp://'+loopback+':'+p+'/live/fixture'}))
 // FFmpeg concat treats # and ? in the base path as URL delimiters.
 const parent=/[#?]/.test(tmpdir())?import.meta.dirname:tmpdir()
 assert(!/[#?]/.test(parent),'Choose a temp path without # or ?')
 const dir=await mkdtemp(join(parent,'247-playout-'))
 const env={PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,SystemDrive:process.env.SystemDrive,
  TMP:dir,TEMP:dir,TMPDIR:dir,DATA_DIR:dir,BIND:loopback,PORT:String(port),NO_BROWSER:'1',SHARED_READER:'1'}
 if(process.env.UV_THREADPOOL_SIZE)env.UV_THREADPOOL_SIZE=process.env.UV_THREADPOOL_SIZE
 const options={env,windowsHide:true,timeout:8000}
 const receivers=[],children=[],controller=new AbortController()
 let server,stats,peak=0,problem,queued,poll,done=false,heartbeat=0,stopSwitches,health,lease
 const dashboard=dashboardTiming(plan)
 let peaks={},windowPeaks={},tick=now(),firstSearch='startup'
 // A host IPC sample may arrive after the response. Retain a small ring of
 // completed requests as well as those in flight when observing a long gap.
 const active=new Set(),recent=[]
 function observe(kind,began,ms,detail){
  if(done||ms<=0||ms<=(windowPeaks[kind]?.ms??0))return
  if(ms>=100&&['video','audio','host','driver','writeFileSync','renameSync'].includes(kind)){
   let longest=0
   for(const request of [...recent,...active]){
    const end=request.end??now()
    const overlap=Math.min(began+ms,end)-Math.max(began,request.start)
    if(overlap>longest){
     longest=overlap
     detail={...detail,overlappingRequest:request.kind,overlapMs:rounded(overlap)}
    }
   }
  }
  record(windowPeaks,kind,began,ms,detail)
  record(peaks,kind,began,ms,detail)
 }
 const pulse=setInterval(()=>{
  const t=now()
  observe('driver',tick,t-tick)
  tick=t
 },10).unref()
 async function measure(kind,action){
  const request={kind,start:now()}
  active.add(request)
  try{return await action()}
  finally{
   request.end=now()
   active.delete(request)
   if(recent.length===32)recent.shift()
   recent.push(request)
   observe(kind,request.start,request.end-request.start)
   if(kind==='dashboard'&&!done)dashboard.observe('http',performance.timeOrigin+request.start,request.end-request.start)
  }
 }
 const fail=e=>{if(!done)problem??=e}
 const interrupted=()=>fail(Error('Benchmark interrupted'))
 process.once('SIGINT',interrupted)
 process.once('SIGTERM',interrupted)
 const track=p=>{
  children.push(p)
  p.once('error',fail)
  p.once('exit',()=>fail(Error('Unexpected process exit: '+basename(p.spawnfile))))
  return p
 }
 // A slow volume must not freeze every receiver timestamp in the test
 // driver. Keep a single outstanding stop-file query, outside the hot path.
 const stopFile=timed&&process.env.PLAYOUT_STOP_FILE
 let stopTimer
 async function checkStop(){
  if(!stopFile)return
  try{await stat(stopFile)}
  catch(error){
   if(error.code==='ENOENT')return
   throw error
  }
  throw Error('Test stopped by operator.')
 }
 function watchStop(){
  if(stopFile&&!done)stopTimer=setTimeout(()=>checkStop().then(watchStop,fail),500).unref()
 }
 function check(){if(problem)throw problem}
 async function incidents(){
  if(!server||!alive(server)||!stats)return null
  // A failed benchmark has a latched error that disables api(). Keep the
  // original failure even if the isolated dashboard cannot be reached.
  try{
   const response=await fetch(base+'/api/diagnostics',{redirect:'error',signal:AbortSignal.timeout(1500)})
   if(response.ok)return incidentReport(await response.json())
  }catch{}
  return null
 }
 async function api(path,data){
  check()
  assert(alive(server),'Server stopped')
  const request=data?{method:'POST',headers:{'X-247':'1','Content-Type':'application/json'},body:JSON.stringify(data)}:{}
  const kind=path==='editorial'?'search':path==='public/rate'?'rating':path==='public/react'?'reaction':path
  return measure(kind,async()=>{
   const response=await fetch(base+'/api/'+path,{...request,redirect:'error',signal:AbortSignal.timeout(5000)})
   const body=await response.json()
   assert(response.ok,path+' failed: '+(body.error||response.status))
   return body
  })
 }
 let edits=0,searches=0,previous,peakSearchMs=0,windowSearchMs=0
 const memory=[]
 let low=Infinity,high=0
 function heapMiB({heapTotal,heapUsed,external}){
  return {heapTotal:rounded(heapTotal/mib),heapUsed:rounded(heapUsed/mib),external:rounded(external/mib)}
 }
 async function snapshot(phase,began,initialEdits,initialSearches){
  if(!recovery)return
  const row={phase,seconds:rounded((now()-began)/1000),edits:edits-initialEdits,searches:searches-initialSearches,
   rssMinMiB:rounded(low/mib),rssPeakMiB:rounded(high/mib),rssEndMiB:rounded(stats.rss/mib),
   mainEndMiB:heapMiB(stats),workerId:stats.threadId??null,workerEndMiB:stats.heap?heapMiB(stats.heap):null,
   timing:report(windowPeaks)}
  const status=health?.(now(),false)
  const line=timed&&JSON.stringify({at:new Date(),mode:plan.mode,...row,resources:stats.resources,children:stats.pids.length,
   maxSearchMs:rounded(windowSearchMs),injected:stats.injected,
   gates:status?.gates,receivers:status?.sinks??receivers.map(s=>({frames:s.frames,audio:s.audio,maxGapMs:rounded(s.gap),maxAudioGapMs:rounded(s.audioGap)}))})
  windowPeaks={}
  windowSearchMs=0
  low=high=stats.rss
  if(!timed){memory.push(row);return}
  // Node writes redirected files synchronously through console.log.
  // Yield to decoder reports during a log write and retain its duration.
  const start=now()
  if(redirected)await promisify(fs.writeFile)(1,line+'\n')
  else console.log(line)
  observe('progressWrite',start,now()-start)
  if(status)assert.equal(status.gates.failures.length,0,'Failed playout checks: '+status.gates.failures.join(', '))
 }
 async function search(query){
  const began=now()
  let result
  try{result=await api('editorial',{action:'search',query})}
  catch(error){
   if(error.name!=='TimeoutError')throw error
   throw Error('Archive '+(firstSearch||'warm')+' search timed out after '+rounded(now()-began)+' ms, worker '+
    (stats.threadId??'inactive')+', '+searches+' completed searches at '+new Date().toISOString()+
    ', window peaks '+JSON.stringify(report(windowPeaks)),{cause:error})
  }
  windowSearchMs=Math.max(windowSearchMs,now()-began)
  peakSearchMs=Math.max(peakSearchMs,windowSearchMs)
  assert.equal(result.coverage.captioned,6000)
  searches++
  return result.results
 }
 let staleText='missingrevision'
 const captionId='clip5999'
 async function editCaption(){
  staleText=previous
  previous='revision'+randomUUID().replaceAll('-','')
  edits++
  await measure('captions',async()=>{
   const response=await fetch(base+'/api/captions',{method:'POST',headers:{'X-247':'1','X-Video-ID':captionId},
    body:caption(previous),redirect:'error',signal:AbortSignal.timeout(5000)})
   assert.equal((await response.json()).videoId,captionId)
  })
 }
 async function editAndSearch(edit=true){
  if(edit)await editCaption()
  const began=now()
  const [current,stale,common,missing]=await Promise.all([previous,staleText,'fixture','absent'].map(search))
  observe((firstSearch||'warm')+'Group',began,now()-began)
  firstSearch=null
  assert.deepEqual(current.map(v=>v.id),[captionId])
  assert.deepEqual(stale,[])
  assert.equal(common.length,40)
  assert.deepEqual(missing,[])
 }
 let redirected=false
 try{
  await checkStop()
  lease=await reserveBenchmark()
  watchStop()
  if(timed)redirected=fs.fstatSync(1).isFile()
  check()
  // A clip boundary saves air history. Avoid rewriting 10,000 records
  // every four seconds for days on a user's drive.
  const path=join(dir,'clip0.mp4'),duration=endurance?60:4
  await run('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=s=1280x720:r=30',
   '-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t',String(duration),'-c:v','libx264','-threads','2',
   '-g','30','-pix_fmt','yuv420p','-preset','ultrafast','-b:v','2M','-maxrate','2M','-bufsize','2M',
   '-c:a','aac','-ac','2',path],{...options,timeout:endurance?120000:30000})
  const {size}=await stat(path)
  const videos=Array.from({length:10000},(_,i)=>({id:'clip'+i,name:'Episode '+i,
   duration,size,profile:'1280/720/30/1/1/15360/48000/2',frames:duration*30}))
  // Exercise the entire queue, including file checks, without copying 10 GB.
  // Keep link counts below the per-file limit on Windows.
  for(let i=1;i<videos.length;i++){
   const target=join(dir,videos[i].id+'.mp4')
   if(i%500===0){check();await copyFile(path,target)}
   else linkSync(join(dir,videos[i-i%500].id+'.mp4'),target)
  }
  if(archive){
   previous='revision00000000'
   for(let i=0;i<6000;i+=16)await Promise.all(videos.slice(i,i+16).map(v=>{
    Object.assign(v,{captionVersion:2,captionCount:1,hasCaptions:true})
    return writeFile(join(dir,v.id+'.vtt'),caption(v.id===captionId?previous:'fixture'))
   }))
  }
  await writeFile(join(dir,'state.json'),JSON.stringify({videos,outputs}))
  check()
  for(const output of outputs){
   // A second output can expose packet-report vs decoded-report timing.
   // Both share the decoder process. Keep the original decoded gate intact.
   const extra=plan.tracePackets?['-map','0:v:0','-map','0:a:0','-c','copy',
    '-flush_packets','1','-f','framecrc','pipe:3']:[]
   const stdio=plan.tracePackets?['ignore','pipe','pipe','pipe']:'pipe'
   const child=track(spawn('ffmpeg',['-nostdin','-v','error','-listen','1','-timeout','30','-analyzeduration','200000',
    '-threads','1','-i',output.url,'-map','0:v:0','-map','0:a:0','-filter_threads','1','-vf','crop=2:2',
    '-threads','1','-fps_mode','passthrough','-flush_packets','1','-f','framecrc','pipe:1',...extra],{env,stdio,windowsHide:true}))
   const sink={child,frames:0,audio:0,last:0,gap:0,first:0,lastAudio:0,audioGap:0}
   receivers.push(sink)
   const slot=receivers.length
   if(plan.tracePackets){
    const last={}
    sink.packets={compressedVideo:0,compressedAudio:0}
    createInterface({input:child.stdio[3]}).on('line',line=>{
     const kind=line.startsWith('0,')?'compressedVideo':line.startsWith('1,')?'compressedAudio':null
     if(!kind)return
     const t=now()
     if(last[kind])observe(kind,last[kind],t-last[kind],{slot})
     last[kind]=t
     sink.packets[kind]++
    })
   }
   child.stderr.on('data',s=>fail(Error(output.name+': '+s.toString().trim())))
   createInterface({input:child.stdout}).on('line',line=>{
    if(line.startsWith('1,')){
     const t=now()
     if(sink.lastAudio){
      sink.audioGap=Math.max(sink.audioGap,t-sink.lastAudio)
      observe('audio',sink.lastAudio,t-sink.lastAudio,{slot})
     }
     sink.audio++
     sink.lastAudio=t
    }
    if(!line.startsWith('0,'))return
    const t=now()
    // With this 30 fps fixture, framecrc emits one video tick per frame.
    // Smooth arrival must never hide a missing or repeated decoded frame.
    const pts=Number(line.split(',',4)[2])
    if(sink.pts!=null&&pts!==sink.pts+1)sink.discontinuities=(sink.discontinuities||0)+1
    sink.pts=pts
    if(!sink.first)sink.first=t
    sink.frames++
    if(sink.last){
     sink.gap=Math.max(sink.gap,t-sink.last)
     observe('video',sink.last,t-sink.last,{slot})
    }
    sink.last=t
   })
  }
  server=track(fork(fileURLToPath(import.meta.url),['--host',...process.argv.slice(2)],
   {env,execArgv:[],silent:true,windowsHide:true}))
  server.on('message',value=>{
   stats=value
   dashboard.sample(value.sampleAt,value.injected)
   peak=Math.max(peak,value.rss)
   heartbeat=Math.max(heartbeat,value.delay)
   if(value.delay)observe('host',value.delayAt-performance.timeOrigin,value.delay)
   for(const [kind,{at,ms,dts,step,threadCpuMs}] of Object.entries(value.media))
    observe(kind,at-performance.timeOrigin,ms,{dts,step,threadCpuMs})
   for(const [kind,event] of Object.entries(value.syncIO))
    observe(kind,event.at-performance.timeOrigin,event.ms,{category:event.category})
   low=Math.min(low,value.rss)
   high=Math.max(high,value.rss)
  })
  createInterface({input:server.stderr}).on('line',line=>{
   if(archive&&(/^\(node:\d+\) ExperimentalWarning: SQLite is an experimental feature/.test(line)||
    line.startsWith('(Use `node --trace-warnings')))return
   fail(Error('Server: '+line))
  })
  let ready=false
  server.stdout.on('data',s=>{if(s.toString().includes('247 dashboard'))ready=true})
  const deadline=now()+30000
  while(!ready||!stats){check();assert(now()<deadline,'Server startup timeout');await wait(100)}
  const state=await api('state'),ids=outputs.map(o=>o.id)
  assert.deepEqual(state.outputs.map(o=>o.id),ids)
  const recipe={version:1,channel:'',order:'playlist',limit:0,start:'00:00',minutes:1440,target:'broadcast',continuous:true}
  const armStart=now()
  const armed=await api('workflow',{action:'arm',recipe,confirm:true,outputs:ids,review:state.review})
  const armMs=rounded(now()-armStart)
  assert.equal(armed.status,'Running · broadcast')
  while(!receivers.every(s=>s.frames>=90&&s.audio>0)){
   check()
   assert(now()<deadline,'Timed out waiting for five decoding receivers')
   await wait(100)
  }
  // Warm the worker and baseline its memory before measuring steady-state growth.
  let warmup
  if(archive){
   const cold=stats.rss,began=now()
   low=high=cold
   while(now()-began<12000)await editAndSearch()
   await snapshot('warmup',began,0,0)
   warmup={edits,searches,coldMiB:rounded(cold/mib)}
   edits=searches=0
  }
  const workers=stats.pids,decoders=receivers.map(s=>s.child.pid),pids=[...workers,...decoders]
  const startSample=await sample(pids,options)
  const startStats=stats
  const warmupPeak=peak
  if(archive)warmup.peakMiB=rounded(warmupPeak/mib)
  low=high=stats.rss
  peak=stats.rss
  heartbeat=0
  const events=await fetch(base+'/api/events',{redirect:'error',signal:controller.signal})
  assert(events.ok)
  const source=await readFile(new URL('../public/state.js',import.meta.url),'utf8')
  // At two refreshes per second, spreading the gaps into Math.max would
  // exceed the JS argument limit on a multi-day run.
  if(plan.stallDashboard)setTimeout(()=>server.connected&&server.send('block-dashboard'),5000).unref()
  const start=now(),positions=new Set()
  peaks={}
  windowPeaks={}
  tick=start
  recent.length=0
  let pollingGap=0,accepted=0
  let last=start,bytes=0,deltas=0,reactions=0,ratings=0,seen=0,peakQueue=0
  for(const sink of receivers)Object.assign(sink,{frames:0,audio:0,last:start,lastAudio:start,gap:0,audioGap:0,discontinuities:0})
  if(plan.tracePackets)for(const s of receivers)s.packets={compressedVideo:0,compressedAudio:0}
  const {refresh,statePollDelay}=runInNewContext(source+'\n;({statePollDelay,refresh:coalesceRefresh(async()=>accept(await readState(++stateRequest)))})',{
   AbortSignal,
   fetch:async(route,init)=>{
    assert.equal(route,'/api/state')
    const {response,payload}=await measure('dashboard',async()=>{
     const response=await fetch(base+route,{...init,redirect:'error'})
     return {response,payload:await response.text()}
    })
    await wait(500)
    return {ok:response.ok,json:()=>{
     const snapshot=JSON.parse(payload)
     if(!done){bytes+=Buffer.byteLength(payload);if(snapshot.libraryDelta)deltas++}
     return snapshot
    }}
   },
   accept:s=>{
    if(done)return
    const t=now()
    dashboard.observe('freshness',performance.timeOrigin+last,t-last)
    observe('freshness',last,t-last)
    pollingGap=Math.max(pollingGap,t-last);last=t;accepted++
    assert.equal(s.videos.length,10000)
    assert.equal(s.relay.source,'playlist')
    assert.equal(s.jobs.length,5)
    for(const j of s.jobs){
     assert(j.status==='running'&&!j.retries&&!j.backpressureRestarts&&!j.degraded,'Unhealthy publisher: '+j.name)
     peakQueue=Math.max(peakQueue,j.peakQueueBytes)
    }
    positions.add(s.relay.clip.position)
    seen=s.audience.reactions.fire
   }
  })
  // Match dashboard.js: coalesce SSE state notices at 350 ms, poll as fallback.
  function update(){
   clearTimeout(poll)
   const began=now()
   refresh().then(()=>{if(!done){clearTimeout(poll);poll=setTimeout(update,statePollDelay(true,now()-began))}},fail)
  }
  const lines=createInterface({input:Readable.fromWeb(events.body)})
  lines.on('error',fail)
  lines.on('line',line=>{
   if(!done&&line==='event: state'&&!queued)queued=setTimeout(()=>{queued=null;update()},350)
  })
  update()
  health=(at,final)=>{
   const sinks=receivers.map(s=>({frames:s.frames,audio:s.audio,videoDiscontinuities:s.discontinuities,
    maxGapMs:Math.max(s.gap,at-s.last),maxAudioGapMs:Math.max(s.audioGap,at-s.lastAudio)}))
   const timing=dashboard.report(at-last,final)
   const failures=gateFailures(plan,{dashboard:timing,peaks,receivers:sinks,observerAgeMs:at-tick,final})
   return {sinks,gates:{failures,dashboard:timing,observerMs:Math.max(peaks.driver?.ms||0,at-tick),
    publisherVideoMs:peaks.publisherVideo?.ms,publisherAudioMs:peaks.publisherAudio?.ms}}
  }
  async function windowUntil(phase,until){
   const began=now(),initialEdits=edits,initialSearches=searches
   if(began>=until)return
   while(now()<until){
    check()
    if(phase==='idle'){await wait(250);continue}
    await api('public/react',{kind:'fire'})
    if(reactions++%4===0)await api('public/rate',{stars:1+ratings%5,videoId:'clip'+(ratings++%videos.length)})
    if(archive)await editAndSearch()
    else await wait(250)
   }
   await snapshot(phase,began,initialEdits,initialSearches)
  }
  async function runTimed(){
   // Stress writes continuously. The multi-day run paces durable writes.
   const end=start+seconds*1000
   if(plan.switchFaults){
    const {startSwitches}=await import('./playout-switches.mjs')
    stopSwitches=startSwitches({api,now,fail,until:end,dir,getFaults:()=>stats.injected})
   }
   let editAt=start,restarts=0,groups=0
   async function phase(name,until){
    while(now()<Math.min(until,end)){
     const began=now(),before=edits,initial=searches
     const deadline=Math.min(until,end,began+60000)
     do{
      check()
      if(name==='idle'){await wait(250);continue}
      const tick=now(),burst=stress||name==='burst'&&edits-before<32
      await api('public/react',{kind:'fire'})
      reactions++
      const write=burst||tick>=editAt
      if(write){
       editAt=tick+60000
       const mutate=async()=>{
        if(edits%4===0)await api('public/rate',{stars:1+ratings%5,videoId:'clip'+(ratings++%videos.length)})
        await editCaption()
       }
       if(stopSwitches)await stopSwitches.run(mutate)
       else await mutate()
      }
      // Keep searches concurrent with the delayed commit but not with
      // /move, which intentionally invalidates an in-flight catalog.
      if(stopSwitches)await stopSwitches.search(()=>editAndSearch(false))
      else await editAndSearch(false)
      groups++
      if(!burst)await wait(Math.max(0,Math.min(deadline,tick+5000)-now()))
     }while(now()<deadline)
     await snapshot(name,began,before,initial)
     check()
     assert(Math.max(peak,warmupPeak)/mib<512&&(peak-startStats.rss)/mib<128,'Memory budget exceeded')
    }
   }
   for(const {pause,idleMs,finish} of recoveryCycles(plan,start)){
    await phase('load',pause)
    const loaded=stats.threadId
    const before=edits
    await phase('idle',now()+idleMs)
    assert(loaded&&!stats.threadId,'Idle search worker did not retire')
    firstSearch='recovery'
    await phase('burst',finish)
    assert(edits>before&&stats.threadId&&stats.threadId!==loaded,'Search worker did not restart')
    restarts++
   }
   await phase('load',end)
   assert(restarts>0&&(stress?groups===edits:groups>edits)&&searches===groups*4,'Missing recovery checks')
   const switches=await stopSwitches?.()
   return {restarts,groups,switches}
  }
  const timedResult=timed?await runTimed():undefined
  if(!timed){
   const parts=recovery?3:1
   for(let i=1;i<=parts;i++)await windowUntil('load',start+seconds*1000*i/parts)
  }
  if(recovery&&!timed){
   const loaded=stats.threadId,idle=now(),before=edits
   // Keep decoding and polling the dashboard across the worker's 60 s expiry.
   await windowUntil('idle',idle+55000)
   await windowUntil('idle',idle+70000)
   const expired=!stats.threadId
   firstSearch='recovery'
   await windowUntil('reload',now()+30000)
   assert(loaded&&expired&&stats.threadId&&stats.threadId!==loaded,'Search worker did not expire and restart')
   assert(edits>before,'No fresh caption edits after idle')
  }
  await checkStop()
  check()
  done=true
  const end=now(),elapsed=(end-start)/1000,endStats=stats
  const {gates}=health(end,true)
  const maxGap=Math.max(pollingGap,end-last)
  const results=receivers.map(s=>({fps:rounded(s.frames/elapsed),audioPacketsPerSec:rounded(s.audio/elapsed),
   videoDiscontinuities:s.discontinuities||0,packets:s.packets,
   maxGapMs:Math.round(Math.max(s.gap,end-s.last)),maxAudioGapMs:Math.round(Math.max(s.audioGap,end-s.lastAudio))}))
  const endSample=await sample(pids,options)
  const growth=(peak-startStats.rss)/mib
  const queue=(await readFile(join(dir,'queue.txt'),'utf8')).trim().split('\n').length
  assert.equal(queue,videos.length)
  const startup={armMs,allFirstFramesMs:rounded(Math.max(...receivers.map(s=>s.first))-armStart)}
  const playbackIncidents=await incidents()
  console.log(JSON.stringify({mode:plan.mode,seconds:rounded(elapsed),library:videos.length,queue,positions:positions.size,startup,gates,
   ...(archive?{archive:{warmup,edits,searches,maxSearchMs:rounded(peakSearchMs),maxHeartbeatGapMs:rounded(heartbeat),
    memory:recovery&&!timed?memory:undefined,[stress?'stress':'endurance']:timedResult}}:{}),
   dashboard:{delayMs:500,accepted,maxGapMs:Math.round(maxGap),bytes,deltas,reactions,ratings,seen},
   server:{cpuPct:rounded((endStats.cpu-startStats.cpu)*100000/(endStats.time-startStats.time)),
    startMiB:rounded(startStats.rss/mib),endMiB:rounded(endStats.rss/mib),peakMiB:rounded(peak/mib),growthMiB:rounded(growth)},
   workers:usage(startSample,endSample,workers),decoders:usage(startSample,endSample,decoders),peakQueue,receivers:results,
   timing:report(peaks),injected:endStats.injected,playbackIncidents},null,2))
  assert.equal(gates.failures.length,0,'Failed playout checks: '+gates.failures.join(', '))
  if(plan.certify)assert(elapsed>=172800&&elapsed>=seconds,'Incomplete certification duration')
  if(plan.switchFaults){
   const {attempts,rollbacks,applied}=timedResult.switches
   assert(rollbacks>0&&applied>0&&attempts===rollbacks+applied,'Missing delayed switch or rollback')
   assert.equal(endStats.injected.holds,attempts)
   assert.equal(endStats.injected.promoted,applied)
   assert.equal(endStats.injected.rollbacks,rollbacks)
   for(const kind of ['queue-commit','queue-rollback'])
    assert(playbackIncidents?.some(i=>i.kind===kind&&i.ms>=1490),'Missing '+kind+' incident')
  }
  if(plan.tracePackets)for(const s of receivers){
   assert(Math.abs(s.packets.compressedVideo-s.frames)<30&&Math.abs(s.packets.compressedAudio-s.audio)<48,
    'Compressed and decoded counters diverged by at least one second')
  }
  if(plan.slowReader){
   assert(endStats.injected.stalls-startStats.injected.stalls>=Math.floor(seconds/4),'Missing simulated reader stalls')
   assert(peaks.readerVideo.ms>=180&&peaks.readerAudio.ms>=180,'Reader delays not observed')
   assert(peaks.publisherVideo.ms<180&&peaks.publisherAudio.ms<180,'Reader starvation reached the publisher')
   assert(results.every(r=>!r.videoDiscontinuities),'Decoded video timestamps skipped or repeated frames')
   assert(results.every(r=>Math.max(r.maxGapMs,r.maxAudioGapMs)<180),'Decoded receiver gap reached 180 ms')
  }
  if(plan.slowDisk){
   const {opens,history,activity}=endStats.injected
   assert(opens>=480*(1+timedResult.restarts)&&history>0&&activity>0,'Missing simulated disk delays')
   assert(results.every(r=>Math.max(r.maxGapMs,r.maxAudioGapMs)<500),'Slow disk interrupted playback for at least 500 ms')
  }
  if(archive){
   assert(edits>0&&searches===(timedResult?.groups??edits)*4,'Missing caption checks')
   assert(Math.max(warmupPeak,peak)/mib<512,'Archive workload exceeded 512 MiB')
  }
  if(plan.stallDashboard){
   assert(peaks.host.ms>=3490&&maxGap>=3000&&maxGap<5800&&seen>0&&deltas>0,'Dashboard fault missing or failed to recover')
   assert(peaks.publisherVideo.ms<180&&peaks.publisherAudio.ms<180,'Blocked dashboard interrupted the relay')
   assert(results.every(r=>!r.videoDiscontinuities&&r.fps>=29&&Math.max(r.maxGapMs,r.maxAudioGapMs)<180),'Dashboard pause reached receivers')
   assert(playbackIncidents?.some(i=>i.kind==='dashboard-loop'&&i.ms>=3400),'Missing dashboard incident')
  }else assert((plan.switchFaults||maxGap<2000)&&seen>0&&deltas>0,'Dashboard lag or missing viewer updates')
  assert(positions.size>1,'Playlist did not advance')
  assert(results.every(r=>r.fps>=27&&r.audioPacketsPerSec>=38&&r.maxGapMs<2000&&r.maxAudioGapMs<2000),'Receiver stalled or lost media')
  assert(growth<128,'Server RSS grew by 128 MiB or more')
 }catch(error){
  done=true
  stopSwitches?.cancel()
  if(stats)console.error(JSON.stringify({at:new Date(),mode:plan.mode,playbackIncidents:await incidents()}))
  throw error
 }finally{
  done=true
  stopSwitches?.cancel()
  clearInterval(pulse);clearTimeout(poll);clearTimeout(queued);clearTimeout(stopTimer)
  controller.abort()
  // IPC disconnect triggers the server's graceful SIGTERM path even on Windows.
  if(server?.connected)server.disconnect()
  for(const {child} of receivers)if(alive(child))child.kill()
  const closed=Promise.all(children.filter(alive).map(p=>once(p,'exit').catch(()=>{})))
  await Promise.race([closed,wait(3000,null,{ref:false})])
  for(const child of children)if(alive(child))child.kill('SIGKILL')
  await closed
  lease?.close()
  if(dirname(resolve(dir))===resolve(parent)&&basename(dir).startsWith('247-playout-'))
   await rm(dir,{recursive:true,force:true,maxRetries:5})
  process.off('SIGINT',interrupted)
  process.off('SIGTERM',interrupted)
 }
}

if(isHost)await host()
else{
 await benchmark(plan.seconds)
 if(timed)console.log(JSON.stringify({result:'passed',mode:plan.mode,certified:plan.certify,requestedSeconds:plan.seconds}))
}
