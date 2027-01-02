import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {bookmark} from '../src/playout.mjs'
import {createPlayoutClock} from '../src/playlists.mjs'
import {autopilot,defaults,select,validate} from '../src/workflow.mjs'

const recipe={...defaults,resumePosition:true,continuous:true}
test('rotation groups duplicate recordings, preserves stable ties and applies the limit last',()=>{
 const videos=[{id:'a',digest:'x'},{id:'b',lastAiredAt:90},{id:'c'},{id:'d',lastAiredAt:12},{id:'e',digest:'x',lastAiredAt:120},{id:'f'}]
 const w=validate({...defaults,order:'rotation',limit:3})
 assert.deepEqual(select(w,videos).map(v=>v.id),['c','f','d'])
 assert.deepEqual(select({...w,limit:0},videos).map(v=>v.id),['c','f','d','b','a'])
 assert.deepEqual(select(defaults,videos),videos)
 assert.throws(()=>validate({...w,continuous:true}),/all recordings/)
 assert.throws(()=>validate({...recipe,resumePosition:1}),/resume/)
})

test('independent output clock follows fresh advancing frames, wraps, and withholds stale positions',()=>{
 const clock=createPlayoutClock([{frames:40,duration:2},{frames:80,duration:4}])
 const job={status:'running',updated:Date.now(),frame:41}
 assert.deepEqual(clock([job]),{position:2,remainingMs:3950})
 job.frame=121
 assert.equal(clock([job]).position,1)
 const cuts=createPlayoutClock([101,152,133].map(frames=>({frames,duration:frames/30})))
 assert.equal(cuts([{...job,frame:1026}]).position,3)
 job.updated-=10000
 assert.equal(clock([job]),null)
 assert.equal(clock([{...job,status:'failed',updated:Date.now()}]),null)
})

test('a position is scoped to the current arm, recording identities, occurrence, queue and destination set',async t=>{
 const dir=fs.mkdtempSync(join(tmpdir(),'247-bookmark-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 for(const id of ['a','b'])fs.writeFileSync(join(dir,id+'.mp4'),id)
 const list=['a','b','a'].map(id=>({id,frames:200}))
 const pilot={session:'a',recipe,outputs:['one']}
 const b=(p=pilot,l=list)=>bookmark(dir,p,l,20,()=>{})
 await b().write({position:3,keyframe:120},500)
 assert.deepEqual(b().restore(800),{index:2,frame:120})
 assert.equal(b().restore(9*86400000),undefined)
 assert.equal(b().restore(400),undefined)
 assert.equal(b({...pilot,session:'b'}).restore(800),undefined)
 assert.equal(b({...pilot,outputs:['two']}).restore(800),undefined)
 assert.equal(b(pilot,[list[1],list[0],list[2]]).restore(800),undefined)
 fs.appendFileSync(join(dir,'a.mp4'),'x')
 assert.equal(b().restore(800),undefined)
 fs.writeFileSync(join(dir,'playhead.json'),'{')
 assert.equal(b().restore(800),undefined)
})

test('Encore resume repeats offline checks, keeps the original rotation and clears it on pause',async()=>{
 let now=1000,live=false,plays=0,stops=0,cleared=0
 const state={videos:[{id:'a',duration:30},{id:'b',duration:30}],outputs:[]}
 const p=autopilot({state,clock:()=>now,save(){},note(){},watch:async()=>live,inspect:()=>({ready:true}),
  play:(_,list)=>{assert.equal(list[0].id,'a');plays++},stop:()=>stops++,clearPosition:()=>cleared++})
 p.configure({action:'arm',recipe:{...recipe,creator:'main',order:'rotation'}})
 const tick=async()=>{now+=31000;p.tick();await delay(0)}
 await delay(0)
 const session=state.pilot.session
 assert.ok(session)
 await tick();assert.equal(plays,1)
 state.videos[0].lastAiredAt=now
 live=true;await tick();assert.equal(stops,1)
 live=false;await tick();assert.equal(plays,1)
 await tick();assert.equal(plays,2)
 assert.equal(state.pilot.session,session)
 p.pause();assert.equal(cleared,1);assert.equal(state.pilot.session,undefined)
 assert.equal(stops,2)
})

for(const switchAtEnd of [false,true])test(switchAtEnd?'an end-of-clip edit commits when the resumed segment ends':
 'rehearsal restarts at the saved keyframe, then plays the next occurrence and a full loop', {timeout:32000},async t=>{
 const dir=fs.mkdtempSync(join(tmpdir().includes('#')?process.cwd():tmpdir(),'.247-resume-'))
 let child
 t.after(async()=>{
  if(child?.exitCode===null&&child.kill())await once(child,'exit')
  // Windows can release the final media handle after the server exits.
  await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:150})
 })
 const videos=[8,4].map((duration,i)=>{
  const id='clip'+i,file=join(dir,id+'.mp4')
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=160x90:r=24','-f','lavfi','-i','sine=frequency=440','-t',String(duration),
   '-c:v','libx264','-threads','1','-g','24','-sc_threshold','0','-c:a','aac',file])
  return {id,name:id,profile:'160/90/24/1/1/12288/44100/1',frames:duration*24,duration,size:fs.statSync(file).size}
 })
 const pilot={recipe,session:'rehearsal',enabled:true,outputs:[]}
 fs.writeFileSync(join(dir,'state.json'),JSON.stringify({videos,pilot,outputs:[]}))
 await bookmark(dir,pilot,videos,24,()=>{}).write({position:1,keyframe:120})
 const probe=createServer().listen(0,'127.0.0.1')
 await once(probe,'listening')
 const port=probe.address().port
 await new Promise(resolve=>probe.close(resolve))
 child=spawn(process.execPath,['server.js'],{stdio:['ignore','pipe','inherit'],env:{...process.env,PORT:String(port),
  DATA_DIR:dir,BIND:'127.0.0.1',ADMIN_DIGEST:'',PUBLIC_ORIGIN:'',SHARED_READER:'1',RESUME_BROADCAST:'0',ALERT_WEBHOOK_URL:'',SITE_ONLY:'0',NO_BROWSER:'1'}})
 await once(child.stdout,'data')
 async function api(name,body){
  const r=await fetch('http://127.0.0.1:'+port+'/api/'+name,body?{method:'POST',headers:{'X-247':'1'},body:JSON.stringify(body)}:{})
  assert.ok(r.ok)
  return r.json()
 }
 async function waitFor(id){
  for(let i=0;i<120;i++){
   const g=await api('public/guide')
   if(g.nowPlaying?.id===id)return g.nowPlaying
   await delay(85)
  }
  assert.fail('Waiting for '+id)
 }
 const first=await waitFor('clip0')
 assert.ok(first.elapsedSec>=4.95&&first.remainingMs<=3000)
 if(switchAtEnd){
  await api('move',{id:'clip1'})
  await api('queue',{when:'end',review:(await api('state')).review})
 }
 await waitFor('clip1')
 if(switchAtEnd){
  const {relay}=await api('state')
  assert.equal(relay.update,'applied')
  assert.equal(relay.clip.position,1)
 }
 const again=await waitFor('clip0')
 assert.ok(again.remainingMs>6000)
 const s=await api('state')
 assert.equal(s.jobs[0].retries,0)
 assert.ok(s.videos.every(v=>!v.lastAiredAt))
 await api('stop',{})
 assert.equal((await api('workflow')).enabled,false)
 assert.equal(fs.existsSync(join(dir,'playhead.json')),false)
})
