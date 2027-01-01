import test from 'node:test'
import assert from 'node:assert/strict'
import {buildEpg,guideTransition} from '../src/epg.mjs'
import {createBus} from '../src/bus.mjs'
import {EventEmitter,once} from 'node:events'
import {fork} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

test('slow subscriber is dropped without delaying healthy viewers',t=>{
 const bus=createBus()
 t.after(()=>bus.close())
 const frames=[]
 const res={writeHead(){},write(){},end(){}}
 let closed=false
 bus.subscribe('rail',new EventEmitter(),{...res,writableLength:300000,destroy(){closed=true}})
 bus.subscribe('rail',new EventEmitter(),{...res,write(s){frames.push(s)}})
 bus.emit('rail','guide',{title:'Latest'})
 assert.equal(closed,true)
 assert.equal(bus.count('rail'),1)
 assert.match(frames.at(-1),/Latest/)
})

test('watch snapshots and updates follow the public schedule, older clients stay compatible',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'guide-stream-'))
 const videos=Array.from({length:100},(_,i)=>({id:'item'+i,name:'Show '+i,duration:60,size:1}))
 fs.writeFileSync(path.join(dir,'state.json'),JSON.stringify({videos,outputs:[],ratings:{}}))
 const base='http://127.0.0.1:33511/api/public/'
 const child=fork('server.js',[],{silent:true,env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,
  DATA_DIR:dir,BIND:'127.0.0.1',PORT:'33511',RESUME_BROADCAST:'0'}})
 const signal=AbortSignal.timeout(15000)
 t.after(async()=>{
  if(child.kill())await once(child,'exit')
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})
 })
 await once(child.stdout,'data',{signal})
 async function* events(opt){
  const r=await fetch(base+'events'+opt,{signal})
  let buffer=''
  for await(const chunk of r.body.pipeThrough(new TextDecoderStream())){
   buffer+=chunk
   while(buffer.includes('\n\n')){
    const i=buffer.indexOf('\n\n')
    const line=buffer.slice(0,i).split('\n').find(l=>l.startsWith('data: '))
    buffer=buffer.slice(i+2)
    if(line)yield JSON.parse(line.slice(6))
   }
  }
 }
 const watch=events('?rail=24'),old=events('')
 const schedule=async(suffix='')=>(await (await fetch(base+'epg'+suffix,{signal})).json()).slots
 try{
  const first=(await watch.next()).value.rail.slots
  assert.equal(first.length,24)
  assert.equal((await old.next()).value.rail,undefined)
  const slots=await schedule()
  assert.equal(slots.length,80)
  assert.equal((await schedule('?hours=24')).length,1440)
  assert.deepEqual(first.map(s=>s.title),slots.slice(0,24).map(s=>s.title))
  const vote=await fetch(base+'rate',{method:'POST',headers:{'X-247':'1'},body:JSON.stringify({videoId:'item0',stars:4}),signal})
  assert.ok(vote.ok)
  assert.equal((await schedule())[0].rating.avg,4)
  assert.equal((await old.next()).value.rail,undefined)
  assert.equal((await watch.next()).value.rail.slots[0].rating.avg,4)
  const reconnect=events('?rail=24')
  try{assert.equal((await reconnect.next()).value.rail.slots[0].rating.avg,4)}
  finally{await reconnect.return()}
 }finally{await watch.return();await old.return()}
})

test('open guide follows a daypart change even with no edits or new clip',()=>{
 const time=new Date(2026,0,20,17,59,0).getTime()
 const videos=['A','B','C','D'].map(id=>({id,name:id,duration:20}))
 const blocks=[{id:'day',startHour:0,endHour:18,rule:'playlist'},{id:'night',startHour:18,endHour:24,rule:'recent'}]
 for(const committed of [false,true]){
  const view=t=>buildEpg({videos,blocks,committed,now:time+t,remainingMs:committed?7200000-t:null})
  const guide=t=>committed?{nowPlaying:{id:'A',elapsedSec:t/1000,remainingMs:7200000-t}}:{}
  const {current}=guideTransition(null,guide(0),false,true,time)
  assert.equal(guideTransition(current,guide(5000),false,true,time+5000).emit,false)
  const next=guideTransition(current,guide(60000),false,true,time+60000)
  assert.ok(next.changed&&next.emit)
  assert.equal(view(0).slots[0].blockId,'day')
  assert.equal(view(60000).slots[0].blockId,'night')
  assert.equal(view(0).slots[1].videoId,'B')
  assert.equal(view(60000).slots[1].videoId,committed?'B':'C')
  if(committed)assert.equal(view(0).slots[1].startMs,view(60000).slots[1].startMs)
  assert.equal(guideTransition(next.current,guide(60000),false,true,time+61000).emit,false)
 }
})
