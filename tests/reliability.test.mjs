import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import {join,relative} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {audit,journal,identity,prepareQueue} from '../src/reliability.mjs'
import {renditions} from '../src/renditions.mjs'
import {bookmark} from '../src/playout.mjs'
import {parser} from '../src/relay.js'
import {createPlayoutClock} from '../src/playlists.mjs'
import {linkFixture} from './support/link.mjs'

function temp(t){
 const dir=fs.mkdtempSync(os.tmpdir()+'/check-')
 // A failed scan rejects immediately. Let Windows release any outstanding
 // file handles before removing the fixture, without delaying production aborts.
 t.after(()=>{
  // Recursive removal itself calls lstat. Never send it through a test double.
  t.mock.restoreAll()
  return fs.promises.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100})
 })
 return dir
}

test('Large playback checks overlap within a fixed bound and preserve all 10,000 occurrences',async t=>{
 const list=Array.from({length:10000},(_,i)=>({id:'c'+(i===9999?0:i),size:10}))
 const blocks=new Set()
 let active=0,peak=0,calls=0,release
 const first=new Promise(resolve=>{release=resolve})
 const signal=new AbortController().signal
 t.mock.method(fs,'lstat',async(path,options,done)=>{
  const id=Number(path.match(/^dir\/c(\d+)\.mp4$/)[1])
  if(++calls<=48)blocks.add(Math.floor(id/200))
  peak=Math.max(peak,++active)
  if(calls===1)await first
  else await Promise.resolve()
  active--
  done(null,{isFile:()=>true,size:10})
 })
 const pending=prepareQueue('dir',list,signal)
 const bound=Number(process.env.UV_THREADPOOL_SIZE)>=8?48:16
 assert.ok(peak>1&&peak<=bound)
 assert.equal(blocks.size,peak)
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(calls,list.length)
 assert.equal(active,1)
 release()
 assert.equal(await pending,list.map(v=>"file '"+v.id+".mp4'\n").join(''))
 assert.equal(calls,list.length)
 assert.ok(peak<=bound)
})

test('Queue preparation rejects unsafe, changed and missing recordings even at the tail',async t=>{
 const dir=temp(t),a={id:'A',size:1},b={id:'B'}
 fs.writeFileSync(dir+'/A.mp4','a')
 fs.mkdirSync(dir+'/B.mp4')
 const signal=new AbortController().signal
 for(const last of [{id:'../A'},{id:['A']},{id:'missing'},b,{...a,size:2},{...a,quarantined:true}]){
  const list=[...Array(64).fill(a),last]
  await assert.rejects(prepareQueue(dir,list,signal),last.quarantined?/failed verification/:/missing or has changed/)
 }
})

test('Stop cancels a pending queue without scheduling further file checks',async t=>{
 const controller=new AbortController()
 let calls=0
 t.mock.method(fs,'lstat',(path,options,done)=>{
  calls++
  setImmediate(done,null,{isFile:()=>true})
 })
 const queue=prepareQueue('dir',Array(10000).fill({id:'A'}),controller.signal)
 controller.abort()
 await assert.rejects(queue,{name:'AbortError'})
 await new Promise(resolve=>setImmediate(resolve))
 assert.ok(calls>0&&calls<=48)
})

test('An empty or already cancelled queue issues no reads, and a failed read stops dispatch',async t=>{
 const controller=new AbortController(),callbacks=[]
 let fail=false
 const request=t.mock.method(fs,'lstat',(file,options,done)=>{
  if(fail)throw Error('private file path')
  callbacks.push(done)
 })
 assert.equal(await prepareQueue('dir',[],controller.signal),'')
 const list=Array.from({length:64},(_,i)=>({id:'v'+i}))
 await assert.rejects(prepareQueue('dir',list,AbortSignal.abort()),{name:'AbortError'})
 assert.equal(request.mock.callCount(),0)
 const pending=prepareQueue('dir',list,controller.signal)
 const initial=request.mock.callCount()
 fail=true
 callbacks.shift()(null,{isFile:()=>true})
 await assert.rejects(pending,/^Error: A recording is missing or has changed. Check the library\.$/)
 for(const callback of callbacks)callback(null,{isFile:()=>true})
 assert.equal(request.mock.callCount(),initial+1)
})

