import test from 'node:test'
import assert from 'node:assert/strict'
import {autopilot,defaults,validate,discoverer,select,windowAt} from './workflow.mjs'
const recipe={...defaults,start:'23:30',minutes:90}
const now=Date.parse('2026-01-02T00:30Z')
const flush=()=>new Promise(resolve=>setImmediate(resolve))
function setup(extra={}){
 const state={videos:[{name:'A',duration:1},{name:'B',duration:2}],outputs:[{id:'dest',url:'PRIVATE'}]}
 const calls=[]
 let time=now
 const pilot=autopilot({state,save(){},note(){},clock:()=>time,inspect:()=>({ready:true,free:12e9}),
  play:(test,videos)=>calls.push([test,videos.map(v=>v.name)]),stop:()=>calls.push('stop'),...extra})
 return {pilot,state,calls,at(t){time=t;pilot.tick()}}
}
test('versioned data only, deterministic shuffle and non-mutating queue',()=>{
 for(const bad of [{target:'other'},{minutes:0},{minutes:1441},{limit:-1},{channel:'https://site'},{start:'25:00'},{run:'shell'},{version:2}])assert.throws(()=>validate({...recipe,...bad}))
 const a=[1,2,3,4]
 assert.deepEqual(select({...recipe,order:'recent',limit:2},a,now),[4,3])
 const shuffled=()=>select({...recipe,order:'shuffle'},a,now)
 assert.deepEqual(shuffled(),shuffled())
 assert.deepEqual(shuffled().sort(),a)
 assert.deepEqual(a,[1,2,3,4])
})
test('overnight window, end exclusive, daily repeat, emergency pause',()=>{
 const {pilot,calls,at}=setup()
 assert.equal(windowAt(recipe,now).active,true)
 assert.equal(windowAt(recipe,now+1800000).active,false)
 const p=pilot.configure({action:'preview',recipe})
 assert.equal(p.seconds,3)
 assert.ok(!JSON.stringify(p).includes('PRIVATE'))
 assert.deepEqual(calls,[])
 pilot.configure({action:'arm',recipe})
 pilot.tick()
 assert.deepEqual(calls,[[true,['A','B']]])
 at(now+1800000)
 assert.equal(calls.at(-1),'stop')
 at(now+86400000)
 pilot.pause()
 at(now+2*86400000)
 assert.equal(calls.length,4)
})
test('public output requires explicit consent and pinned destination IDs',()=>{
 const {pilot,state,calls,at}=setup()
 const arm={action:'arm',recipe:{...recipe,target:'broadcast'},outputs:['dest']}
 assert.throws(()=>pilot.configure(arm))
 assert.throws(()=>pilot.configure({...arm,confirm:true,outputs:['old']}))
 pilot.configure({...arm,confirm:true})
 assert.equal(calls[0][0],false)
 assert.throws(()=>pilot.configure({action:'save',recipe}))
 state.outputs[0].id='new'
 at(now+86400000)
 assert.equal(pilot.enabled(),false)
 assert.equal(calls.length,2)
})
test('Twitch discovery skips live sources, uses fixed endpoints and caches access',async()=>{
 const responses=[{access_token:'token',expires_in:3600},[{id:'42'}],[{}],[{id:'42'}],[],[{id:'123',viewable:'public',user_id:'42'}]]
 const fetch=async(url,options)=>{
  assert.equal(options.redirect,'error')
  assert.ok(!url.includes('secret'))
  const row=responses.shift()
  return {ok:true,json:()=>Array.isArray(row)?{data:row}:row}
 }
 const discover=discoverer('client','secret',fetch)
 assert.equal(await discover('demo'),null)
 assert.equal(await discover('demo'),'123')
 assert.equal(responses.length,0)
})
test('consent, disk reserve, duplicate prevention and disarm during discovery',async()=>{
 const req={action:'arm',recipe:{...recipe,channel:'demo'}}
 const seen=[]
 const opts={discover:async()=>'123',ingest:id=>seen.push(id)}
 const {pilot,at}=setup(opts)
 assert.throws(()=>pilot.configure(req))
 req.authorized=true
 pilot.configure(req);await flush();at(now+900001);await flush()
 const low=setup({...opts,inspect:()=>({ready:true,free:1})})
 low.pilot.configure(req);await flush()
 const late=setup(opts)
 late.pilot.configure(req);late.pilot.pause();await flush()
 assert.deepEqual(seen,['123'])
})
test('disk failure cannot prevent emergency stop or restart the run in memory',()=>{
 let disk=true
 const {pilot,calls}=setup({save(){if(!disk)throw Error('disk')}})
 pilot.configure({action:'arm',recipe})
 disk=false
 assert.throws(()=>pilot.pause(),/Stopped in memory/)
 pilot.tick()
 assert.equal(calls.length,2)
 assert.equal(calls.at(-1),'stop')
 assert.equal(pilot.enabled(),false)
})
test('persisted recipe returns in its window and stays off after persisted pause',()=>{
 const {pilot,state}=setup()
 pilot.configure({action:'arm',recipe})
 const next=setup({state:JSON.parse(JSON.stringify(state))})
 next.pilot.tick()
 assert.equal(next.calls.length,1)
 pilot.pause()
 const last=setup({state:JSON.parse(JSON.stringify(state))})
 last.pilot.tick()
 assert.equal(last.calls.length,0)
})
