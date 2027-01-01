import test from 'node:test'
import assert from 'node:assert/strict'
import {createProgram} from '../src/program.mjs'
import {createAudience} from '../src/audience.mjs'

const monday=time=>Date.parse('2026-12-28T'+time+'Z')
const minute=60000
const schedule=(time,id,days=[1])=>({id,name:'Block '+id,time,days,ids:[id]})
const settings={action:'automation',persist:true,blocks:true,seconds:60,cooldown:0}

// A restart takes the JSON passed to save and builds a completely new
// controller, audience, runtime, review token and clock cursor from it.
function station(t){
 t.mock.method(Date,'now',()=>monday('18:59:50'))
 let disk=JSON.stringify({
  videos:[...'ABCD'].map(id=>({id,name:id,profile:'same',duration:60})),
  programs:[schedule('19:00','B'),schedule('19:30','C'),schedule('20:00','D')]
 })
 const requests=[],notes=[]
 let processNumber=0
 function boot(){
  const process=++processNumber,state=JSON.parse(disk)
  const r={running:false,editable:false,testing:false,current:null,position:1,remaining:60000,occurrence:1}
  const audience=createAudience({getState:()=>({videos:state.videos,playout:state.videos,clipPosition:1})})
  const save=()=>{
   if(r.fail)throw Error('Disk full')
   disk=JSON.stringify(state)
  }
  const play=(testing=false)=>Object.assign(r,{running:true,editable:true,current:state.videos[0],testing})
  const p=createProgram({state,audience,save,reset(){},
   runtime:()=>({...r,review:JSON.stringify([process,state.programs,state.programAutomation?.blocks])}),
   note:message=>notes.push(message),switchAtEnd:list=>requests.push(list.map(v=>v.id))})
  const command=d=>p.command({review:p.view().review,...d})
  const enable=d=>command({...settings,...d})
  const disable=()=>command({action:'automation'})
  return {r,state,p,play,enable,disable,command,audience,save}
 }
 return {boot,requests,notes,saved:()=>JSON.parse(disk)}
}

for(const testing of [false,true])test('idle opt-in resumes only future starts on separately started '+(testing?'test':'broadcast')+' playback',t=>{
 const {boot,requests,saved}=station(t)
 const first=boot()
 first.enable()
 assert.equal(first.p.view().policy,null)
 assert.equal(first.p.view().persist,true)
 assert.deepEqual(first.p.view(true).next,{name:'Block B',at:monday('19:00')})
 assert.match(first.p.view().waiting,/Waiting for playback/)
 assert.equal(saved().broadcast,undefined)
 const {p,play,r}=boot()
 p.tick(monday('19:00'))
 assert.equal(r.running,false)
 play(testing)
 r.editable=false
 p.tick(monday('19:10'))
 assert.match(p.view().waiting,/editable/)
 r.editable=true
 r.locked=true
 p.tick(monday('19:15'))
 assert.match(p.view().waiting,/pending/)
 r.locked=false
 r.changed=true
 p.tick(monday('19:20'))
 assert.match(p.view().waiting,/draft/)
 assert.equal(p.view().policy,null)
 r.changed=false
 p.tick(monday('19:30:05'))
 assert.equal(p.view().testing,testing)
 assert.equal(p.view().policy.blocks,true)
 assert.equal(p.view().waiting,'')
 assert.deepEqual(requests,[])
 const review=p.view().review
 p.tick(monday('20:00'))
 assert.deepEqual(requests,[['D']])
 assert.equal(p.view().review,review)
})

test('session-only rules never resume and a saved rule drops ballots, voting and cooldown on restart',t=>{
 const {boot,saved}=station(t)
 const first=boot()
 first.play(true)
 first.enable({persist:undefined,vote:true})
 assert.equal(saved().programAutomation,undefined)
 const second=boot()
 second.play(true)
 second.p.tick()
 assert.equal(second.p.view().policy,null)
 second.enable({vote:true,games:false,cooldown:48,seconds:30})
 second.p.tick()
 assert.equal(second.audience.active,true)
 assert.deepEqual(Object.keys(saved().programAutomation).sort(),['blocks','through','version'])
 const fresh=boot()
 fresh.play()
 fresh.p.tick()
 assert.equal(fresh.audience.active,false)
 assert.equal(fresh.p.view().policy.vote,false)
 assert.equal(fresh.p.view().policy.cooldown,0)
 assert.equal(fresh.p.view().closes,undefined)
})

test('Stop forgets the current session while an explicit disable from idle removes the preference',t=>{
 const {boot,requests,saved}=station(t)
 const {p,play,r,enable,disable,audience}=boot()
 play(true)
 enable({vote:true})
 p.tick()
 assert.equal(audience.active,true)
 p.clear()
 r.running=false
 p.tick(monday('19:00'))
 assert.equal(audience.active,false)
 assert.equal(p.view().policy,null)
 assert.equal(p.view().persist,true)
 play()
 p.tick(monday('19:10'))
 p.tick(monday('19:30'))
 assert.deepEqual(requests,[['C']])
 r.running=false
 p.tick(monday('19:31'))
 disable()
 assert.equal(p.view().persist,false)
 assert.equal(saved().programAutomation,undefined)
 const next=boot()
 next.play()
 next.p.tick()
 next.p.tick(monday('20:00'))
 assert.deepEqual(requests,[['C']])
})