test('A staged switch validates every occurrence and shares source checks with position recovery',async t=>{
 const dir=temp(t),a={id:'A',size:1,duration:2},b={...a,id:'B'},list=[a,b,a]
 fs.writeFileSync(dir+'/A.mp4','a')
 fs.writeFileSync(dir+'/B.mp4','b')
 fs.writeFileSync(dir+'/queue.txt','old')
 const versions=renditions({dir,state:{videos:list}})
 const prepare=()=>versions.stage(list,new Map(),()=>{},new AbortController().signal)
 const pilot={session:'session',recipe:{},outputs:[]}
 const check=async mutate=>{
  const task=await prepare()
  assert.equal(fs.readFileSync(task.path,'utf8'),"file 'A.mp4'\nfile 'B.mp4'\nfile 'A.mp4'\n")
  mutate()
  let saved=false
  assert.throws(()=>task.commit(()=>{saved=true}))
  assert.equal(saved,false)
  assert.equal(fs.readFileSync(dir+'/queue.txt','utf8'),'old')
  task.cleanup()
 }
 await check(()=>fs.unlinkSync(dir+'/B.mp4'))
 fs.writeFileSync(dir+'/B.mp4','b')
 await check(()=>{
  fs.writeFileSync(dir+'/other.mp4','x')
  fs.renameSync(dir+'/other.mp4',dir+'/B.mp4')
 })
 await check(()=>{b.quarantined=true})
 delete b.quarantined
 await check(()=>{list[2]=b})
 list[2]=a
 const task=await prepare()
 let calls=0,position
 const lstat=fs.lstatSync
 const spy=t.mock.method(fs,'lstatSync',(...args)=>{calls++;return lstat(...args)})
 task.commit(keys=>{position=bookmark(dir,pilot,list,25,()=>{},keys)})
 assert.equal(calls,list.length)
 spy.mock.restore()
 await position.write({position:3,keyframe:5})
 assert.deepEqual(bookmark(dir,pilot,list,25,()=>{}).restore(),{index:2,frame:5})
})

test('A fresh switch check coalesces repeated paths but still visits both hard-link names',async t=>{
 const dir=temp(t),a={id:'A',size:1},b={id:'B',size:1}
 fs.writeFileSync(dir+'/A.mp4','a')
 fs.linkSync(dir+'/A.mp4',dir+'/B.mp4')
 fs.writeFileSync(dir+'/queue.txt','old')
 const list=[a,b,...Array(100).fill(a),b],state={videos:list}
 const signal=new AbortController().signal
 const api=renditions({dir,state})
 for(const invalid of [{...a,size:2},{...a,quarantined:true}]){
  await assert.rejects(api.stage([invalid,a],new Map(),()=>{},signal))
 }
 const probe=t.mock.method(fs,'lstat')
 const task=await api.stage(list,new Map(),()=>{},signal)
 assert.deepEqual(probe.mock.calls.map(c=>c.arguments[0]).sort(),[dir+'/A.mp4',dir+'/B.mp4'])
 probe.mock.resetCalls()
 const finish=await task.validate(signal)
 assert.deepEqual(probe.mock.calls.map(c=>c.arguments[0]).sort(),[dir+'/A.mp4',dir+'/B.mp4'])
 const sync=t.mock.method(fs,'lstatSync')
 let keys
 finish(k=>{keys=k})
 assert.equal(sync.mock.callCount(),2)
 assert.equal(keys.length,list.length)
 assert.equal(new Set(keys).size,1)
 assert.equal(fs.readFileSync(dir+'/queue.txt','utf8'),list.map(v=>"file '"+v.id+".mp4'\n").join(''))
 assert.throws(()=>finish())
 assert.throws(()=>task.commit())
 await assert.rejects(task.validate(signal))
})

