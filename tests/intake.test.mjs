import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import {createHash,randomUUID} from 'node:crypto'
import {block,intake,prefetch} from '../src/intake.mjs'
import {configureOBS} from '../src/obs.mjs'

const digest=b=>createHash('sha256').update(b).digest('hex')
function temp(t){
 const path=fs.mkdtempSync(os.tmpdir()+'/intake-')
 t.after(()=>fs.rmSync(path,{recursive:true,force:true}))
 return path
}
test('Resume after restart, reject offset conflicts, torn writes and corruption',async t=>{
 const dir=temp(t),slot=intake(dir),file={name:'test.mp4',preset:'auto',size:block+7}
 const {id}=slot.begin(file),a=Buffer.alloc(block,1),b=Buffer.alloc(7,2)
 await assert.rejects(slot.append(id,0,'bad',[a]))
 await slot.append(id,0,digest(a),[a])
 await assert.rejects(slot.append(id,0,digest(a),[a]))
 await assert.rejects(slot.finish(id))
 assert.throws(()=>slot.begin({...file,name:'another'}))
 fs.appendFileSync(dir+'/.upload.part','torn write')
 const resumed=intake(dir)
 assert.deepEqual(resumed.begin(file).hashes,[digest(a)])
 await assert.rejects(resumed.append(id,block,digest(b),[b.subarray(0,3)]),/verification/)
 await assert.rejects(resumed.append(id,block,digest(b),[b,b]),/too large/)
 await resumed.append(id,block,digest(b),[b.subarray(0,3),b.subarray(3)])
 const {part,digest:sum}=await resumed.finish(id)
 assert.equal(sum,digest(Buffer.concat([a,b])))
 fs.writeFileSync(part,Buffer.alloc(file.size))
 await assert.rejects(resumed.finish(id),/changed/)
 fs.utimesSync(dir+'/.upload.json',0,0)
 resumed.expire()
 assert.equal(fs.existsSync(part),false)
})
test('Read-ahead advances across skipped ticks and wraps back to the first clip',async t=>{
 const list=Array.from({length:4},(_,i)=>({id:randomUUID(),duration:20,digest:String(i),size:8}))
 let now=0,tick
 t.mock.method(globalThis,'setInterval',fn=>{tick=fn;return {unref(){}}})
 const files=[]
 t.mock.method(fs.promises,'open',async file=>{
  files.push(file)
  return {read:async()=>{},close:async()=>{}}
 })
 const stop=prefetch('mock',list,()=>true,()=>now)
 for(now of [9999,10000,18000,51000,61000,70000,80000,90000])await tick()
 stop()
 assert.deepEqual(files,[1,3,0,1].map(i=>'mock/'+list[i].id+'.mp4'))
})
test('Read-ahead respects boundaries and never edits media',async t=>{
 const dir=temp(t),videos=[1,2].map(i=>({id:randomUUID(),duration:8,digest:String(i),size:20}))
 const file=dir+'/'+videos[1].id+'.mp4'
 fs.writeFileSync(file,Buffer.alloc(20))
 const original=fs.promises.open
 const opened=t.mock.method(fs.promises,'open',(...args)=>original(...args))
 assert.equal(prefetch(dir,videos.slice(0,1),()=>true),undefined)
 const stop=prefetch(dir,videos,()=>true)
 stop()
 assert.equal(opened.mock.calls.length,1)
 assert.equal(opened.mock.calls[0].arguments[0],file)
 await (await opened.mock.calls[0].result).stat().catch(()=>{})
 assert.equal(fs.statSync(file).size,20)
})
for(const active of [true,false])test('OBS setup with active stream = '+active,async()=>{
 const requests=[]
 class Fake {
  constructor(){queueMicrotask(()=>this.reply(0,{authentication:{salt:'salt',challenge:'challenge'}}))}
  close(){}
  reply(op,d){this.onmessage({data:JSON.stringify({op,d})})}
  send(json){
   const {op,d}=JSON.parse(json)
   if(op===1){assert.ok(d.authentication);return this.reply(2,{})}
   requests.push(d.requestType)
   if(d.requestType==='SetStreamServiceSettings')assert.equal(d.requestData.streamServiceSettings.key,'example')
   this.reply(7,{...d,requestStatus:{result:true},responseData:{outputActive:active}})
  }
 }
 const result=configureOBS('rtmp://localhost/live/example','test',Fake)
 if(active)await assert.rejects(result,/Stop streaming/)
 else await result
 assert.deepEqual(requests,active?['GetStreamStatus']:['GetStreamStatus','SetStreamServiceSettings'])
})

test('100 GB admission and bounded metadata with a durable resume journal',async t=>{
 const dir=temp(t),slot=intake(dir),file={name:'archive.mp4',preset:'original',size:100e9}
 assert.throws(()=>slot.begin({...file,size:100e9+1}),/100 GB/)
 const {id}=slot.begin(file),chunk=Buffer.alloc(block,3),sum=digest(chunk)
 await slot.append(id,0,sum,[chunk])
 assert.ok(fs.statSync(dir+'/.upload.json').size<512)
 fs.appendFileSync(dir+'/.upload.hashes','unfinished')
 const next=intake(dir)
 assert.deepEqual(next.begin(file).hashes,[sum])
 await next.append(id,block,sum,[chunk])
 assert.deepEqual(intake(dir).begin(file).hashes,[sum,sum])
 next.discard()
 assert.deepEqual(fs.readdirSync(dir),[])
})
test('a paused 0.4 upload finishes after upgrading',async t=>{
 const dir=temp(t),slot=intake(dir),file={name:'previous.mp4',preset:'original',size:9}
 const id=randomUUID(),data=Buffer.from('old bytes')
 fs.writeFileSync(dir+'/.upload.part',data)
 fs.writeFileSync(dir+'/.upload.json',JSON.stringify({...file,id,offset:9,hashes:[digest(data)]}))
 assert.equal((await slot.finish(id)).digest,digest(data))
})
