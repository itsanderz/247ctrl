// node scripts/benchmark-pacing.mjs [--seconds 30] [--rounds 2] [--fps 30] [--load] [--portable]
// Separate processes send identical, preloaded H.264/AAC FLV to five local
// TCP sinks. This measures pacing and fan-out, excluding ingest, RTMP,
// decoding, switching and recovery. No installed app or channel is touched.
// --portable disables high-resolution Windows timers in the C++ sender.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {createConnection,createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {parseArgs,promisify} from 'node:util'
import {isMainThread,parentPort,workerData,Worker} from 'node:worker_threads'
import {parser} from '../src/relay.js'

const run=promisify(execFile),file=fileURLToPath(import.meta.url)
const host='127.0.0.1',outputs=5
const tick=()=>performance.now()
const round=n=>Math.round(n*1000)/1000
const dts=tag=>tag.readUIntBE(4,3)+tag[7]*2**24
const sleep=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms)
function stats(values){
 values.sort((a,b)=>a-b)
 const percentile=q=>round(values[Math.ceil(q*values.length)-1])
 return {p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),max:percentile(1)}
}

async function fixture(dir,seconds,fps){
 // Eight seconds contain exactly 375 AAC packets at 48 kHz. Repeat on
 // the media grid without introducing a fractional packet at each seam.
 // Compensate for the AAC encoder's priming packet so that the first
 // video DTS is zero and the last 60 fps frame fits inside the window.
 const {stdout}=await run('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=s=1280x720:r='+fps,
  '-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-af','asetpts=PTS+1024',
  '-t','8','-c:v','libx264','-threads','2',
  '-g',String(fps),'-bf','0','-pix_fmt','yuv420p','-preset','ultrafast','-b:v','2M','-maxrate','2M',
  '-bufsize','2M','-c:a','aac','-ac','2','-flvflags','no_duration_filesize','-f','flv','pipe:1'],
  {encoding:'buffer',windowsHide:true,maxBuffer:16*1024*1024,timeout:60000})
 const tags=[],parts=[stdout.subarray(0,13)]
 parser(tag=>{if(tag[12]===0)parts.push(tag);else if(tag[12]===1&&dts(tag)<8000)tags.push(tag)})(stdout)
 assert.equal(parts.length,3)
 assert.equal(tags.filter(t=>t[0]===9).length,8*fps)
 assert.equal(tags.filter(t=>t[0]===8).length,375)
 let video=0,audio=0,last=-1
 for(let start=0;start<seconds*1000;start+=8000){
  for(const tag of tags){
   const time=start+dts(tag)
   if(time>=seconds*1000)break
   assert(time>=last)
   last=time
   const packet=Buffer.from(tag)
   packet.writeUIntBE(time,4,3)
   parts.push(packet)
   if(tag[0]===9)video++
   else audio++
  }
 }
 assert.equal(video,seconds*fps)
 const bytes=Buffer.concat(parts)
 await writeFile(join(dir,'fixture.flv'),bytes)
 return {video,audio,tags:parts.length-1,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}
}

// Use monotonic absolute deadlines in both engines. Neither sends early.
async function nodeSender(port){
 const data=await readFile('fixture.flv')
 const sockets=await Promise.all(Array.from({length:outputs},async()=>{
  const s=createConnection({host,port,noDelay:true})
  await once(s,'connect')
  return s
 }))
 const lagUs=[],cpu=process.cpuUsage(),start=tick()
 for(const s of sockets)s.write(data.subarray(0,13))
 for(let pos=13;pos<data.length;){
  const n=15+data.readUIntBE(pos+1,3)
  const tag=data.subarray(pos,pos+n),due=start+dts(tag)
  while(tick()<due)await delay(Math.max(1,due-tick()))
  lagUs.push(Math.floor((tick()-due)*1000))
  for(const s of sockets)if(!s.write(tag))await once(s,'drain')
  pos+=n
 }
 const elapsedMs=tick()-start,{user,system}=process.cpuUsage(cpu)
 for(const s of sockets)s.end()
 console.log(JSON.stringify({elapsedMs,cpuMs:(user+system)/1000,timer:'setTimeout',lagUs}))
}