test('Async switch failure, expired results and late edits always keep the old queue',async t=>{
 const dir=temp(t),a={id:'A',size:1},b={id:'B',size:1},c={id:'C',size:1}
 for(const v of [a,b,c])fs.writeFileSync(dir+'/'+v.id+'.mp4','x')
 fs.writeFileSync(dir+'/queue.txt','old')
 const replace=id=>{
  fs.writeFileSync(dir+'/new.mp4','y')
  fs.renameSync(dir+'/new.mp4',dir+'/'+id+'.mp4')
 }
 async function reject(before,after){
  const list=[a,b,{...a},c]
  const {signal}=new AbortController(),cancel=new AbortController()
  const task=await renditions({dir,state:{videos:list}}).stage(list,new Map(),()=>{},signal)
  let saved=false
  if(before){
   before()
   await assert.rejects(task.validate(signal))
  }else{
   const finish=await task.validate(cancel.signal)
   await after(list,cancel,task)
   assert.throws(()=>finish(undefined,()=>{saved=true}))
  }
  task.cleanup()
  assert.equal(saved,false)
  assert.equal(fs.readFileSync(dir+'/queue.txt','utf8'),'old')
 }
 await reject(()=>replace('B'))
 await reject(()=>fs.unlinkSync(dir+'/C.mp4'))
 fs.writeFileSync(dir+'/C.mp4','z')
 await reject(null,()=>replace('A'))
 await reject(null,()=>replace('C'))
 await reject(null,list=>{list[2].size=2})
 await reject(null,list=>{list[2].quarantined=true})
 await reject(null,list=>{list[1]=a})
 await reject(null,list=>list.pop())
 await reject(null,(_,cancel)=>cancel.abort())
 await reject(null,(_,cancel,task)=>task.cleanup())
 await reject(null,()=>new Promise(resolve=>setImmediate(resolve)))
})

function switchFixture(t){
 const dir=temp(t),videos=Array.from({length:40},(_,i)=>({id:'v'+i,size:1}))
 const list=[...videos,videos[0],videos[15]],state={videos,variants:{}}
 const readers=new Map([[0,{}],[2500,{}],[4500,{}]])
 const paths=[],queues=[]
 for(const rate of readers.keys()){
  const root=rate?join(dir,'quality-'+rate):dir
  if(rate)fs.mkdirSync(root)
  queues.push(join(root,'queue.txt'))
  fs.writeFileSync(join(root,'queue.txt'),'old')
  for(const v of videos){
   const file=join(root,v.id+'.mp4')
   fs.writeFileSync(file,'x')
   paths.push(relative(dir,file))
   if(rate)state.variants[rate+'-'+v.id]={...v,original:identity(dir,v).key,stamp:identity(root,v).key}
  }
 }
 const api=renditions({dir,state}),signal=new AbortController().signal
 return {dir,paths,queues,signal,stage:()=>api.stage(list,readers,()=>{},signal)}
}

test('One slow file holds adoption but leaves every other source and quality check free to run',async t=>{
 const {dir,paths,queues,signal,stage}=switchFixture(t)
 const task=await stage(),seen=[]
 t.after(task.cleanup)
 let release,active=0,peak=0,settled=false
 t.mock.method(fs,'lstat',(file,options,done)=>{
  seen.push(relative(dir,file))
  peak=Math.max(peak,++active)
  const complete=()=>{active--;done(null,fs.lstatSync(file,options))}
  if(!release)release=complete
  else queueMicrotask(complete)
 })
 const check=task.validate(signal)
 check.then(()=>{settled=true},()=>{settled=true})
 // All unblocked callbacks drain before this turn, regardless of disk speed.
 await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(seen.sort(),paths.sort())
 assert.ok(peak>1&&peak<=16)
 assert.equal(active,1)
 assert.equal(settled,false)
 for(const q of queues)assert.equal(fs.readFileSync(q,'utf8'),'old')
 release()
 const finish=await check
 finish()
 assert.equal(seen.length,paths.length)
 for(const q of queues)assert.match(fs.readFileSync(q,'utf8'),/^file 'v0\.mp4'/)
})

test('Cancellation or a read error stops the final scan across all qualities despite late callbacks',async t=>{
 const {stage,queues}=switchFixture(t)
 for(const abort of [true,false]){
  const task=await stage(),cancel=new AbortController(),callbacks=[]
  const blocked=t.mock.method(fs,'lstat',(file,options,done)=>{
   callbacks.push(error=>done(error,error?undefined:fs.lstatSync(file,options)))
  })
  const check=task.validate(cancel.signal)
  const calls=blocked.mock.callCount()
  assert.ok(calls>1&&calls<=16)
  if(abort)cancel.abort()
  else callbacks.shift()(Error('private file path'))
  await assert.rejects(check,abort?{name:'AbortError'}:/^Error: A recording is missing or has changed\. Check the library\.$/)
  for(const callback of callbacks)callback()
  assert.equal(blocked.mock.callCount(),calls)
  blocked.mock.restore()
  task.cleanup()
  for(const q of queues)assert.equal(fs.readFileSync(q,'utf8'),'old')
 }
})