test('an occurrence saved before dispatch cannot replay after a restart and clock rollback',t=>{
 const {boot,requests,saved}=station(t)
 const first=boot()
 first.play()
 first.enable()
 first.p.tick(monday('19:00'))
 first.r.locked=true
 first.p.tick(monday('19:30'))
 assert.equal(saved().programAutomation.through,monday('19:30'))
 assert.deepEqual(first.p.view().next,{name:'Block D',at:monday('20:00')})
 const second=boot()
 second.play()
 second.p.tick(monday('18:55'))
 assert.match(second.p.view().waiting,/clock/)
 assert.deepEqual(second.p.view(true).next,{name:'Block D',at:monday('20:00')})
 second.p.tick(monday('19:00'))
 second.p.tick(monday('19:30'))
 second.p.tick(monday('20:00'))
 assert.deepEqual(requests,[['B'],['D']])
})

test('a saved rule stays armed through a clip with no confirmed output progress',t=>{
 const {boot,requests,notes}=station(t)
 const {p,r,play,enable}=boot()
 play(true)
 enable()
 r.current=null
 p.tick(monday('19:00'))
 assert.match(p.view().waiting,/progress/)
 assert.match(notes.at(-1),/progress/)
 assert.deepEqual(requests,[])
 play(true)
 p.tick(monday('19:30'))
 assert.deepEqual(requests,[['C']])
})

test('pending consent locks schedule edits, stale reviews and implicit session replacements',t=>{
 const {boot}=station(t)
 const {p,play,enable,disable,command}=boot()
 const review=p.view().review
 enable()
 assert.throws(()=>command({review,action:'automation'}),/changed/)
 for(const action of ['save','load','remove'])assert.throws(()=>command({action,id:'B'}),/Turn off/)
 play()
 assert.throws(()=>enable({persist:false}),/Turn off/)
 disable()
 command({action:'remove',id:'B'})
 assert.equal(p.view().programs.length,2)
})

test('invalid options, malformed schedules and missing block consent cannot arm a future run',t=>{
 const {boot,saved,requests}=station(t)
 const {state,p,enable,play,save}=boot()
 assert.throws(()=>enable({persist:'yes'}),/options/)
 assert.throws(()=>enable({blocks:false}),/recurring/)
 assert.throws(()=>enable({vote:true}),/editable/)
 assert.throws(()=>enable({seconds:0}),/10–3600/)
 state.programs=[]
 assert.throws(()=>enable(),/recurring/)
 state.programs=[schedule('25:00','A')]
 assert.throws(()=>enable(),/recurring/)
 assert.equal(saved().programAutomation,undefined)
 state.programs=[schedule('19:00','A')]
 state.programAutomation={version:2,blocks:true,through:0}
 save()
 play()
 p.tick()
 p.tick(monday('19:00'))
 assert.equal(p.view().policy,null)
 assert.match(p.view().waiting,/Check/)
 assert.deepEqual(requests,[])
})

test('failed saves preserve the existing vote, failed progress writes skip just one occurrence',t=>{
 const {boot,requests,notes,saved}=station(t)
 const {p,r,enable,disable,play,audience}=boot()
 play()
 enable({persist:false,vote:true})
 p.tick()
 r.fail=true
 assert.throws(()=>enable(),/Disk full/)
 assert.equal(p.view().persist,false)
 assert.equal(audience.active,true)
 r.fail=false
 enable({vote:true})
 p.tick()
 r.fail=true
 assert.throws(()=>disable(),/Disk full/)
 assert.equal(audience.active,true)
 assert.equal(p.view().persist,true)
 assert.equal(saved().programAutomation.blocks,true)
 p.tick(monday('19:00'))
 assert.match(notes.at(-1),/progress could not be saved/)
 r.fail=false
 p.tick(monday('19:00:05'))
 p.tick(monday('19:30'))
 assert.deepEqual(requests,[['C']])
})

test('rotation cannot grow into a midnight start, and a required overrun leaves that start eligible',t=>{
 const {boot,requests,notes}=station(t)
 const {state,p,enable,play}=boot()
 const start=monday('23:59')
 state.videos[2].duration=110
 const fit={pool:['B','C'],seconds:120}
 state.programs=[{...schedule('23:59','B'),fit},schedule('00:00','D',[2])]
 play()
 enable()
 p.tick(start)
 assert.deepEqual(requests,[['B']])
 assert.equal(state.programs[0].fit.seconds,120)
 fit.required='C'
 p.tick(start+7*86400000)
 assert.match(notes.at(-1),/skipped.*required/)
 p.tick(start+7*86400000+minute)
 assert.deepEqual(requests,[['B'],['D']])
})
