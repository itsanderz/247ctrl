import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createProgram} from '../src/program.mjs'
import {createAudience} from '../src/audience.mjs'
import {cappedFit,fitSchedule,previewWeek} from '../src/scheduling.mjs'

const at=time=>Date.parse('2026-12-28T'+time+'Z') // Monday
const day=86400000
const videos=(ids,duration=60)=>Array.from(ids,id=>({id,name:id,duration,profile:'same'}))
const ids=list=>list.map(v=>v.id)

function session(t,start=at('18:59:59')){
 t.mock.method(Date,'now',()=>start)
 const state={videos:videos('ABC'),shelf:videos('DEFG')}
 const r={running:true,editable:true,current:state.videos[0],review:'a',position:1,occurrence:1,remaining:120000}
 const notes=[],requests=[],unavailable=new Set()
 const audience=createAudience({getState:()=>({videos:state.videos,playout:state.videos,clipPosition:r.position})})
 const p=createProgram({state,audience,save(){},reset(){},runtime:()=>r,
  note:message=>notes.push(message),isAvailable:v=>!unavailable.has(v.id),
  switchAtEnd:list=>{requests.push(list);r.locked=true}})
 const command=d=>p.command({review:r.review,...d})
 const schedule=(time,ids,extra)=>command({action:'save',name:'Show',time,days:[1],ids,...extra})
 const enable=extra=>command({action:'automation',blocks:true,seconds:60,cooldown:0,...extra})
 return {p,r,state,notes,requests,unavailable,audience,command,schedule,enable}
}

test('manual switches reject failed media checks and scheduled failures report a skipped block',async t=>{
 const start=at('18:59:59')
 t.mock.method(Date,'now',()=>start)
 const state={videos:videos('ABC'),programs:[{id:'p',ids:['B'],time:'19:00',days:[1]}]}
 const notes=[],r={running:true,editable:true,current:state.videos[0],review:'a',position:1}
 const p=createProgram({state,audience:{},save(){},reset(){},runtime:()=>r,note:message=>notes.push(message),
  switchAtEnd:async()=>{throw Error('recording changed')}})
 await assert.rejects(p.command({action:'load',id:'p',review:'a'}),/recording changed/)
 p.command({action:'automation',blocks:true,seconds:60,cooldown:0,review:'a'})
 p.tick(at('19:00:00'))
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(notes.length,1)
 assert.match(notes[0],/skipped/)
 assert.deepEqual(ids(state.videos),['A','B','C'])
})

test('rejected automation edits preserve the session and its active vote until explicitly disabled',t=>{
 const {p,r,enable,audience,command}=session(t)
 enable({vote:true})
 p.tick()
 const before=p.view()
 assert.ok(audience.active)
 assert.throws(()=>enable({seconds:9}),/10–3600/)
 assert.throws(()=>enable({blocks:'yes'}),/options/)
 r.locked=true
 assert.throws(()=>enable(),/editable/)
 assert.deepEqual(p.view().policy,before.policy)
 assert.equal(p.view().closes,before.closes)
 assert.ok(audience.active)
 command({action:'automation',blocks:false,vote:false})
 assert.equal(p.view().policy,null)
 assert.equal(audience.active,false)
})

test('a pending change blocks just one occurrence, with no retry or lost future start',t=>{
 const {p,r,enable,schedule,requests,notes}=session(t)
 schedule('19:00',['B'])
 schedule('19:30',['C'])
 schedule('20:00',['A'])
 enable()
 p.tick(at('19:00'))
 p.tick(at('19:30'))
 assert.match(notes[1],/19:30 UTC skipped.*pending change/)
 assert.ok(p.view().policy.blocks)
 r.locked=false
 p.tick(at('19:30:05'))
 p.tick(at('20:00'))
 assert.deepEqual(requests.map(ids),[['B'],['A']])
 r.running=false
 p.tick(at('20:01'))
 assert.equal(p.view().policy,null)
})

