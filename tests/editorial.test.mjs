import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {setImmediate as turn} from 'node:timers/promises'
import {createEditorial,stationIdentity,saveCaptions} from '../src/editorial.mjs'
import {libraryChanges} from '../src/library.mjs'

const captions='WEBVTT\n\nNOTE hidden internal comment\n\n00:00.000 --> 00:03.000\n<b>School concert</b> today.\n'
const draft='WEBVTT\n\n00:00.200 --> 00:01.000\nEvening news.\n\nbad block\n'
function fixture(t){
 const dir=fs.mkdtempSync(join(tmpdir(),'247-editorial-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:6}))
 const videos=['a','b','c','d'].map((id,i)=>{
  fs.writeFileSync(join(dir,id+'.mp4'),'synthetic-'+id)
  return {id,name:'Show '+id,duration:10*(i+1),profile:'test',size:11,digest:i===3?'b':id}
 })
 const state={videos:videos.slice(0,3),shelf:videos.slice(3),programs:[],outputs:[]}
 const library=libraryChanges(state)
 const save=change=>library.record(change)
 const editor=engine=>createEditorial({state,dir,save,review:()=>'token',isAvailable:v=>fs.existsSync(join(dir,v.id+'.mp4')),engine})
 return {dir,state,library,save,editor}
}

test('Station IDs persist per data directory and allow an explicit migration',t=>{
 const {dir}=fixture(t)
 const id=stationIdentity(dir)
 assert.notEqual(id,stationIdentity(fixture(t).dir))
 assert.equal(stationIdentity(dir,'247ctrl.local'),'247ctrl.local')
 assert.throws(()=>stationIdentity(dir,'<markup>'))
 assert.equal(stationIdentity(dir),id)
})

test('Caption publication rolls back both sidecars and the metadata on state failure',t=>{
 const {dir,state,save}=fixture(t),v=state.videos[0]
 saveCaptions(dir,v,captions,save)
 const before={...v}
 const fail=()=>{throw Error('out of space')}
 assert.throws(()=>saveCaptions(dir,v,draft,fail,true),/out of space/)
 assert.deepEqual(v,before)
 assert.equal(fs.readFileSync(join(dir,'a.caption-source'),'utf8'),captions)
 assert.match(fs.readFileSync(join(dir,'a.vtt'),'utf8'),/School concert/)
 assert.throws(()=>saveCaptions(dir,state.videos[1],draft,fail,true))
 assert.deepEqual(fs.readdirSync(dir).filter(k=>!k.endsWith('.mp4')).sort(),['a.caption-source','a.vtt'])
})

test('Private drafts require review, stay out of remote deltas on the shelf and reject intervening edits',async t=>{
 const {dir,state,save,editor,library}=fixture(t)
 const api=editor({transcribe:async()=>draft})
 const {job}=await api.action({action:'transcribe',id:'d'})
 await turn()
 assert.equal(api.text(job.id),draft)
 assert.equal((await api.action({action:'status'})).job.result.skipped,1)
 assert.doesNotMatch(JSON.stringify(job),/captionRevision|keys|\.mp4/)
 await assert.rejects(api.action({action:'publish',job:job.id}),/confirm/)
 await assert.rejects(api.action({action:'publish',job:'wrong',confirm:true}),/Refresh/)
 const before=library.revision
 const result=await api.action({action:'publish',job:job.id,confirm:true})
 assert.equal(result.skipped,1)
 assert.equal(state.shelf[0].captionMachine,true)
 assert.deepEqual(library.snapshot(before),{})
 assert.throws(()=>api.text(job.id))
 const {job:stale}=await api.action({action:'transcribe',id:'a'})
 await turn()
 saveCaptions(dir,state.videos[0],captions,save)
 await assert.rejects(api.action({action:'publish',job:stale.id,confirm:true}),/Captions changed/)
 assert.throws(()=>api.text(stale.id))
 assert.equal(state.videos[0].captionMachine,false)
})

test('Cancelled and changed recordings cannot publish, replace a newer analysis or leak paths',async t=>{
 const {dir,state,editor}=fixture(t)
 let finish,signal
 const api=editor({transcribe:async(file,opts)=>{
  signal=opts.signal
  return new Promise(resolve=>{finish=resolve})
 },matchExcerpt:async()=>({status:'match',offsetSec:2,frames:80})})
 const {job}=await api.action({action:'transcribe',id:'b'})
 await assert.rejects(api.action({action:'transcribe',id:'a'}),/previous/)
 await api.action({action:'discard',job:job.id})
 assert.ok(signal.aborted)
 await api.action({action:'match',id:'b',other:'a'})
 finish(draft)
 await turn()
 const {job:match}=await api.action({action:'status'})
 assert.deepEqual(match.ids,['a','b'])
 assert.equal(match.result.offsetSec,2)
 assert.throws(()=>api.text(match.id))
 await api.action({action:'transcribe',id:'a'})
 fs.appendFileSync(join(dir,'a.mp4'),'changed')
 finish(draft)
 await turn()
 const {job:failed}=await api.action({action:'status'})
 assert.equal(failed.status,'failed')
 assert.ok(!JSON.stringify(failed).includes(dir))
 state.videos[1].quarantined=true
 await assert.rejects(api.action({action:'transcribe',id:'b'}),/unavailable/)
 await assert.rejects(api.action({action:'match',id:'../a',other:'c'}),/unavailable/)
})

test('Weekly forecast checks for missing files and excludes them from fresh pool proposals',async t=>{
 const {dir,state,editor}=fixture(t)
 state.programs.push({id:'p',name:'Weekly',ids:['a'],time:'19:00',days:[2]})
 fs.unlinkSync(join(dir,'a.mp4'))
 const api=editor()
 assert.equal((await api.action({action:'week'})).week[0].missing,true)
 const fit=await api.action({action:'fit',seconds:60,pool:['a','b','c'],review:'token'})
 assert.deepEqual(fit.pool,['b','c'])
 assert.equal(fit.week[0].missing,true)
})

test('Gap suggestions include available independent media only and never change the reviewed pool',async t=>{
 const {dir,state,editor}=fixture(t),api=editor()
 const req={action:'fit',review:'token',pool:['a'],seconds:50}
 const original=structuredClone(state)
 const first=await api.action(req)
 assert.deepEqual(first.pool,['a'])
 assert.deepEqual(first.ids,['a'])
 assert.equal(first.remaining,40)
 assert.deepEqual(first.suggestions,['d','c']) // d shares the b family.
 assert.deepEqual(state,original)
 const accepted=await api.action({...req,pool:[...req.pool,first.suggestions[0]]})
 assert.equal(accepted.remaining,0)
 assert.deepEqual(accepted.ids,['a','d'])
 assert.deepEqual(accepted.suggestions,[])
 state.shelf[0].quarantined=true
 fs.unlinkSync(join(dir,'c.mp4'))
 assert.deepEqual((await api.action(req)).suggestions,['b'])
 state.videos[1].profile='other'
 assert.deepEqual((await api.action(req)).suggestions,[])
 assert.deepEqual(state.programs,[])
})

test('Rotating draft preview honors tighter starts with the same pool as the saved rule',async t=>{
 const {state,editor}=fixture(t),api=editor()
 state.videos[0].duration=70
 state.programs.push({id:'next',name:'News',ids:['c'],days:[1],time:'12:01'})
 const request={action:'fit',review:'token',time:'12:00',days:[1,2],seconds:90,pool:['a','b']}
 const fixed=await api.action(request)
 assert.ok(fixed.week.some(r=>r.id==='draft'&&r.conflict))
 const rotating=await api.action({...request,rotate:true})
 const rows=rotating.week.filter(r=>r.id==='draft')
 assert.equal(rows.length,2)
 for(const r of rows){
  assert.equal(r.end-r.at,new Date(r.at).getUTCDay()===1?20000:90000)
  assert.equal(r.conflict,false)
 }
 const pinned=await api.action({...request,rotate:true,required:'a'})
 assert.equal(pinned.week.filter(r=>r.missing).length,1)
})

test('Loopback API combines reviewed captions, search, preview, rotation and undo without going live',{timeout:45000},async t=>{
 const {dir,state}=fixture(t)
 fs.writeFileSync(join(dir,'state.json'),JSON.stringify(state))
 const probe=createServer().listen(0,'127.0.0.1')
 await once(probe,'listening')
 const port=probe.address().port
 await new Promise(resolve=>probe.close(resolve))
 const env={...process.env,PORT:String(port),BIND:'127.0.0.1',DATA_DIR:dir,PUBLIC_ORIGIN:'',ADMIN_DIGEST:'',
  ALERT_WEBHOOK_URL:'',HEARTBEAT_URL:'',RESUME_BROADCAST:'0',SITE_ONLY:'0',NO_BROWSER:'1',XMLTV_CHANNEL_ID:''}
 let child
 async function halt(){if(child?.exitCode===null&&child.kill())await once(child,'exit')}
 async function boot(){
  await halt()
  child=spawn(process.execPath,['server.js'],{env,stdio:['ignore','pipe','inherit'],windowsHide:true})
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>assert.fail('Server exited before listening'))])
 }
 t.after(halt)
 await boot()
 const request=(path,body,headers={})=>fetch('http://127.0.0.1:'+port+'/'+path,{signal:AbortSignal.timeout(6000),headers:{'X-247':'1',...headers},
  ...(body?{method:'POST',body:typeof body==='string'?body:JSON.stringify(body)}:{})})
 async function api(path,body,headers){
  const res=await request('api/'+path,body,headers)
  const result=await res.json()
  assert.equal(res.status,200,path+' '+(result.error||''))
  return result
 }
 assert.equal((await request('api/editorial',{action:'week'},{Origin:'https://other.example'})).status,403)
 for(const action of ['installWhisper','cancelWhisper']){
  assert.equal((await request('api/editorial',{action,confirm:true},{Origin:'https://other.example'})).status,403)
  assert.equal((await request('api/editorial',{action,confirm:true},{Authorization:'Bearer unpaired'})).status,403)
 }
 assert.equal((await request('api/editorial',{action:'installWhisper'})).status,400)
 assert.equal(fs.existsSync(join(dir,'ggml-tiny.en.bin')),false)
 assert.equal((await request('api/editorial/media/d',null,{Authorization:'Bearer unpaired'})).status,403)
 assert.equal((await request('api/editorial/media/d',null,{Range:'bytes=0-3'})).status,206)
 assert.equal((await api('captions',captions,{'X-Video-Id':'a'})).count,1)
 const publicText=await (await request('captions/a.vtt')).text()
 assert.match(publicText,/School concert/)
 assert.doesNotMatch(publicText,/hidden internal|<b>/)
 assert.equal((await request('captions/a.caption-source')).status,404)
 const search=await api('editorial',{action:'search',query:'school concert'})
 assert.equal(search.results[0].id,'a')
 assert.equal(search.results[0].startSec,0)
 const {review}=await api('program')
 const schedule={time:'02:00',days:[1,3]}
 const plan=await api('editorial',{action:'fit',seconds:60,pool:['a','b','c','d'],required:'c',review,...schedule})
 assert.equal(plan.duration,60)
 assert.deepEqual(plan.ids,['c','a','b'])
 assert.equal(plan.week.length,2)
 await api('program',{action:'save',review,name:'Assembly',ids:plan.ids,...schedule,fit:{pool:plan.pool,seconds:60,required:'c'}})
 assert.equal((await request('api/editorial',{action:'fit',seconds:60,pool:['a'],review})).status,400)
 const saved=await api('program')
 assert.equal(saved.running,false)
 assert.equal(saved.policy,null)
 assert.deepEqual(saved.programs[0].fit.pool,plan.pool)
 const arm={action:'automation',blocks:true,persist:true,seconds:60,cooldown:0,review:saved.review}
 await api('program',arm)
 assert.equal((await request('api/program',arm)).status,400)
 await boot()
 const restored=await api('program?status=1')
 assert.equal(restored.persist,true)
 assert.equal(restored.policy,null)
 assert.equal(restored.running,false)
 assert.match(restored.waiting,/Waiting for playback/)
 assert.equal('clips' in restored||'programs' in restored,false)
 assert.deepEqual((await api('state')).jobs,[])
 await api('stop',{})
 assert.equal((await api('program')).persist,true)
 await api('program',{action:'automation',review:(await api('program')).review})
 await boot()
 assert.equal((await api('program')).persist,false)
 assert.equal((await request('api/remove',{id:'a'})).status,400)
 await api('repeat',{id:'a'})
 const id=(await api('program')).order.at(-1)
 assert.equal(fs.readFileSync(join(dir,id+'.caption-source'),'utf8'),captions)
 await api('remove',{id,soft:true})
 assert.equal(fs.existsSync(join(dir,id+'.caption-source')),false)
 assert.equal((await request('captions/'+id+'.vtt')).status,404)
 await api('restore',{id})
 assert.equal(fs.readFileSync(join(dir,id+'.caption-source'),'utf8'),captions)
 assert.equal(await (await request('captions/'+id+'.vtt')).text(),publicText)
 await api('remove',{id})
 assert.equal(fs.existsSync(join(dir,id+'.caption-source')),false)
 const guide=await api('public/epg?hours=24')
 assert.equal(guide.channelId,stationIdentity(dir))
 assert.ok((await (await request('epg.xml')).text()).includes(guide.channelId))
 fs.linkSync(join(dir,'a.vtt'),join(dir,'invalid-link'))
 assert.equal((await request('captions/a.vtt')).status,404)
 assert.deepEqual((await api('public/captions/a')).cues,[])
 assert.equal((await request('api/repeat',{id:'a'})).status,400)
 assert.deepEqual((await api('program')).order,saved.order)
})
