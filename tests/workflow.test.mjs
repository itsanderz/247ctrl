import test from 'node:test'
import assert from 'node:assert/strict'
import {autopilot,defaults,validate,discoverer,select,windowAt} from '../src/workflow.mjs'
import {createPlayoutClock} from '../src/playlists.mjs'
import {varietyPlan} from '../src/variety.mjs'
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
 for(const limit of [0,1,2,4,500]){
  for(const [order,expected] of [['playlist',a],['recent',[4,3,2,1]],['shuffle',shuffled()]]){
   const list=select({...recipe,order,limit},a,now)
   assert.deepEqual(list,expected.slice(0,limit||undefined))
   assert.notEqual(list,a)
  }
 }
 assert.deepEqual(shuffled().sort(),a)
 assert.deepEqual(a,[1,2,3,4])
})
test('Weekly variety previews and plays the same passes without changing playlist order or authorizing output',()=>{
 const {pilot,calls,state}=setup()
 const videos=state.videos=Array.from({length:25},(_,i)=>({id:i,name:'Episode '+i,duration:3600,digest:'private-'+i}))
 const original=structuredClone(videos)
 const w={...defaults,continuous:true,order:'variety',limit:24}
 assert.throws(()=>validate({...defaults,order:'variety'}),/Always on/)
 const plain=pilot.configure({action:'preview',recipe:{...w,order:'playlist'}})
 const p=pilot.configure({action:'preview',recipe:w})
 assert.equal(plain.count,24)
 assert.deepEqual(plain.variety,p.variety)
 assert.equal(p.variety.playlist.total,96)
 assert.equal(p.variety.proposed.total,96*7)
 assert.equal(p.count,24*7)
 assert.equal(p.seconds,7*86400)
 assert.ok(!JSON.stringify(p).includes('private-'))
 assert.deepEqual(calls,[])
 assert.throws(()=>pilot.configure({action:'arm',recipe:{...w,target:'broadcast'}}),/Confirm/)
 pilot.configure({action:'arm',recipe:w})
 const [[privateRun,queue]]=calls
 assert.equal(privateRun,true)
 assert.deepEqual(queue.filter((_,i)=>i%24===0),p.variety.proposed.titles)
 assert.deepEqual(queue,select(w,videos,now+1000).map(v=>v.name))
 assert.deepEqual(videos,original)
})

test('seven daily visits agree with the independent publisher clock at all sampled offsets',()=>{
 for(const hours of [3,12,18,23,24,48,[1.5,2,0.5,3,1,4],[2,2,2,2,2,2],[1.002,2.01,3.001,6.001]]){
  const durations=Array.isArray(hours)?hours:Array(hours).fill(1)
  const list=durations.map((h,i)=>({id:i,name:'Show '+i,duration:h*3600,digest:String(i)}))
  if(durations.length===6)list[3].digest=list[0].digest
  const {items,variety:v}=varietyPlan(list)
  if(hours===23)assert.equal(items,list)
  if(hours===18)assert.equal(v.proposed.total/96,6.75)
  for(let i=0;i<items.length;i+=list.length){
   assert.deepEqual(items.slice(i,i+list.length).map(x=>x.id).sort(),list.map(x=>x.id).sort())
   assert.notEqual(items[i].digest,items.at(i-1).digest)
  }
  function sample(queue,summary){
   const clock=createPlayoutClock(queue)
   const counts=Array.from({length:96},(_,slot)=>{
    const visits=Array.from({length:7},(_,day)=>{
     const outputUs=(day*86400+slot*900)*1e6
     if(!outputUs)return queue[0]
     return queue[clock([{status:'running',updated:now,outputUs}],now).position-1]
    })
    if(slot*15===v.minutes)assert.deepEqual(visits.map(x=>x.name),summary.titles)
    return new Set(visits.map(x=>x.digest)).size
   })
   assert.equal(counts.reduce((a,b)=>a+b),summary.total)
   return counts
  }
  const before=sample(list,v.playlist),after=sample(items,v.proposed)
  assert.ok(after.every((count,i)=>count>=before[i]))
 }
})