test('A fresh switch rejects a non-file or any one-unit change to the full BigInt identity',async t=>{
 const dir=temp(t),list=[{id:'A'},{id:'B'},{id:'C'}],signal=new AbortController().signal
 fs.writeFileSync(dir+'/queue.txt','old')
 const api=renditions({dir,state:{videos:list}})
 const original={isFile:()=>true,dev:1n,ino:2n**60n,size:5n,mtimeNs:2n**61n,ctimeNs:2n**61n}
 let middle
 const probe=t.mock.method(fs,'lstat',(file,options,done)=>{
  queueMicrotask(()=>done(null,file===dir+'/B.mp4'?middle:original))
 })
 for(const field of Object.keys(original)){
  middle=original
  const task=await api.stage(list,new Map(),()=>{},signal)
  middle={...original,[field]:field==='isFile'?()=>false:original[field]+1n}
  await assert.rejects(task.validate(signal),/^Error: A recording is missing or has changed\. Check the library\.$/,field)
  task.cleanup()
  assert.equal(fs.readFileSync(dir+'/queue.txt','utf8'),'old')
 }
 assert.ok(probe.mock.calls.every(c=>c.arguments[1].bigint===true))
})

test('A rendition change or storage failure rolls back every playlist before reader adoption',async t=>{
 const dir=temp(t),v={id:'A',size:1},list=[v,v],state={videos:list,variants:{}}
 fs.writeFileSync(dir+'/A.mp4','a')
 fs.writeFileSync(dir+'/queue.txt','before')
 const readers=new Map([[0,{}],[2500,{}],[4500,{}]])
 for(const rate of [2500,4500]){
  const folder=dir+'/quality-'+rate
  fs.mkdirSync(folder)
  fs.writeFileSync(folder+'/queue.txt','prior '+rate)
  fs.writeFileSync(folder+'/B.mp4','b')
  state.variants[rate+'-A']={id:'B',size:1,original:identity(dir,v).key,stamp:identity(folder,{id:'B'}).key}
 }
 const versions=renditions({dir,state})
 const stage=()=>versions.stage(list,readers,()=>{},new AbortController().signal)
 const unchanged=()=>{
  assert.equal(fs.readFileSync(dir+'/queue.txt','utf8'),'before')
  for(const rate of [2500,4500])assert.equal(fs.readFileSync(dir+'/quality-'+rate+'/queue.txt','utf8'),'prior '+rate)
 }
 const first=await stage()
 assert.equal(first.entries.length,3)
 const signal=new AbortController().signal
 const finish=await first.validate(signal)
 const full=t.mock.method(fs,'writeFileSync',()=>{throw Error('no space available')})
 assert.throws(()=>finish(undefined,()=>{throw Error('disk full')}),/disk full/)
 assert.equal(full.mock.callCount(),0)
 full.mock.restore()
 unchanged()
 const remapped=await stage()
 const stale=await remapped.validate(signal)
 const stamp=state.variants['2500-A'].stamp
 state.variants['2500-A'].stamp='changed'
 assert.throws(()=>stale(),/Version changed/)
 state.variants['2500-A'].stamp=stamp
 remapped.cleanup()
 unchanged()
 const partial=await stage()
 const rename=fs.renameSync
 const fault=t.mock.method(fs,'renameSync',(from,to)=>{
  if(to.includes('quality-4500'))throw Error('locked')
  return rename(from,to)
 })
 assert.throws(()=>partial.commit(),/locked/)
 fault.mock.restore()
 unchanged()
 const second=await stage()
 const checking=await stage()
 fs.writeFileSync(dir+'/other.mp4','z')
 fs.renameSync(dir+'/other.mp4',dir+'/quality-4500/B.mp4')
 await assert.rejects(checking.validate(signal))
 checking.cleanup()
 assert.throws(()=>second.commit())
 second.cleanup()
 unchanged()
 await assert.rejects(stage())
 unchanged()
})

