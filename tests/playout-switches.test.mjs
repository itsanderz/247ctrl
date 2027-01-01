import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {installSwitchFaults,startSwitches} from '../scripts/playout-switches.mjs'
import {renditions} from '../src/renditions.mjs'
import {prepareSwitch} from '../src/vault.mjs'

function fixture(t){
 const dir=fs.mkdtempSync(join(tmpdir(),'247-playout-verification-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}))
 return dir
}

test('scheduled fault injection observes real promotion and rollback, without faulting the restore',async t=>{
 const dir=fixture(t),queue=join(dir,'queue.txt'),file=join(dir,'state.json')
 const files={renameSync:fs.renameSync}
 let holds=0
 assert.throws(()=>installSwitchFaults({dir:tmpdir(),files}),/disposable/)
 const counters=installSwitchFaults({dir,files,hold:()=>holds++})
 t.mock.method(fs,'renameSync',files.renameSync)
 fs.writeFileSync(queue,'previous')
 fs.writeFileSync(file,'previous')
 const versions=renditions({dir,state:{}})
 for(let i=1;i<=10;i++){
  const id='clip'+i
  fs.writeFileSync(join(dir,id+'.mp4'),'fixture')
  const controller=new AbortController(),signal=controller.signal
  const stage=await versions.stage([{id}],new Map(),assert.fail,signal)
  const promote=await prepareSwitch({file,revision:()=>1},()=>id,signal)
  const commit=await stage.validate(signal)
  if(i%2)commit(null,promote)
  else assert.throws(()=>commit(null,promote),/Simulated/)
  controller.abort()
  const active='clip'+(i%2?i:i-1)
  assert.equal(fs.readFileSync(file,'utf8'),active)
  assert.equal(fs.readFileSync(queue,'utf8'),"file '"+active+".mp4'\n")
 }
 assert.equal(holds,10)
 const {recentHolds,...summary}=counters()
 assert.deepEqual(summary,{attempts:10,holds:10,rollbacks:5,promoted:5})
 assert.equal(recentHolds.length,8)
 assert.ok(recentHolds.every((event,i)=>event.attempt===i+3&&event.rollback===!(event.attempt%2)))
})

const scenarios={none:'verifies delayed cuts, cancellations and restores',rollback:'detects a failed restore',
 early:'rejects an early promotion',extended:'covers every hour of a two-day schedule'}
for(const [fault,scenario] of Object.entries(scenarios))test('accelerated switch rehearsal '+scenario,async t=>{
 const dir=fixture(t)
 t.mock.timers.enable({apis:['Date'],now:100000})
 const now=()=>Date.now()-100000
 const extended=fault==='extended',hours=new Set()
 let active=['a','b','c'],draft=active,pending,update,serial=0,cuts=0,event
 function save(ids){
  fs.writeFileSync(join(dir,'queue.txt'),ids.map(id=>"file '"+id+".mp4'\n").join(''))
 }
 save(active)
 async function api(route,data){
  if(route==='move'){
   assert.equal(data.id,active.at(-1))
   draft=[data.id,...active.slice(0,-1)]
  }else if(route==='queue'){
   assert.equal(data.review,serial)
   assert(data.at>Date.now())
   pending={...data,persistent:true,id:++serial}
  }else if(route==='queue/cancel'){
   assert.equal(data.id,pending.id)
   pending=null
   update='cancelled'
  }else{
   assert.equal(route,'state')
   if(pending&&Date.now()>=pending.at){
    hours.add(Math.floor(now()/3600000))
    event={attempt:cuts+1,at:pending.at-(fault==='early'?1:0),ms:1500,rollback:cuts%2===1}
    pending=null
    if(++cuts%2){update='applied';active=draft}
    else update='rejected'
    save(fault==='rollback'?draft:active)
   }
   return {queueEditable:!pending,queueChanged:draft!==active,review:serial,
    videos:draft.map(id=>({id})),relay:{pending,update,clip:{position:1,remainingMs:40000}},
    audience:{nowPlaying:{id:active[0]}}}
  }
 }
 const finished=Promise.withResolvers()
 const getFaults=()=>({holds:cuts,recentHolds:[event]})
 const until=extended?48*3600000:150000
 const stop=startSwitches({api,now,fail:finished.resolve,until,dir,getFaults,sleep:async ms=>{
  t.mock.timers.tick(ms)
  if(now()>=until-(extended?25000:35000))finished.resolve()
 }})
 await finished.promise
 if(fault==='rollback')await assert.rejects(stop(),/Unexpected playlist/)
 else if(fault==='early')await assert.rejects(stop(),/before the scheduled time/)
 else if(extended){
  assert.deepEqual(await stop(),{attempts:544,applied:272,rollbacks:272,cancelled:1})
  assert.deepEqual([...hours],Array.from({length:48},(_,i)=>i))
 }
 else assert.deepEqual(await stop(),{attempts:4,applied:2,rollbacks:2,cancelled:1})
})
