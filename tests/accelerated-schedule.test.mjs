import test from 'node:test'
import assert from 'node:assert/strict'
import {autopilot,defaults,windowAt} from '../src/workflow.mjs'
import {createProgram} from '../src/program.mjs'

const minute=60000,day=1440*minute
const videos=['A','B','C'].map(id=>({id,duration:1200}))
const weekdays=[0,1,2,3,4,5,6]
const epoch=Date.UTC(2027,11,20) // Monday, 12 weeks span New Year and Feb 29.

test('84 days of five-second Autopilot ticks preserve every opening and closing',()=>{
 const days=84
 for(const [options,windows] of [
  [{continuous:true},1],
  [{start:'00:00',minutes:1440},days],
  [{start:'23:37',minutes:89,days:[1,3,5]},36],
  [{start:'23:59',minutes:1},days]
 ]){
  const recipe={...defaults,...options}
  let now=epoch,running=false,starts=0,stops=0
  const pilot=autopilot({state:{videos,outputs:[]},save(){},note(){},clock:()=>now,
   inspect:()=>({running,ready:true}),
   play(rehearsal,list,valid){
    assert.ok(!running&&rehearsal&&valid())
    running=true
    starts++
   },
   stop(){assert.ok(running);running=false;stops++}
  })
  pilot.configure({action:'arm',recipe})
  const [h,m]=recipe.start.split(':').map(Number)
  const offset=(60*h+m)*minute
  for(;now<epoch+days*day;now+=5000){
   pilot.tick()
   const elapsed=now-epoch-offset
   const index=Math.floor(elapsed/day)
   const open=elapsed-index*day<recipe.minutes*minute
   const expected=recipe.continuous||open&&(!recipe.days||recipe.days.includes((index+1)%7))
   assert.equal(running,expected)
  }
  pilot.pause()
  assert.equal(starts,windows)
  assert.equal(stops,windows)
 }
})

test('every day of a Gregorian cycle respects UTC weekdays and half-open overnight windows',()=>{
 // Use integer day offsets from a known Monday for the independent calendar.
 const first=Date.UTC(2000,0,3)
 const recipe={start:'23:59',minutes:91,days:[1,3,5]}
 const nextDays=[2,1,2,1,3,2,1]
 for(let i=0;i<146097;i++){
  const start=first+i*day+day-minute
  const allowed=[0,2,4].includes(i%7)
  const next=start+nextDays[i%7]*day
  assert.equal(windowAt(recipe,start-1).next,allowed?start:next)
  for(const at of [start,start+91*minute-1]){
   const slot=windowAt(recipe,at)
   assert.equal(slot.active,allowed)
   assert.equal(slot.next,allowed?start:next)
  }
  const closed=windowAt(recipe,start+91*minute)
  assert.equal(closed.active,false)
  assert.equal(closed.next,next)
 }
})

function station(t){
 let now=epoch-1000,program,fail=false
 const runtime={running:true,editable:true,current:videos[0],review:'r'}
 let disk=JSON.stringify({videos,programs:['00:00','01:00','23:59'].map((time,i)=>({
  id:String(i),ids:[videos[i].id],name:'slot',time,days:weekdays
 }))})
 const requests=[],warnings=[]
 t.mock.method(Date,'now',()=>now)
 function boot(first=false){
  const state=JSON.parse(disk)
  program=createProgram({state,runtime:()=>runtime,
   save(){
    if(fail)throw Error('simulated storage failure')
    disk=JSON.stringify(state)
   },
   note(text,level){if(level==='warning')warnings.push(text)},
   switchAtEnd(list){requests.push([now,list[0].id,JSON.parse(disk).programAutomation.through])}
  })
  if(first)program.command({action:'automation',review:'r',blocks:true,persist:true,seconds:60,cooldown:0})
  program.tick(now)
 }
 boot(true)
 return {runtime,requests,warnings,
  tick(at){now=at;program.tick(now)},
  restart(at){now=at;boot()},
  storageFailure(value){fail=value}
 }
}