test('a failed playlist restore retains the backup and requires verified recovery',async t=>{
 const dir=temp(t),list=[{id:'A',size:1}]
 fs.writeFileSync(dir+'/A.mp4','a')
 fs.writeFileSync(dir+'/queue.txt','last good')
 const api=renditions({dir,state:{videos:list}})
 const signal=new AbortController().signal
 const stage=await api.stage(list,new Map(),()=>{},signal)
 const finalize=await stage.validate(signal)
 const rename=fs.renameSync
 let calls=0
 t.mock.method(fs,'renameSync',(from,to)=>{
  if(++calls===2)throw Error('locked')
  return rename(from,to)
 })
 assert.throws(()=>finalize(undefined,()=>{throw Error('persist failed')}),
  e=>e.playlistRollbackFailed===true&&e.cause.message==='persist failed')
 stage.cleanup()
 const files=fs.readdirSync(dir).filter(f=>f.startsWith('next-'))
 assert.equal(files.length,1)
 assert.equal(fs.readFileSync(dir+'/'+files[0],'utf8'),'last good')
})

test('Direct playout follows committed occurrences, frame cuts and loops',()=>{
 const a={id:'A',duration:2,frames:50,profile:'640/360/25/1/1/12800/48000/2'}
 const b={id:'B',duration:1,frames:null,profile:a.profile}
 const videos=[a,b,a]
 const clock=createPlayoutClock(videos)
 videos.splice(0,1)
 const at=frame=>clock([{status:'running',updated:100,frame,outputUs:2300000}],100)
 assert.deepEqual(at(1),{position:1,remainingMs:1960})
 assert.deepEqual(at(50),{position:1,remainingMs:0})
 assert.deepEqual(at(51),{position:2,remainingMs:960})
 assert.deepEqual(at(75),{position:2,remainingMs:0})
 assert.deepEqual(at(76),{position:3,remainingMs:1960})
 assert.deepEqual(at(125),{position:3,remainingMs:0})
 assert.deepEqual(at(126),at(1))
 assert.deepEqual(at(125*1000000+51),at(51))
})

test('Direct playout uses output timestamps when FFmpeg omits frames',()=>{
 const clock=createPlayoutClock([{duration:1.125},{duration:2.5}])
 const at=outputUs=>clock([{status:'running',updated:100,frame:0,outputUs}],100)
 assert.equal(at(0),null)
 assert.deepEqual(at(1124999),{position:1,remainingMs:1})
 assert.deepEqual(at(1125000),{position:2,remainingMs:2500})
 assert.deepEqual(at(3625000),{position:1,remainingMs:1125})
 assert.deepEqual(at(3625000*3+125000),{position:1,remainingMs:1000})
})

test('Independent readers report only fresh, consistent progress across retries',()=>{
 const clip={id:'A',duration:10,frames:250}
 const clock=createPlayoutClock([clip,clip])
 const job={status:'running',updated:10000,frame:125}
 const read=(...jobs)=>clock(jobs,10000)
 assert.equal(read(),null)
 assert.equal(createPlayoutClock([])([job],10000),null)
 assert.equal(read({...job,updated:5000}),null)
 assert.equal(read({...job,updated:10001}),null)
 assert.equal(read({...job,status:'starting'}),null)
 assert.equal(read({...job,status:'retrying'}),null)
 const retry={...job,status:'retrying',frame:375}
 assert.deepEqual(read(retry,job),{position:1,remainingMs:5000})
 assert.equal(read({...retry,status:'running'},job),null)
 const restarted={...job,frame:1,retries:1}
 assert.equal(read(restarted,job),null)
 assert.deepEqual(read(restarted),{position:1,remainingMs:9960})
 const other={...job,updated:9600,frame:0,outputUs:4600000}
 assert.deepEqual(read(other,job),read(job))
 assert.deepEqual(read(job,other),read(job))
})

