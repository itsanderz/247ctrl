import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import {createHash,randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {audit,journal,prepareQueue} from '../src/reliability.mjs'
import {parser} from '../src/relay.js'
import {createPlayoutClock} from '../src/playlists.mjs'
import {linkFixture} from './support/link.mjs'

function temp(t){
 const dir=fs.mkdtempSync(os.tmpdir()+'/check-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 return dir
}

test('Large playback checks overlap within a fixed bound and preserve all 10,000 occurrences',async t=>{
 const list=Array.from({length:10000},(_,i)=>({id:'c'+(i===9999?0:i),size:10}))
 const blocks=new Set()
 let active=0,peak=0,calls=0,release
 const first=new Promise(resolve=>{release=resolve})
 const signal=new AbortController().signal
 t.mock.method(fs.promises,'lstat',async path=>{
  const id=Number(path.match(/^dir\/c(\d+)\.mp4$/)[1])
  if(++calls<=16)blocks.add(Math.floor(id/500))
  peak=Math.max(peak,++active)
  if(calls===1)await first
  else await Promise.resolve()
  active--
  return {isFile:()=>true,size:10}
 })
 const pending=prepareQueue('dir',list,signal)
 assert.ok(peak>1&&peak<=16)
 assert.equal(blocks.size,peak)
 release()
 assert.equal(await pending,list.map(v=>"file '"+v.id+".mp4'\n").join(''))
 assert.equal(calls,list.length)
 assert.ok(peak<=16)
})

test('Queue preparation rejects unsafe, changed and missing recordings even at the tail',async t=>{
 const dir=temp(t),a={id:'A',size:1},b={id:'B'}
 fs.writeFileSync(dir+'/A.mp4','a')
 fs.mkdirSync(dir+'/B.mp4')
 const signal=new AbortController().signal
 for(const last of [{id:'../A'},{id:'missing'},b,{...a,size:2},{...a,quarantined:true}]){
  const list=[...Array(64).fill(a),last]
  await assert.rejects(prepareQueue(dir,list,signal),last.quarantined?/failed verification/:/missing or has changed/)
 }
})

test('Stop cancels a pending queue without scheduling further file checks',async t=>{
 const controller=new AbortController()
 let calls=0
 t.mock.method(fs.promises,'lstat',async()=>{
  calls++
  await new Promise(resolve=>setImmediate(resolve))
  return {isFile:()=>true}
 })
 const queue=prepareQueue('dir',Array(10000).fill({id:'A'}),controller.signal)
 controller.abort()
 await assert.rejects(queue,{name:'AbortError'})
 assert.ok(calls>0&&calls<=16)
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
test('Receiver journal redacts, persists and handles a corrupt file',t=>{
 const dir=temp(t),log=journal(dir)
 const row={at:1,slot:1,elapsedMs:250,confirmed:true,issues:['silence','private'],name:'private'}
 assert.ok(log.append(row))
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