for(const late of [59000,59999,60000,61000])test('UTC block at '+late+' ms lateness is handled once',t=>{
 const {p,enable,schedule,requests,notes}=session(t)
 schedule('19:00',['B'])
 enable()
 p.tick(at('19:00')+late)
 p.tick(at('18:59'))
 p.tick(at('19:00')+late+10)
 assert.equal(requests.length,late<60000?1:0)
 assert.equal(notes.length,1)
 assert.match(notes[0],late<60000?/requested.*boundary/:/skipped.*late/)
})

test('a pause over midnight accounts for multiple late starts and only requests the still timely block',t=>{
 const {p,enable,schedule,requests,notes}=session(t,at('23:57:59'))
 schedule('23:59',['A'])
 schedule('23:58',['B'])
 schedule('00:00',['C'],{days:[2]})
 enable()
 p.tick(at('00:00:10')+day)
 assert.deepEqual(requests.map(ids),[['C']])
 assert.match(notes[0],/28 23:58 UTC skipped/)
 assert.match(notes[1],/28 23:59 UTC skipped/)
 assert.match(notes[2],/29 00:00 UTC requested/)
})

test('whole weeks of downtime are counted with bounded work, without replaying a backlog',t=>{
 const {p,enable,schedule,requests,notes}=session(t)
 schedule('19:00',['B'])
 schedule('19:30',['C'])
 enable()
 p.tick(at('19:00')+101*7*day)
 assert.deepEqual(requests.map(ids),[['B']])
 assert.match(notes[0],/Skipped 200 scheduled starts/)
 assert.match(notes[1],/19:00 UTC skipped/)
 assert.match(notes[2],/19:30 UTC skipped/)
 assert.equal(notes.length,4)
})

test('many missed starts are summarized to bound activity-log writes without dropping the newest request',t=>{
 const {p,enable,schedule,requests,notes}=session(t)
 for(let i=0;i<=30;i++)schedule('19:'+String(i).padStart(2,'0'),['C'])
 enable()
 p.tick(at('19:30'))
 assert.match(notes[0],/Skipped 11 scheduled starts/)
 assert.match(notes[1],/19:11 UTC skipped/)
 assert.equal(notes.length,21)
 assert.deepEqual(requests.map(ids),[['C']])
})

test('an invalidated ballot does not hide a due block, draft edits and unavailable media skip only their own starts',t=>{
 const {p,r,state,schedule,enable,requests,notes,audience}=session(t)
 for(const [i,id] of ['A','B','C','D'].entries())schedule('19:0'+i,[id])
 enable({vote:true})
 p.tick()
 assert.ok(audience.active)
 r.changed=true
 p.tick(at('19:00'))
 assert.equal(audience.active,false)
 r.changed=false
 state.videos[1].quarantined=true
 p.tick(at('19:01'))
 state.videos[2].encoder='different'
 r.current.encoder='active'
 p.tick(at('19:02'))
 p.tick(at('19:03'))
 assert.match(notes[0],/draft/)
 assert.match(notes[1],/unavailable/)
 assert.match(notes[2],/encoder/)
 assert.deepEqual(requests.map(ids),[['D']])
})

test('a rotating block needs explicit distinct compatible approved recordings and the exact reviewed fit',t=>{
 const {schedule,unavailable,state}=session(t)
 const fit={pool:['A','B','D'],seconds:120,required:'B'}
 const save=(fields={},list=['B','A'])=>schedule('19:00',list,{fit,...fields})
 assert.throws(()=>save({time:''}),/UTC/)
 assert.throws(()=>save({days:[1,1]}),/weekdays/)
 assert.throws(()=>save({fit:{...fit,pool:['A','A','B']}}),/distinct/)
 assert.throws(()=>save({fit:{...fit,pool:Array(201).fill('A')}}),/200/)
 assert.throws(()=>save({fit:{...fit,pool:['B','A','pending']}}),/unavailable/)
 assert.throws(()=>save({fit:{...fit,required:'C'}}),/required/)
 assert.throws(()=>save({fit:{...fit,seconds:20}}),/longer/)
 assert.throws(()=>save({},['A','B']),/Preview/)
 assert.throws(()=>save({},['B','C']),/Preview/)
 unavailable.add('D')
 assert.throws(()=>save(),/pool/)
 unavailable.clear()
 state.shelf[0].profile='wrong'
 assert.throws(()=>save(),/format/)
 state.shelf[0].profile='same'
 assert.deepEqual(state.programs,[])
 save()
 fit.pool.push('C')
 assert.deepEqual(state.programs[0].fit.pool,['A','B','D'])
})