test('Compiled queue validator has bounded memory and rejects malformed entries',()=>{
 const module=new WebAssembly.Module(fs.readFileSync('bin/queue-format.wasm'))
 assert.deepEqual(WebAssembly.Module.imports(module),[])
 const {memory,input,capacity,valid}=new WebAssembly.Instance(module).exports
 assert.equal(memory.buffer.byteLength,65536)
 assert.throws(()=>memory.grow(1),RangeError)
 const block=Buffer.from(memory.buffer,input(),capacity())
 assert.equal(block.length,1024*48)
 block.fill("file '"+randomUUID()+".mp4'\n")
 assert.equal(valid(block.length),1)
 for(const n of [0,-1,block.length+1,block.length+48,0xffffffff])assert.equal(valid(n),0)
 for(let n=1;n<48;n++){
  assert.equal(valid(48+n),0)
  assert.equal(valid(block.length-n),0)
 }
 // Compare every possible byte in a middle record to the original text format.
 // Latin-1 preserves the high bit, unlike Node's ASCII decoder.
 const entry=/^file '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.mp4'\n$/
 for(let i=0;i<48;i++){
  const saved=block[48+i]
  for(let b=0;b<256;b++){
   block[48+i]=b
   const expected=entry.test(block.toString('latin1',48,96))
   assert.equal(valid(3*48),Number(expected),'byte '+b+' at position '+i)
  }
  block[48+i]=saved
 }
 block[block.length-1]=0xff
 assert.equal(valid(block.length-48),1)
 assert.equal(valid(block.length),0)
})

