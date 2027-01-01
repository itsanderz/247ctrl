import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import {syncBuiltinESMExports} from 'node:module'
import threads from 'node:worker_threads'
import {createEngine} from '../src/engine.mjs'
import {incidentReport} from '../scripts/playout-gates.mjs'

async function until(check,ms=10000){
 const end=performance.now()+ms
 while(!check()){
  if(performance.now()>=end)assert.fail('Playback transition timed out')
  await wait(25)
 }
}

function fixture(t,rebuild=async()=>{},timeout=1200,traceReaderLaunches=false){
 const dir=mkdtempSync(join(tmpdir(),'247-engine-'))
 const workers=[],notes=[]
 let removed=0
 t.after(async()=>{
  engine?.stop()
  await until(()=>workers.every(w=>w.threadId===-1))
  threads.Worker=original
  syncBuiltinESMExports()
  rmSync(dir,{recursive:true,force:true,maxRetries:5})
 })
 const original=threads.Worker
 let engine
 const freeze=`
 import {parentPort} from 'node:worker_threads'
 import {subscribe} from 'node:diagnostics_channel'
 let latest
 subscribe('child_process',({process:child})=>{
  child.once('spawn',()=>{if(child.spawnargs.includes('concat'))latest=child})
 })
 parentPort.on('message',m=>{
  if(m.freeze)Atomics.wait(m.freeze,0,0,m.ms)
  if(m.loseCandidate){latest.kill('SIGKILL');latest.stdout.resume()}
 })`
 threads.Worker=class extends original{
  constructor(file,options){
   super(file,{...options,workerData:{...options.workerData,measure:true,traceReaderLaunches},
    execArgv:['--import','data:text/javascript,'+encodeURIComponent(freeze),
     '--import',new URL('../scripts/playout-delays.mjs',import.meta.url).href]})
   workers.push(this)
   this.once('error',e=>t.diagnostic(e.message))
  }
 }
 syncBuiltinESMExports()
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=s=160x90:r=30','-f','lavfi','-i','anullsrc=r=48000:cl=stereo',
  '-t','3','-c:v','libx264','-threads','1','-g','30','-preset','ultrafast','-c:a','aac',join(dir,'clip.mp4')],{windowsHide:true,timeout:15000})
 const path=join(dir,'queue.txt')
 writeFileSync(path,"file 'clip.mp4'\n")
 const clips=[{id:'clip',frames:90,duration:3}]
 engine=createEngine(msg=>notes.push(msg),rebuild,{timeout})
 const reader=engine.reader(dir,null,[],30,clips)
 const job=engine.publish({name:'Local',monitor:'secret-test-only',autoCheck:true},dir,reader,()=>{},()=>removed++,()=>{},30)
 return {engine,reader,job,workers,notes,path,clips,dir,removed:()=>removed,
  freeze:(ms=30000)=>workers[0].postMessage({freeze:new Int32Array(new SharedArrayBuffer(4)),ms})}
}

test('watchdog recovers a frozen playback loop only after the prior publishers exit and the queue is rechecked',{timeout:30000},async t=>{
 let checks=0
 const {engine,reader,job,workers,freeze,removed,dir}=fixture(t,async(index,signal)=>{
  assert.equal(index,0)
  assert.equal(signal.aborted,false)
  checks++
 })
 await until(()=>job.status==='running'&&reader.state.backup==='ready')
 const copies=readdirSync(dir).filter(file=>file.startsWith('reader-'))
 if(process.platform==='win32')assert.equal(copies.length,1)
 job.needsCheck=true
 job.issues=['drift']
 const first=job.started
 freeze()
 await until(()=>workers.length===2&&job.status==='running'&&job.started>first,15000)
 assert.equal(workers[0].threadId,-1)
 assert.equal(checks,1)
 assert.deepEqual(job.issues,['drift'])
 assert.ok(job.awaitingReceiver&&job.nextCheck>0)
 await until(()=>copies.every(file=>!readdirSync(dir).includes(file)))
 assert.ok(readdirSync(dir).includes('queue.txt'))
 assert.ok(engine.incidents.some(e=>e.kind==='engine-timeout'))
 assert.doesNotMatch(JSON.stringify([job,reader.state,engine.incidents]),/secret-test-only/)
 engine.stop()
 await until(()=>removed()===1)
})

test('short playback stalls record the delayed thread separately from the dashboard',{timeout:20000},async t=>{
 const {engine,job,freeze,workers}=fixture(t)
 await until(()=>job.status==='running')
 freeze(430)
 await until(()=>engine.incidents.some(e=>e.kind==='playback-loop'))
 const loop=engine.incidents.find(e=>e.kind==='playback-loop')
 assert.ok(loop.ms>=400)
 if(process.threadCpuUsage)assert.ok(loop.threadCpuMs>=0&&loop.threadCpuMs<loop.ms)
 await until(()=>engine.incidents.some(e=>e.kind.startsWith('publisher-')))
 assert.equal(workers.length,1)
})