test('rotation pins the new request at the boundary, manual load keeps the original and ordinary schedules remain plain',t=>{
 const {p,r,schedule,enable,command,requests,state,notes}=session(t)
 const fit={pool:['A','B','C','D'],seconds:120,required:'C'}
 schedule('19:00',['C','A'],{fit})
 schedule('19:30',['A'])
 assert.equal('fit' in state.programs[1],false)
 state.videos[0].lastAiredAt=100
 state.videos[1].lastAiredAt=50
 enable()
 p.tick(at('19:00'))
 assert.match(notes[0],/Fill changed.*0 seconds unfilled/)
 assert.deepEqual(ids(requests[0]),['C','D'])
 assert.deepEqual(ids(state.videos),['A','B','C'])
 state.shelf[0].lastAiredAt=150
 p.commit(requests[0])
 assert.deepEqual(ids(state.videos),['C','D'])
 r.locked=false
 command({action:'automation',blocks:false})
 command({action:'load',id:state.programs[0].id})
 assert.deepEqual(ids(requests[1]),['C','A'])
})

test('refit skips vanished, inaccessible, quarantined and incompatible items, never adding other catalog entries',t=>{
 const {p,schedule,enable,state,requests,unavailable,notes}=session(t)
 const fit={pool:['B','C','D','E','F'],seconds:120}
 schedule('19:00',['B','C'],{fit})
 state.videos[1].quarantined=true
 state.videos[2].profile='other'
 state.shelf.shift()
 unavailable.add('E')
 enable()
 p.tick(at('19:00'))
 assert.deepEqual(requests.map(ids),[['F']])
 assert.match(notes[0],/60 seconds unfilled/)
})

test('a missing required episode or empty pool skips explicitly and leaves later blocks enabled',t=>{
 const {p,schedule,enable,requests,unavailable,notes}=session(t)
 schedule('19:00',['D'],{fit:{pool:['D','A'],required:'D',seconds:60}})
 schedule('19:01',['D'],{fit:{pool:['D'],seconds:60}})
 schedule('19:02',['B'])
 unavailable.add('D')
 enable()
 for(const time of ['19:00','19:01','19:02'])p.tick(at(time))
 assert.match(notes[0],/skipped.*required recording/)
 assert.match(notes[1],/skipped.*No available recording/)
 assert.deepEqual(requests.map(ids),[['B']])
})

test('fit kernel fits one fixed memory page, needs no imports and rejects out-of-range shifts',()=>{
 const module=new WebAssembly.Module(readFileSync(new URL('../bin/fit.wasm',import.meta.url)))
 assert.deepEqual(WebAssembly.Module.imports(module),[])
 const fit=new WebAssembly.Instance(module).exports
 assert.equal(fit.capacity(),86400)
 assert.equal(fit.memory.buffer.byteLength,65536)
 assert.throws(()=>fit.memory.grow(1),RangeError)
 fit.reset(32)
 for(const ticks of [0,33,-1])assert.equal(fit.offer(ticks),0)
 fit.offer(31)
 fit.offer(1)
 assert.equal(fit.commit(),31)
 fit.offer(1)
 assert.equal(fit.commit(),32)
 fit.reset(86401)
 assert.equal(fit.offer(1),0)
 assert.equal(fit.commit(),0)
})

// Independent exhaustive oracle for these small integral-duration fixtures.
function parity(records,seconds,required=''){
 const candidates=records.filter(v=>!v.quarantined)
 let best=0
 for(let mask=0;mask<(1<<candidates.length);mask++){
  const subset=candidates.filter((_,i)=>mask&(1<<i))
  if(required&&!subset.some(v=>v.id===required))continue
  if(new Set(subset.map(v=>v.archiveId||v.id)).size!==subset.length)continue
  const duration=subset.reduce((sum,v)=>sum+v.duration,0)
  if(duration<=seconds)best=Math.max(best,duration)
 }
 const result=fitSchedule(records,{seconds,required})
 const chosen=result.ids.map(id=>candidates.find(v=>v.id===id))
 assert.equal(result.duration,best)
 assert.equal(result.remaining,seconds-best)
 assert.equal(chosen.reduce((sum,v)=>sum+v.duration,0),best)
 assert.equal(new Set(chosen.map(v=>v.archiveId||v.id)).size,chosen.length)
 if(required)assert.equal(result.ids[0],required)
 assert.deepEqual(result.ids.slice(required?1:0),ids(records.filter(v=>result.ids.includes(v.id)&&v.id!==required)))
 return result
}