test('Legacy queue cleanup previews by default and only removes old, complete pending lists offline',async t=>{
 const root=temp(t),dir=root+'/channel data'
 fs.mkdirSync(dir)
 const line=()=>"file '"+randomUUID()+".mp4'\n"
 const name=()=>'next-'+randomUUID()+'.txt'
 const valid=line()+line()
 function fixture(contents,days=10,base=name()){
  const path=dir+'/'+base,when=new Date(Date.now()-days*86400000)
  fs.writeFileSync(path,contents)
  fs.utimesSync(path,when,when)
  return path
 }
 const batch=line().repeat(1024)
 const largest=line().repeat(21845) // Last complete record below 1 MiB.
 const old=[fixture(valid),fixture(batch+line()),fixture(largest)]
 fixture(batch+line().replace(/(?<=^file '.{14})4/,'5'))
 fixture(line().repeat(21846)) // First complete record beyond 1 MiB.
 fixture(line().replace(/-[89ab]([a-f0-9]{3}-[a-f0-9]{12})/,'-7$1'))
 fixture(valid,0)
 fixture(valid,7.5)
 fixture(valid,-1)
 fixture('')
 fixture(line()+'trailing data')
 fixture(line()+line().replace(/^file './,"file 'z"))
 fixture(valid,10,'queue.txt')
 fixture(valid,10,'next-notes.txt')
 fixture(valid,10,'next-reader-'+randomUUID()+'.txt')
 fixture(valid,10,'next-'+process.pid+'-'+randomUUID()+'.txt')
 fixture(valid,10,'next-99999999-'+randomUUID()+'.txt')
 fixture(valid,10,'state.json')
 fs.mkdirSync(dir+'/'+name())
 const linked=fixture(valid)
 fs.linkSync(linked,root+'/other.txt')
 fs.mkdirSync(root+'/other')
 const outside=fixture(valid,10,'../other/outside.txt')
 linkFixture(outside,dir+'/'+name())
 const before=fs.readdirSync(dir)
 const server=createServer()
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 t.after(()=>{if(server.listening)server.close()})
 const env={...process.env,DATA_DIR:dir,SITE_ONLY:'0',BIND:'127.0.0.1',PORT:String(server.address().port)}
 function run(...args){
  const r=spawnSync(process.execPath,['bin/247.mjs','cleanup-queues',...args],{env,encoding:'utf8',timeout:5000})
  assert.ifError(r.error)
  assert.doesNotMatch(r.stdout+r.stderr,/channel data|\.mp4|next-[a-f0-9]{8}/)
  return {status:r.status,text:r.stdout+r.stderr}
 }
 const preview=run()
 assert.equal(preview.status,0)
 assert.match(preview.text,/3 eligible/)
 assert.ok(preview.text.includes((valid.length+batch.length+48+largest.length)+' bytes'))
 assert.deepEqual(run('--dry-run'),preview)
 const busy=run('--apply')
 assert.notEqual(busy.status,0)
 assert.match(busy.text,/port.*in use/i)
 server.close()
 await once(server,'close')
 assert.notEqual(run('--apply','--force').status,0)
 env.BIND='127.0.0.2'
 assert.notEqual(run('--apply').status,0)
 env.BIND='127.0.0.1'
 env.SITE_ONLY='1'
 assert.notEqual(run('--apply').status,0)
 env.SITE_ONLY='0'
 assert.deepEqual(fs.readdirSync(dir),before)
 const applied=run('--apply')
 assert.equal(applied.status,0)
 assert.match(applied.text,/Removed 3/)
 assert.deepEqual(fs.readdirSync(dir),before.filter(base=>!old.includes(dir+'/'+base)))
 assert.equal(fs.readFileSync(outside,'utf8'),valid)
 assert.match(run('--apply').text,/Removed 0/)
})

test('Media audit checks each hard link against its expected digest, refuses symlinks',async t=>{
 const dir=temp(t)
 fs.mkdirSync(dir+'/source')
 const original=dir+'/source/original.mp4'
 fs.writeFileSync(original,'original')
 fs.linkSync(original,dir+'/a.mp4')
 fs.linkSync(original,dir+'/b.mp4')
 const linked=linkFixture(original,dir+'/c.mp4')
 assert.ok(fs.lstatSync(dir+'/c.mp4').isSymbolicLink())
 assert.equal(fs.readFileSync(linked,'utf8'),'original')
 const digest=createHash('sha256').update('original').digest('hex')
 const videos=[{id:'a',digest},{id:'b',digest:'incorrect'},{id:'c',digest},{id:'missing'},{id:'../a'}]
 const result=await audit(dir,videos)
 assert.equal(result.verified,1)
 assert.equal(result.sharedBytes,8)
 assert.equal(result.uniqueBytes,8)
 assert.deepEqual(result.failed,[2,3,4,5])
})
test('Receiver journal redacts, persists and handles a corrupt file',async t=>{
 const dir=temp(t),log=journal(dir)
 const row={at:1,slot:1,elapsedMs:250,confirmed:true,issues:['silence','private'],name:'private'}
 assert.ok(await log.append(row))
 const restored=journal(dir).view()
 assert.equal(restored.rows.length,1)
 assert.doesNotMatch(JSON.stringify(restored),/private/)
 fs.writeFileSync(dir+'/receivers.json','{')
 assert.equal(journal(dir).view().saved,false)
})
test('FLV fragment boundaries preserve complete tags, exclude metadata and partial tails',()=>{
 const tags=[8,18,9,8].map((type,i)=>{
  const b=Buffer.alloc(17+i*16384,type)
  b.writeUIntBE(b.length-15,1,3)
  return b
 })
 const source=Buffer.concat([Buffer.alloc(13),...tags,tags[2].subarray(0,30)])
 for(const n of [1,4,11,13,15,17,1024,65536,source.length]){
  const frames=[],write=parser(tag=>frames.push(tag))
  for(let i=0;i<source.length;i+=n)write(source.subarray(i,i+n))
  assert.deepEqual(frames,[tags[0],tags[2],tags[3]])
 }
})

test('Remote broadcast confirmation uses only the reviewed configuration and expires on disconnect',async()=>{
 const {runInNewContext}=await import('node:vm')
 const source=fs.readFileSync('public/remote.js','utf8')
 const controls={},requests=[],errors=[]
 const noop=()=>{}
 const $=id=>controls[id]??={replaceChildren:noop,append:noop,showModal(){this.open=true},close(){this.open=false}}
 const context={
  $,state:{review:'original',outputs:[{name:'First'}]},reviewed:null,
  document:{createElement:()=>({querySelector:()=>$('name')}),createTextNode:String},
  api:async(path,body)=>requests.push([path,body.review]),sheetError:(dialog,msg)=>errors.push(msg),
  ico:noop,updateOfflineBanner:noop,buzz:noop,toast:noop,refresh:noop
 }
 runInNewContext(source.slice(source.indexOf('function invalidateReview('),source.indexOf("$('tileNext').onclick")),context)
 $('tileLive').onclick()
 context.state={review:'changed',outputs:[{name:'Different'}]}
 await $('confirmGoLive').onclick()
 assert.equal($('confirmGoLive').disabled,true)
 assert.match(errors[0],/review/i)
 $('tileLive').onclick()
 context.disconnected()
 await $('confirmGoLive').onclick()
 assert.equal($('confirmGoLive').disabled,true)
 assert.deepEqual(requests,[])
 $('tileLive').disabled=false
 $('tileLive').onclick()
 await Promise.all([$('confirmGoLive').onclick(),$('confirmGoLive').onclick()])
 assert.deepEqual(requests,[['start','changed']])
})