test('Stop cancels a watchdog rebuild and never restarts a stopped destination',{timeout:20000},async t=>{
 let checking,release
 const {engine,workers,job}=fixture(t,async(index,signal)=>{
  checking=signal
  await new Promise(resolve=>release=resolve)
 })
 await until(()=>job.status==='running')
 await workers[0].terminate()
 await until(()=>checking)
 engine.stop()
 assert.ok(checking.aborted)
 release()
 await wait(650)
 assert.equal(workers.length,1)
})

test('recovery waits for verified recordings and never starts a replacement after a failed check',{timeout:20000},async t=>{
 let checks=0
 const {engine,job,workers,notes,removed}=fixture(t,async()=>{
  checks++
  throw Error('Changed recording')
 })
 await until(()=>job.status==='running')
 await workers[0].terminate()
 await until(()=>notes.some(note=>note.includes('waiting for the verified recordings')))
 assert.equal(checks,1)
 assert.equal(workers.length,1)
 assert.equal(job.status,'retrying')
 engine.stop()
 assert.equal(removed(),1)
})

test('a slow final check rolls back both qualities before a later switch succeeds',{timeout:30000},async t=>{
 const {engine,reader,job,workers,clips,dir,path}=fixture(t)
 const other=engine.reader(dir,null,[],30,clips)
 const second=engine.publish({name:'Other'},dir,other,()=>{},()=>{},()=>{},30)
 const jobs=[job,second],readers=[reader,other]
 const entries=readers.map(reader=>({reader,path}))
 await until(()=>jobs.every(j=>j.status==='running')&&readers.every(r=>r.state.backup==='ready'))
 const starts=jobs.map(j=>j.started)
 let commits=0,result,signal,release
 const commit=finalize=>{finalize();commits++}
 const done=ok=>{result=ok}
 engine.replace(entries,commit,done,{clips,when:'time',at:Date.now()+2200,validate:s=>{
  signal=s
  return new Promise(resolve=>release=resolve)
 }})
 await until(()=>result!==undefined)
 assert.equal(result,false)
 assert.ok(signal?.aborted)
 release(()=>assert.fail('Late check authorized a switch'))
 const progress=jobs.map(progressAt)
 await until(()=>jobs.every((j,i)=>advanced(j,progress[i],10)))
 assert.equal(commits,0)
 assert.ok(readers.every(r=>r.state.update==='rejected'&&!r.state.pending))
 result=undefined
 engine.replace(entries,commit,done,{clips,when:'now',validate:async()=>()=>{}})
 await until(()=>result!==undefined)
 assert.equal(result,true)
 assert.equal(commits,1)
 assert.deepEqual(jobs.map(j=>j.started),starts)
 assert.ok(readers.every(r=>r.state.update==='applied'&&!r.state.pending))
 assert.equal(workers.length,1)
})