test('scheduled blocks survive daily restarts and clock rollback for a full Gregorian cycle',t=>{
 const s=station(t)
 for(let i=0;i<146097;i++){
  const start=epoch+i*day
  // Tick every second for the first 84 days. Then jump between the same
  // boundaries to reach 2100, 2200, 2300 and the leap century 2400.
  if(i<84){
   for(let at=start;at<start+day;at+=1000){
    s.tick(at)
    if(at===start+60*minute){
     s.tick(at-10*minute)
     s.tick(at)
    }
    if(at===start+120*minute)s.restart(at)
   }
  }else{
   s.tick(start)
   s.tick(start+60*minute)
   s.restart(start+50*minute)
   s.tick(start+60*minute)
   s.tick(start+day-minute)
  }
  // Verify identity, timestamp and the durable cursor at dispatch, even
  // when a restart took place while the clock was behind.
  const b=start+60*minute,c=start+day-minute
  assert.deepEqual(s.requests,[[start,'A',start],[b,'B',b],[c,'C',c]])
  s.requests.length=0
 }
 assert.equal(s.warnings.length,0)
})

test('missed starts are counted exactly after sleep, blocked playback and storage failures',t=>{
 const s=station(t)
 let at=epoch
 for(const days of [1,7,8,28,365,366,146097]){
  s.restart(at-1000)
  s.tick(at+days*day)
  let missed=0
  for(const text of s.warnings){
   if(text.includes('At least a minute late'))missed++
   else missed+=Number(text.match(/^Skipped (\d+) scheduled starts/)[1])
  }
  assert.equal(missed,days*3)
  s.warnings.length=0
  at+=days*day
  assert.deepEqual(s.requests.splice(0),[[at,'A',at]])
  s.storageFailure(true)
  s.tick(at+60*minute)
  s.storageFailure(false)
  s.tick(at+60*minute+1)
  s.runtime.locked=true
  s.tick(at+day-minute)
  s.runtime.locked=false
  s.restart(at+60*minute)
  s.tick(at+day-minute)
  assert.deepEqual(s.requests,[])
  assert.equal(s.warnings.length,2)
  assert.match(s.warnings[0],/could not be saved/)
  assert.match(s.warnings[1],/pending change/)
  s.warnings.length=0
  at+=day
 }
})

test('mixed restart, clock and storage faults cannot duplicate a late switch',t=>{
 const s=station(t)
 // Vary wake-up jitter across the one-minute cutoff, independently of the
 // fault. The 01:00 slot always follows a healthy midnight start.
 const jitter=[0,1,999,30000,59998,59999,60000,60001,119999]
 const faults=['healthy','locked','changed','no-progress','disk','offline','restart']
 const counts={started:0,skipped:0}
 for(let i=0;i<jitter.length*faults.length*100;i++){
  const midnight=epoch+i*day
  const at=midnight+60*minute
  const late=jitter[i%jitter.length],fault=faults[i%faults.length]
  s.tick(midnight)
  assert.deepEqual(s.requests.splice(0),[[midnight,'A',midnight]])
  s.runtime.locked=fault==='locked'
  s.runtime.changed=fault==='changed'
  s.runtime.current=fault==='no-progress'?null:videos[0]
  s.runtime.running=fault!=='offline'
  s.storageFailure(fault==='disk')
  const wake=at+late
  if(fault==='restart')s.restart(wake)
  else s.tick(wake)
  Object.assign(s.runtime,{locked:false,changed:false,current:videos[0],running:true})
  s.storageFailure(false)
  s.tick(wake+1)
  s.tick(at-1)
  s.tick(wake+2)
  const expected=fault==='healthy'&&late<minute
  assert.deepEqual(s.requests.splice(0),expected?[[wake,'B',wake]]:[],fault+' at +'+late+'ms')
  counts[expected?'started':'skipped']++
  const closing=midnight+day-minute
  s.tick(closing)
  s.restart(closing-1)
  s.tick(closing)
  assert.deepEqual(s.requests.splice(0),[[closing,'C',closing]])
  s.warnings.length=0
 }
 assert.deepEqual(counts,{started:600,skipped:5700})
})