test('variety keeps the original order on empty, identical, invalid and already diverse queues',()=>{
 for(const list of [[],[{duration:0}],[{id:1,duration:1}],[{id:1,duration:1},{id:2,duration:1}],
  Array.from({length:24},(_,id)=>({id,digest:'same',duration:3600})),
  Array.from({length:10000},(_,id)=>({id,duration:3600}))]){
  assert.equal(varietyPlan(list).items,list)
 }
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
test('Autopilot waits for validation and ignores a cancelled start after rearming',async()=>{
 const pending=[]
 const {pilot,calls}=setup({play:(test,list,current)=>new Promise((resolve,reject)=>pending.push({resolve,reject,current}))})
 const arm={action:'arm',recipe}
 const first=pilot.configure(arm)
 pilot.tick()
 assert.equal(pending.length,1)
 assert.equal(pilot.view().status,'Checking recordings')
 pilot.pause()
 assert.deepEqual(calls,['stop'])
 const next=pilot.configure(arm)
 assert.equal(pending[0].current(),false)
 pending[0].reject(Error('late cancellation'))
 await first
 assert.equal(pending[1].current(),true)
 pending[1].resolve()
 assert.equal((await next).status,'Running · rehearsal')
})

test('A pending playlist cannot start after its window or survive a validation failure',async()=>{
 let reject,current
 const {pilot,at}=setup({play:(test,list,canStart)=>new Promise((ok,fail)=>{reject=fail;current=canStart})})
 const first=pilot.configure({action:'arm',recipe})
 at(now+1800000)
 assert.equal(current(),false)
 reject(Error('expired'))
 assert.equal((await first).status,'Waiting for schedule')
 at(now+86400000)
 assert.equal(current(),true)
 reject(Error('missing'))
 await flush()
 assert.equal(pilot.enabled(),false)
 assert.equal(pilot.view().status,'Paused')
})

test('a clock rollback before the opening time invalidates a pending start even between ticks',async()=>{
 let time=now,current,reject
 const {pilot,calls}=setup({clock:()=>time,play:(test,list,canStart)=>new Promise((ok,fail)=>{current=canStart;reject=fail})})
 const first=pilot.configure({action:'arm',recipe})
 time=windowAt(recipe,now).start-1
 assert.equal(current(),false)
 reject(Error('outside window'))
 assert.equal((await first).status,'Waiting for schedule')
 assert.equal(pilot.enabled(),true)
 assert.deepEqual(calls,['stop'])
})

test('returning to an earlier active UTC window renews timed runs but leaves Always on undisturbed',()=>{
 for(const continuous of [false,true]){
  const {pilot,calls,at}=setup()
  const w=continuous?{...recipe,continuous}:recipe
  pilot.configure({action:'arm',recipe:w})
  const earlier=now-2*86400000
  at(earlier)
  assert.equal(pilot.view().ownedUntil,windowAt(w,earlier).end)
  at(earlier+1800000)
  const play=[true,['A','B']]
  assert.deepEqual(calls,continuous?[play]:[play,'stop',play,'stop'])
 }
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

test('Always on crosses midnight and daily boundaries without a new publisher, then stays stopped',()=>{
 const {pilot,calls,at}=setup()
 const loop={...recipe,continuous:true}
 pilot.configure({action:'arm',recipe:loop})
 for(let i=1;i<=72;i++)at(now+i*3600000)
 assert.deepEqual(calls,[[true,['A','B']]])
 pilot.pause()
 at(now+96*3600000)
 assert.deepEqual(calls,[[true,['A','B']],'stop'])
 assert.throws(()=>validate({...loop,channel:'creator'}))
 assert.throws(()=>validate({...loop,order:'shuffle'}))
 assert.throws(()=>validate({...loop,continuous:'yes'}))
})
test('legacy 1440 minute schedules still renew daily',()=>{
 const {pilot,calls,at}=setup()
 pilot.configure({action:'arm',recipe:{...recipe,minutes:1440}})
 at(now+86400000)
 assert.deepEqual(calls,[[true,['A','B']],'stop',[true,['A','B']]])
})

test('selected UTC weekdays include overnight tails and skip unselected days',()=>{
 const monday=validate({...recipe,days:[1]})
 const t=Date.parse('2026-01-06T00:30Z')
 assert.ok(windowAt(monday,t).active)
 assert.equal(windowAt(monday,t+3600000).next,Date.parse('2026-01-12T23:30Z'))
 const {pilot,calls,at}=setup()
 pilot.configure({action:'arm',recipe:monday})
 assert.equal(calls.length,0)
 at(t);at(t+3600000);at(t+86400000)
 assert.deepEqual(calls,[[true,['A','B']],'stop'])
 for(const days of [[],[1,1],[7],['1'],null])assert.throws(()=>validate({...recipe,days}))
 assert.throws(()=>validate({...monday,continuous:true}))
})

test('Encore waits for two offline samples, yields to live and holds on unknown status',async()=>{
 const queue=[false,false,true,false,false,new Error('outage'),false,false]
 const {pilot,calls,at}=setup({watch:async login=>{
  assert.equal(login,'creator')
  const x=queue.shift()
  if(x instanceof Error)throw x
  return x
 }})
 const w={...defaults,creator:'creator',continuous:true,target:'broadcast'}
 const arm={recipe:w,action:'arm',confirm:true,outputs:['dest']}
 assert.throws(()=>pilot.configure(arm),/rerun/)
 pilot.configure({...arm,disclosed:true})
 await flush()
 assert.equal(calls.length,0)
 for(const [i,n] of [1,2,2,3,4,4,5].entries()){
  at(now+(i+1)*30000);await flush()
  assert.equal(calls.length,n)
 }
 assert.deepEqual(calls.filter(x=>x==='stop'),['stop','stop'])
 assert.equal(queue.length,0)
 pilot.pause()
 assert.equal(calls.at(-1),'stop')
})
test('Encore rejects malformed logins, ambiguous inputs and stale replies',async()=>{
 const w={...defaults,creator:'main',continuous:true}
 const arm={recipe:w,action:'arm'}
 assert.throws(()=>validate({...w,creator:'main?'}))
 assert.throws(()=>validate({...w,channel:'other'}))
 assert.throws(()=>setup().pilot.configure(arm),/credentials/)
 const conflict=setup({watch:async()=>false});conflict.state.live='private'
 assert.throws(()=>conflict.pilot.configure(arm),/Shield/)
 let resolve
 const {pilot,calls}=setup({watch:()=>new Promise(f=>resolve=f)})
 pilot.configure(arm);pilot.pause();resolve(false);await flush()
 assert.equal(pilot.enabled(),false)
 assert.deepEqual(calls,[])
})
test('Twitch status checks never request video archives and reject incomplete data',async()=>{
 const paths=[],rows=[{access_token:'t',expires_in:3600},{data:[{id:'1'}]},{data:[]},{data:[{id:'1'}]},{}]
 const api=discoverer('app','secret',async url=>{paths.push(url);return {ok:true,json:()=>rows.shift()}})
 assert.equal(await api('creator',true),false)
 await assert.rejects(api('creator',true))
 assert.ok(paths.every(p=>!p.includes('videos')))
})

test('Encore rechecks after a scheduler gap and honors scheduled windows',async()=>{
 const {pilot,calls,at}=setup({watch:async()=>false})
 pilot.configure({action:'arm',recipe:{...recipe,creator:'studio'}})
 await flush();at(now+30000);await flush()
 assert.equal(calls.length,1)
 at(now+180000);await flush()
 assert.equal(calls.at(-1),'stop')
 at(now+210000);await flush()
 assert.equal(calls.length,3)
 at(now+1800000);await flush()
 assert.equal(calls.at(-1),'stop')
 assert.equal(pilot.view().status,'Waiting for schedule')
})

test('Encore stops on a clock rollback and requires two fresh offline checks',async()=>{
 let checks=0
 const {pilot,calls,at}=setup({watch:async()=>{checks++;return false}})
 pilot.configure({action:'arm',recipe:{...recipe,continuous:true,creator:'studio'}})
 await flush();at(now+30000);await flush()
 const play=[true,['A','B']]
 assert.deepEqual(calls,[play])
 const earlier=now-2*86400000
 at(earlier);await flush()
 assert.deepEqual(calls,[play,'stop'])
 assert.equal(checks,3)
 at(earlier+30000);await flush()
 assert.deepEqual(calls,[play,'stop',play])
})

test('a late Encore reply after sleep cannot confirm an old offline result between ticks',async()=>{
 let time=now
 const pending=[]
 const {pilot,calls}=setup({clock:()=>time,watch:()=>new Promise(resolve=>pending.push(resolve))})
 pilot.configure({action:'arm',recipe:{...recipe,continuous:true,creator:'studio'}})
 pending.shift()(false);await flush()
 time+=30000;pilot.tick()
 time+=86400000
 pending.shift()(false);await flush()
 assert.deepEqual(calls,[])
 pilot.tick();pending.shift()(false);await flush()
 assert.deepEqual(calls,[])
 time+=30000;pilot.tick();pending.shift()(false);await flush()
 assert.deepEqual(calls,[[true,['A','B']]])
})

test('archive polling recovers within its interval after a clock rollback',async()=>{
 let checks=0
 const {pilot,at}=setup({discover:async()=>{checks++;return null}})
 pilot.configure({action:'arm',recipe:{...recipe,channel:'studio'},authorized:true})
 await flush()
 const earlier=now-2*86400000
 at(earlier);await flush()
 assert.ok(pilot.view().nextCheck<=earlier+900000)
 at(earlier+900000);await flush()
 assert.ok(checks>=2)
})
