import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import {createHash,randomUUID} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {audit,journal} from './reliability.mjs'
import {parser} from './relay.js'
import {linkFixture} from './test-support/link.mjs'

function temp(t){
 const dir=fs.mkdtempSync(os.tmpdir()+'/check-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 return dir
}

test('Compiled queue validator has bounded memory and rejects malformed entries',()=>{
 const module=new WebAssembly.Module(fs.readFileSync('bin/queue-format.wasm'))
 assert.deepEqual(WebAssembly.Module.imports(module),[])
 const {memory,input,capacity,valid}=new WebAssembly.Instance(module).exports
 assert.equal(memory.buffer.byteLength,65536)
 assert.throws(()=>memory.grow(1),RangeError)
 const block=Buffer.from(memory.buffer,input(),capacity())
 block.fill("file '"+randomUUID()+".mp4'\n")
 assert.equal(valid(block.length),1)
 for(const n of [0,47,block.length-1,block.length+48])assert.equal(valid(n),0)
 for(let i=0;i<48;i++){
  const byte=block[i]
  block[i]=0xff
  assert.equal(valid(48),0)
  block[i]=byte
 }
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
 const old=[fixture(valid),fixture(batch+line())]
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
 assert.match(preview.text,/2 eligible/)
 assert.match(preview.text,/49296 bytes/)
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
 assert.match(applied.text,/Removed 2/)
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