async function observe({dir,engine,program,expected,seconds,portable}){
 const clients=[],server=createServer()
 let first=true
 const receivers=new Promise((resolve,reject)=>{
  const results=[]
  server.on('connection',socket=>{
   clients.push(socket)
   const hash=createHash('sha256'),audio=[],video=[]
   const accept=parser(tag=>{
    if(tag[12]===1)(tag[0]===9?video:audio).push(tick())
   })
   socket.on('error',reject)
   socket.on('data',b=>{
    if(first){first=false;parentPort.postMessage('started')}
    hash.update(b)
    accept(b)
   })
   socket.on('end',()=>{
    results.push({digest:hash.digest('hex'),video,audio})
    if(results.length===outputs)resolve(results)
   })
  })
 })
 server.listen(0,host)
 await once(server,'listening')
 let timeout
 const limit=(seconds+15)*1000
 const port=String(server.address().port)
 const [cmd,args]=engine==='cpp'?[program,portable?[port,'--portable']:[port]]:[process.execPath,[file,'--sender',port]]
 const sender=run(cmd,args,{cwd:dir,windowsHide:true,timeout:limit,maxBuffer:2*1024*1024})
 try{
  const [sinks,{stdout}]=await Promise.race([Promise.all([receivers,sender]),
   new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Pacing trial timed out')),limit)})])
  const {elapsedMs,cpuMs,timer,lagUs}=JSON.parse(stdout)
  assert.equal(lagUs.length,expected.tags)
  assert.equal(clients.length,outputs)
  for(const sink of sinks){
   assert.equal(sink.digest,expected.sha256)
   assert.equal(sink.video.length,expected.video)
   assert.equal(sink.audio.length,expected.audio)
  }
  const gaps=track=>stats(sinks.flatMap(s=>s[track].slice(1).map((v,i)=>v-s[track][i])))
  parentPort.postMessage({engine,timer,cpuMs:round(cpuMs),cpuPctOneCore:round(100*cpuMs/elapsedMs),
   elapsedMs:round(elapsedMs),totalMiBps:round(expected.bytes*outputs*1000/elapsedMs/2**20),
   senderLateMs:stats(lagUs.map(v=>v/1000)),videoGapMs:gaps('video'),audioGapMs:gaps('audio'),
   verifiedSinks:sinks.length,frames:sinks.map(s=>s.video)})
 }finally{
  clearTimeout(timeout)
  if(sender.child.exitCode==null)sender.child.kill()
  for(const s of clients)s.destroy()
  server.close()
 }
}

async function trial(options){
 // The observer shares the controller's monotonic time origin but has its
 // own event loop. A blocked controller cannot manufacture a receiver gap.
 const worker=new Worker(new URL(import.meta.url),{workerData:options})
 let result,begin,end,timer
 worker.on('message',value=>{
  if(value!=='started'){result=value;return}
  timer=setTimeout(()=>{begin=tick();sleep(3500);end=tick()},2000)
 })
 try{
  const [code]=await once(worker,'exit')
  assert.equal(code,0)
  assert(result&&end)
  const {frames,...summary}=result
  const counts=frames.map(row=>row.filter(t=>t>=begin&&t<end).length)
  assert(counts.every(n=>n>0),'No video during controller stall')
  console.log(JSON.stringify({...summary,controllerStallMs:round(end-begin),framesDuringStall:counts}))
 }finally{clearTimeout(timer)}
}

async function benchmark(){
 const {values}=parseArgs({options:{seconds:{type:'string',default:'30'},rounds:{type:'string',default:'2'},
  fps:{type:'string',default:'30'},load:{type:'boolean',default:false},portable:{type:'boolean',default:false}}})
 const seconds=Number(values.seconds),fps=Number(values.fps),rounds=Number(values.rounds)
 assert(Number.isInteger(seconds)&&seconds>=8&&seconds<=300,'Use 8 to 300 seconds per trial')
 assert(Number.isInteger(rounds)&&rounds>0&&rounds<=10,'Use 1 to 10 rounds')
 assert([30,60].includes(fps),'Use 30 or 60 fps')
 const dir=await mkdtemp(join(tmpdir(),'247-pacing-'))
 const program=join(dir,process.platform==='win32'?'sender.exe':'sender')
 let load
 try{
  const compiler=process.env.CXX||'g++'
  const {stdout}=await run(compiler,['--version'],{windowsHide:true})
  await run(compiler,['-O2','-std=c++17',fileURLToPath(new URL('./benchmark-pacing.cpp',import.meta.url)),
   '-o',program,...(process.platform==='win32'?['-lws2_32']:[])],{windowsHide:true,timeout:60000})
  const expected=await fixture(dir,seconds,fps)
  console.log(JSON.stringify({benchmark:'FLV pacing to loopback TCP',node:process.version,platform:process.platform,
   compiler:stdout.split(/\r?\n/)[0],seconds,rounds,fps,outputs,load:values.load,portable:values.portable,expected}))
  if(values.load)load=new Worker(new URL(import.meta.url),{workerData:{load:true}})
  for(let i=0;i<rounds;i++){
   for(const engine of i%2?['cpp','node']:['node','cpp'])await trial({engine,program,expected,seconds,dir,portable:values.portable})
  }
 }finally{
  await load?.terminate()
  await rm(dir,{recursive:true,force:true,maxRetries:5})
 }
}

if(!isMainThread&&workerData?.load){
 // Keep load below one core. Serialize a synthetic playlist on a separate
 // thread throughout both runs, including the controller's forced pause.
 const rows=Array.from({length:10000},(_,id)=>({id,frames:240,duration:8}))
 for(;;){
  const until=tick()+12
  do{JSON.stringify(rows)}while(tick()<until)
  sleep(8)
 }
}else if(!isMainThread)await observe(workerData)
else if(process.argv[2]==='--sender')await nodeSender(Number(process.argv[3]))
else await benchmark()