test('all 162 overrun scenarios match exhaustive search including a missing town story and alternate river cuts',()=>{
 const records=videos('ABCDEFG').map((v,i)=>({...v,duration:[420,330,270,195,120,90,45][i]}))
 records[0].archiveId=records[5].archiveId='river'
 records.push({...records[0],id:'unavailable',duration:600,archiveId:'expired',quarantined:true})
 for(const missing of [false,true]){
  const shelf=records.filter(v=>!missing||v.id!=='B')
  let exact=0
  for(let seconds=0;seconds<=1200;seconds+=15){
   const plan=parity(shelf,seconds)
   if(!plan.remaining)exact++
   if(seconds===600)assert.deepEqual(plan.ids,missing?['C','D','F','G']:['B','C'])
  }
  assert.equal(exact,missing?42:60)
 }
})

test('word boundaries, repeated durations and mandatory recordings match exhaustive search',()=>{
 let seed=1729
 const random=()=>seed=seed*16807%2147483647
 for(let n=0;n<50;n++){
  const records=videos('ABCDEFGH').map(v=>({...v,duration:1+random()%127,archiveId:'group'+random()%6}))
  const seconds=128+random()%330
  parity(records,seconds)
  parity(records,seconds,'F')
 }
 const large=[31,32,33,43199,43201,86399,86400].map(duration=>({id:String(duration),duration}))
 for(const seconds of [31,32,33,64,86399,86400])parity(large,seconds)
})

test('source IDs and identical digests group transitively, while upload labels and unrelated cuts remain independent',()=>{
 const list=videos('ABCDEF').map(v=>({...v,source:'Upload'}))
 list[0].archiveId=list[1].archiveId='source'
 list[1].digest=list[2].digest='same'
 list[2].twitchId=list[3].twitchId='vod'
 list[1].quarantined=true
 list[3].lastAiredAt=100
 const fit=opts=>fitSchedule(list,{seconds:600,...opts}).ids
 assert.deepEqual(fit(),['A','E','F'])
 assert.deepEqual(fit({required:'C'}),['C','E','F'])
 assert.deepEqual(fit({seconds:120,rotate:true}),['E','F'])
 assert.deepEqual(fit({seconds:120,required:'F'}),['F','A'])
 assert.throws(()=>fit({required:'B'}),/required/)
 list[5].profile='old'
 assert.deepEqual(fit(),['A','E'])
})

test('conservative fractional planning never overruns and reserves the required episode before rounding',()=>{
 const list=videos('ABC').map((v,i)=>({...v,duration:[0.1,0.2,0.003001][i]}))
 assert.deepEqual(fitSchedule(list,{seconds:0.3}),{ids:['A','B'],duration:0.3,remaining:0})
 assert.deepEqual(fitSchedule(list,{seconds:0.103001,required:'C'}),{ids:['C','A'],duration:0.103001,remaining:0})
 assert.deepEqual(fitSchedule(list,{seconds:0.00300099}),{ids:[],duration:0,remaining:0.003})
 assert.throws(()=>fitSchedule(list,{seconds:0.003,required:'C'}),/longer/)
 const almost=[{id:'long',duration:86398.001},{id:'short',duration:1.999}]
 assert.deepEqual(fitSchedule(almost,{seconds:86400}),{ids:['long','short'],duration:86400,remaining:0})
 assert.deepEqual(fitSchedule(almost,{seconds:86400,required:'long'}),{ids:['long','short'],duration:86400,remaining:0})
 const partial=[{id:'A',duration:300.001},{id:'B',duration:299.999},{id:'C',duration:0.000001}]
 assert.deepEqual(fitSchedule(partial,{seconds:600,required:'A'}),{ids:['A','B'],duration:600,remaining:0})
 partial[1].duration=299.999001
 assert.deepEqual(fitSchedule(partial,{seconds:600,required:'A'}),{ids:['A','C'],duration:300.001001,remaining:299.998999})
})

