// node scripts/benchmark-playout.mjs [--seconds 120]
// Requires FFmpeg + FFprobe on PATH. All data and RTMP endpoints are temporary.
import assert from 'node:assert/strict'
import {execFile,fork,spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {subscribe} from 'node:diagnostics_channel'
import {once} from 'node:events'
import {linkSync} from 'node:fs'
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

const run=promisify(execFile),loopback='127.0.0.1',mib=1024**2
const rounded=n=>Math.round(n*10)/10
const now=()=>performance.now()
const alive=p=>p.pid&&p.exitCode===null&&p.signalCode===null

// Run the actual server in a separate process. Track its own children only.
async function host(){
 const workers=new Set()
 subscribe('child_process',({process:child})=>{
  child.once('spawn',()=>workers.add(child))
  child.once('close',()=>workers.delete(child))
 })
 process.once('disconnect',()=>process.emit('SIGTERM'))
 await import('../server.js')
 setInterval(()=>{
  const {system,user}=process.cpuUsage()
  if(process.connected)process.send({time:now(),cpu:(system+user)/1e6,rss:process.memoryUsage.rss(),pids:[...workers].map(p=>p.pid)})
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
 const options={env,windowsHide:true,timeout:8000}
 const receivers=[],children=[],controller=new AbortController()
 let server,stats,peak=0,problem,queued,poll,done=false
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
 function check(){if(problem)throw problem}
 async function api(path,data){
  check()
  assert(alive(server),'Server stopped')
  const request=data?{method:'POST',headers:{'X-247':'1','Content-Type':'application/json'},body:JSON.stringify(data)}:{}
  const response=await fetch(base+'/api/'+path,{...request,redirect:'error',signal:AbortSignal.timeout(5000)})
  const body=await response.json()
  assert(response.ok,path+' failed: '+(body.error||response.status))
  return body
 }
 try{
  const path=join(dir,'clip0.mp4')
  await run('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=s=1280x720:r=30',
   '-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','4','-c:v','libx264','-threads','2',
   '-g','30','-pix_fmt','yuv420p','-preset','ultrafast','-b:v','2M','-maxrate','2M','-bufsize','2M',
   '-c:a','aac','-ac','2',path],{...options,timeout:30000})
  const {size}=await stat(path)
  const videos=Array.from({length:10000},(_,i)=>({id:'clip'+i,name:'Episode '+i,
   duration:4,size,profile:'1280/720/30/1/1/15360/48000/2',frames:120}))
  // Exercise the entire queue, including file checks, without copying 10 GB.
  // Keep link counts below the per-file limit on Windows.
  for(let i=1;i<videos.length;i++){
   const target=join(dir,videos[i].id+'.mp4')
   if(i%500===0){check();await copyFile(path,target)}
   else linkSync(join(dir,videos[i-i%500].id+'.mp4'),target)
  }
  await writeFile(join(dir,'state.json'),JSON.stringify({videos,outputs}))
  check()
  for(const output of outputs){
   const child=track(spawn('ffmpeg',['-nostdin','-v','error','-listen','1','-timeout','30','-analyzeduration','200000',
    '-threads','1','-i',output.url,'-map','0:v:0','-map','0:a:0','-filter_threads','1','-vf','crop=2:2',
    '-threads','1','-fps_mode','passthrough','-flush_packets','1','-f','framecrc','pipe:1'],{env,windowsHide:true}))
   const sink={child,frames:0,audio:0,last:0,gap:0,first:0}
   receivers.push(sink)
   child.stderr.on('data',s=>fail(Error(output.name+': '+s.toString().trim())))
   createInterface({input:child.stdout}).on('line',line=>{
    if(line.startsWith('1,'))sink.audio++
    if(!line.startsWith('0,'))return
    const t=now()
    if(!sink.first)sink.first=t
    sink.frames++
    if(sink.last)sink.gap=Math.max(sink.gap,t-sink.last)
    sink.last=t
   })
  }
  server=track(fork(fileURLToPath(import.meta.url),['--host'],{env,execArgv:[],silent:true,windowsHide:true}))
  server.on('message',value=>{stats=value;peak=Math.max(peak,value.rss)})
  server.stderr.on('data',s=>fail(Error('Server: '+s.toString().trim())))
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
  const workers=stats.pids,decoders=receivers.map(s=>s.child.pid),pids=[...workers,...decoders]
  const startSample=await sample(pids,options)
  const startStats=stats
  peak=stats.rss
  const events=await fetch(base+'/api/events',{redirect:'error',signal:controller.signal})
  assert(events.ok)
  const source=await readFile(new URL('../public/state.js',import.meta.url),'utf8')
  const start=now(),gaps=[],positions=new Set()
  let last=start,bytes=0,deltas=0,reactions=0,ratings=0,seen=0,peakQueue=0
  for(const sink of receivers)Object.assign(sink,{frames:0,audio:0,last:start,gap:0})
  const refresh=runInNewContext(source+'\ncoalesceRefresh(async()=>accept(await readState(++stateRequest)))',{
   AbortSignal,
   fetch:async(route,init)=>{
    assert.equal(route,'/api/state')
    const response=await fetch(base+route,{...init,redirect:'error'})
    const payload=await response.text()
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
    gaps.push(t-last);last=t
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
   refresh().then(()=>{if(!done){clearTimeout(poll);poll=setTimeout(update,1500)}},fail)
  }
  const lines=createInterface({input:Readable.fromWeb(events.body)})
  lines.on('error',fail)
  lines.on('line',line=>{
   if(!done&&line==='event: state'&&!queued)queued=setTimeout(()=>{queued=null;update()},350)
  })
  update()
  while(now()-start<seconds*1000){
   await api('public/react',{kind:'fire'})
   if(reactions++%4===0)await api('public/rate',{stars:1+ratings%5,videoId:'clip'+(ratings++%videos.length)})
   await wait(250)
  }
  check()
  done=true
  const end=now(),elapsed=(end-start)/1000,endStats=stats
  const maxGap=Math.max(...gaps,end-last)
  const results=receivers.map(s=>({fps:rounded(s.frames/elapsed),audioPacketsPerSec:rounded(s.audio/elapsed),
   maxGapMs:Math.round(Math.max(s.gap,end-s.last))}))
  const endSample=await sample(pids,options)
  const growth=(peak-startStats.rss)/mib
  const queue=(await readFile(join(dir,'queue.txt'),'utf8')).trim().split('\n').length
  assert.equal(queue,videos.length)
  const startup={armMs,allFirstFramesMs:rounded(Math.max(...receivers.map(s=>s.first))-armStart)}
  console.log(JSON.stringify({seconds:rounded(elapsed),library:videos.length,queue,positions:positions.size,startup,
   dashboard:{delayMs:500,accepted:gaps.length,maxGapMs:Math.round(maxGap),bytes,deltas,reactions,ratings,seen},
   server:{cpuPct:rounded((endStats.cpu-startStats.cpu)*100000/(endStats.time-startStats.time)),
    startMiB:rounded(startStats.rss/mib),endMiB:rounded(endStats.rss/mib),peakMiB:rounded(peak/mib),growthMiB:rounded(growth)},
   workers:usage(startSample,endSample,workers),decoders:usage(startSample,endSample,decoders),peakQueue,receivers:results},null,2))
  assert(maxGap<2000&&seen>0&&deltas>0,'Dashboard lag or missing viewer updates')
  assert(positions.size>1,'Playlist did not advance')
  assert(results.every(r=>r.fps>=27&&r.audioPacketsPerSec>=38&&r.maxGapMs<2000),'Receiver stalled or lost media')
  assert(growth<128,'Server RSS grew by 128 MiB or more')
 }finally{
  done=true
  clearTimeout(poll);clearTimeout(queued)
  controller.abort()
  // IPC disconnect triggers the server's graceful SIGTERM path even on Windows.
  if(server?.connected)server.disconnect()
  for(const {child} of receivers)if(alive(child))child.kill()
  const closed=Promise.all(children.filter(alive).map(p=>once(p,'exit').catch(()=>{})))
  await Promise.race([closed,wait(3000,null,{ref:false})])
  for(const child of children)if(alive(child))child.kill('SIGKILL')
  await closed
  if(dirname(resolve(dir))===resolve(parent)&&basename(dir).startsWith('247-playout-'))
   await rm(dir,{recursive:true,force:true,maxRetries:5})
  process.off('SIGINT',interrupted)
  process.off('SIGTERM',interrupted)
 }
}

if(process.send&&process.argv[2]==='--host')await host()
else{
 const seconds=process.argv.length===2?120:Number(process.argv[3])
 assert((process.argv.length===2||process.argv.length===4&&process.argv[2]==='--seconds')&&Number.isInteger(seconds)&&seconds>=6,
  'Usage: node scripts/benchmark-playout.mjs [--seconds N] (minimum 6)')
 await benchmark(seconds)
}