test('timed handoff keeps sending both tracks through slow verification, commit and rollback',{timeout:30000},async t=>{
 const {engine,reader,workers,clips,dir,path,job}=fixture(t,undefined,5000,true)
 const launches=[],packets={},plans=[]
 workers[0].on('message',({readerLaunch})=>{
  if(readerLaunch&&launches.length<12)launches.push(readerLaunch)
 })
 const other=engine.reader(dir,null,[],30,clips)
 const second=engine.publish({name:'Other'},dir,other,()=>{},()=>{},()=>{},30)
 const jobs=[job,second],readers=[reader,other]
 await until(()=>jobs.every(j=>j.status==='running')&&readers.every(r=>r.state.backup==='ready'))
 const starts=jobs.map(j=>j.started),peaks={publisherVideo:0,publisherAudio:0},positions=[]
 workers[0].on('message',({measurement,complete,ok,snapshot})=>{
  if(complete&&ok)positions.push(snapshot.states.map(state=>state.clip?.position))
  if(measurement)for(const k of Object.keys(peaks)){
   const peak=measurement.peaks[k]
   if(peak&&peak.ms>peaks[k]){peaks[k]=peak.ms;packets[k]=peak}
  }
 })
 for(const rollback of [true,false]){
  await until(()=>readers.every(r=>r.state.backup==='ready'))
  let result,committedAt,completed=0,finalized=0
  const at=Date.now()+1250
  plans.push({requested:Date.now(),at,rollback})
  engine.replace(readers.map(reader=>({reader,path})),finalize=>{
   committedAt=Date.now()
   finalize()
   Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,1500)
   if(rollback)throw Error('simulated rename failure')
  },ok=>{completed++;result=ok},{clips,when:'time',at,validate:async()=>{
   await wait(350)
   return ()=>{finalized++}
  }})
  await until(()=>result!==undefined)
  await wait(450)
  assert.ok(committedAt>=at)
  assert.equal(finalized,1)
  assert.equal(completed,1)
  assert.equal(result,!rollback)
  assert.ok(readers.every(r=>!r.state.pending&&r.state.update===(rollback?'rejected':'applied')))
  assert.deepEqual(jobs.map(j=>j.started),starts)
  assert.equal(workers.length,1)
 }
 t.diagnostic(JSON.stringify(peaks))
 // Preserve enough timing evidence to distinguish slow reader startup,
 // starvation and a blocked event loop without weakening either assertion.
 const stalls=engine.incidents.filter(e=>e.kind==='playback-loop'||e.kind.startsWith('publisher-'))
 if(stalls.length||Object.values(peaks).some(ms=>ms>=180)){
  t.diagnostic(JSON.stringify({launches,plans,packets,incidents:incidentReport({playbackIncidents:engine.incidents})}))
 }
 assert.deepEqual(positions,[[1,1]])
 for(const ms of Object.values(peaks))assert.ok(ms>0&&ms<180,'Publisher gap '+ms+' ms')
 for(const verdict of ['queue-commit','queue-rollback'])
  assert.ok(engine.incidents.some(e=>e.kind===verdict&&e.ms>=1450))
 assert.ok(engine.incidents.every(e=>e.kind!=='playback-loop'&&!e.kind.startsWith('publisher-')))
})

for(const failure of ['reader','rollback'])test('verified recovery after '+failure+' loss during commit',{timeout:25000},async t=>{
 const rebuilt=[],results=[]
 const {reader,workers,clips,path,job}=fixture(t,async index=>rebuilt.push(index))
 await until(()=>job.status==='running'&&reader.state.backup==='ready')
 reader.replace(path,finalize=>{
  finalize()
  if(failure==='rollback')throw Object.assign(Error('rollback failed'),{playlistRollbackFailed:true})
  workers[0].postMessage({loseCandidate:true})
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,650)
 },ok=>results.push(ok),{clips,when:'now',validate:async()=>()=>{}})
 await until(()=>workers.length===2&&job.status==='running',16000)
 assert.deepEqual(rebuilt,[0])
 assert.deepEqual(results,[failure==='reader'])
 assert.equal(reader.state.pending,undefined)
 assert.equal(workers[0].threadId,-1)
})

test('recovery after commit cannot reuse a position from the previous playlist',{timeout:20000},async t=>{
 let recovered,accepted
 const {reader,workers,clips,path,job}=fixture(t,async index=>{recovered=index})
 await until(()=>job.status==='running'&&reader.state.clip)
 reader.replace(path,finalize=>{
  finalize()
  reader.state.clip.position=9
  void workers[0].terminate()
 },ok=>{accepted=ok},{clips,when:'now',validate:async()=>()=>{}})
 await until(()=>recovered!==undefined)
 assert.equal(recovered,0)
 assert.equal(accepted,true)
 assert.throws(()=>reader.cancel(),/no longer pending/)
})

// FFmpeg stream copy can report only output timestamps. Require the same
// amount of progress at the fixture's 30 fps, preferring real frame counts.
function progressAt({frame,outputUs}){return {frame,outputUs}}
function advanced(job,from,frames){
 if(from.frame||job.frame)return job.frame>from.frame+frames
 return job.outputUs>from.outputUs+frames*1e6/30
}

test('a blocked dashboard cannot interrupt playout or promote a cancelled validation',{timeout:20000},async t=>{
 const {engine,job,path,clips,reader}=fixture(t)
 await until(()=>job.status==='running'&&(job.frame>0||job.outputUs>0))
 const first=job.started,progress=progressAt(job)
 Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,1600)
 await until(()=>advanced(job,progress,25))
 assert.equal(job.started,first)
 assert.equal(job.retries,0)
 assert.ok(engine.incidents.some(e=>e.kind==='dashboard-loop'))
 let release,done,commits=0
 reader.replace(path,()=>commits++,(ok,cancelled)=>{done={ok,cancelled}},
  {clips,when:'now',validate:()=>new Promise(resolve=>release=resolve)})
 await until(()=>release)
 reader.cancel()
 release(()=>{})
 await wait(200)
 assert.deepEqual(done,{ok:false,cancelled:true})
 assert.equal(commits,0)
 assert.equal(reader.state.update,'cancelled')
 assert.equal(reader.state.pending,undefined)
})