test('fractional refinement can replace an entire rounded plan to recover an exact fit',()=>{
 const fit=(durations,seconds)=>fitSchedule(durations.map((duration,i)=>({id:String(i),duration})),{seconds})
 // Previously rounded both large clips up and picked 3,900.000001 seconds.
 assert.deepEqual(fit([3600.000001,3599.999999,100,200],7200),{ids:['0','1'],duration:7200,remaining:0})
 assert.deepEqual(fit([599.998,300.001,299.999],600),{ids:['1','2'],duration:600,remaining:0})
 assert.deepEqual(fit([86399.999999,43199.123456,43200.876544],86400),{ids:['1','2'],duration:86400,remaining:0})
 assert.deepEqual(fit([599.998,300.001,299.999001],600),{ids:['0'],duration:599.998,remaining:0.002})
 assert.deepEqual(fit([599.998,100.000001,200.000002,299.999997],600),{ids:['1','2','3'],duration:600,remaining:0})
})

test('a decimal just either side of a whole microsecond cannot round into an overrun',()=>{
 const longer=10.000286000000001,shorter=10.000164999999999
 assert.equal(longer*1e6,10000286)
 assert.equal(shorter*1e6,10000165)
 const fit=(first,seconds)=>fitSchedule([{id:'a',duration:first},{id:'b',duration:1}],{seconds})
 assert.deepEqual(fit(longer,11.000286).ids,['a'])
 assert.deepEqual(fit(9.000165,shorter).ids,['a'])
 assert.equal(fit(9.000165,10.000165).remaining,0)
})

test('fractional pools with pinned shows and alternate cuts match exhaustive integer-microsecond search',()=>{
 let seed=431
 const random=()=>seed=seed*16807%2147483647
 for(let trial=0;trial<120;trial++){
  const n=trial===119?19:10
  const lengths=Array.from({length:n},()=>1+random()%900000000)
  const records=lengths.map((us,i)=>({id:String(i),duration:us/1e6,profile:'a',
   archiveId:'g'+(trial%2?i:random()%7),lastAiredAt:random()%50}))
  const required=trial%3===0?'0':''
  const target=1000000000+random()
  let best=0
  const used=new Set()
  function visit(i,sum){
   if(sum>target)return
   if(i===n){best=Math.max(best,sum);return}
   if(!required||i>0)visit(i+1,sum)
   const group=records[i].archiveId
   if(used.has(group))return
   used.add(group)
   visit(i+1,sum+lengths[i])
   used.delete(group)
  }
  visit(0,0)
  const opts={seconds:target/1e6,required,rotate:!!(trial%4)}
  const plan=fitSchedule(records,opts)
  assert.equal(plan.duration,best/1e6,'trial '+trial)
  assert.equal(plan.remaining,(target-best)/1e6)
  assert.equal(plan.ids.reduce((sum,i)=>sum+lengths[i],0),best)
  assert.equal(new Set(plan.ids.map(i=>records[i].archiveId)).size,plan.ids.length)
  if(required)assert.equal(plan.ids[0],required)
  assert.deepEqual(fitSchedule(records,opts),plan)
 }
})

test('a full rotating pool still checks the last exact pair and rejects related cuts',()=>{
 const list=Array.from({length:198},(_,i)=>({id:String(i),duration:401.000001+i/1e6}))
 list.push({id:'left',duration:300.123456},{id:'right',duration:299.876544})
 const fit=()=>fitSchedule(list,{seconds:600,rotate:true})
 assert.deepEqual(fit(),{ids:['left','right'],duration:600,remaining:0})
 list[198].archiveId=list[199].archiveId='same'
 const partial=fit()
 assert.deepEqual(partial.ids,['197'])
 assert.equal(partial.duration,401.000198)
 assert.deepEqual(fit(),partial)
})

test('a long fractional pool uses its common duration unit even for a non-aligned budget',()=>{
 const list=Array.from({length:200},(_,i)=>({id:String(i),duration:186.125}))
 const fit=fitSchedule(list,{seconds:186.125*139+0.001})
 assert.equal(fit.remaining,0.001)
 assert.deepEqual(fit.ids,ids(list.slice(0,139)))
})

test('invalid budgets, duplicates and oversized inputs are rejected before solving',()=>{
 const list=videos('ABC')
 for(const seconds of [-1,86401,NaN,Infinity,'300'])assert.throws(()=>fitSchedule(list,{seconds}),/seconds/)
 assert.throws(()=>fitSchedule([...list,list[0]],{seconds:60}),/distinct/)
 assert.throws(()=>fitSchedule(Array(10001),{seconds:60}),/10,000/)
 assert.deepEqual(fitSchedule([],{seconds:60}),{ids:[],duration:0,remaining:60})
})

const block=(id,time,days=[1])=>({id,name:id,ids:[id],time,days})
test('rolling UTC preview includes earlier spillover, non-adjacent conflicts, exact boundaries and missing media',()=>{
 const list=videos('ABCD')
 list[0].duration=180
 const programs=[block('C','19:02'),block('B','19:01'),block('A','19:00'),block('D','19:03'),block('E','20:00'),block('manual','')]
 const now=at('19:01')
 const result=previewWeek(programs,list,now)
 assert.deepEqual(result.map(x=>[x.id,x.at,x.conflict,x.missing]),[
  ['B',now,true,false],['C',at('19:02'),true,false],['D',at('19:03'),false,false],
  ['E',at('20:00'),false,true],['A',at('19:00')+7*day,true,false]
 ])
 assert.equal(result[0].end,at('19:02'))
 assert.equal(result[3].end,result[3].at)
 assert.deepEqual(previewWeek(programs,list,now),result)
 assert.deepEqual(previewWeek([],list,now),[])
})

test('weekly preview respects a UTC day change, rotating pool availability and required episodes',()=>{
 const list=videos('ABC')
 list[0].duration=61
 const programs=[block('A','23:59'),{...block('B','00:00',[2,3]),fit:{pool:['B','C'],seconds:60}}]
 const preview=()=>previewWeek(programs,list,at('23:59'),v=>v.id!=='B')
 assert.deepEqual(preview().map(x=>[x.at,x.conflict,x.missing]),[
  [at('23:59'),true,false],[at('00:00')+day,true,false],[at('00:00')+2*day,false,false]
 ])
 programs[1].fit.required='B'
 assert.equal(preview()[1].missing,true)
})

test('rotations shorten on busy weekdays only, including the final start before a week wraps',()=>{
 const list=videos('ABCD')
 const fit={pool:['A','B','C'],seconds:180}
 const programs=[{...block('A','23:59',[1,2]),fit},block('D','00:00',[2])]
 const spans=now=>previewWeek(programs,list,now).map(r=>[r.id,(r.end-r.at)/1000,r.conflict,r.missing])
 assert.deepEqual(spans(at('23:58')),[['A',60,false,false],['D',60,false,false],['A',180,false,false]])
 assert.deepEqual(spans(at('23:59:30')),[['D',60,false,false],['A',180,false,false],['A',60,false,false]])
 assert.equal(fit.seconds,180)
 fit.required='A'
 list[0].duration=120
 assert.deepEqual(spans(at('23:58')),[['A',0,false,true],['D',60,false,false],['A',180,false,false]])
 assert.equal(cappedFit(fit,at('23:59')),fit)
 assert.throws(()=>cappedFit({...fit,seconds:'180'},at('23:59'),at('00:00')+day),/duration/)
})

test('same-time conflicts survive a missing clip, sub-millisecond overruns are visible and repeated file checks are cached',()=>{
 const list=videos('AB')
 list[0].duration=60.000001
 const programs=[block('missing','19:00'),block('A','19:00'),block('B','19:01'),block('B','19:02')]
 let reads=0
 const rows=previewWeek(programs,list,at('18:30'),()=>{reads++;return true})
 assert.deepEqual(rows.map(x=>x.conflict),[true,true,true,false])
 assert.equal(reads,2)
})
