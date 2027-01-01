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

test('archive searches admit four callers and recheck the approved library before returning',async t=>{
 const {state,editor}=fixture(t)
 const service=editor()
 const lookup=query=>service.action({action:'search',query})
 const pending=['show a','show b','show c','show d'].map(lookup)
 assert.equal(service.pending,true)
 await assert.rejects(lookup('another'),/busy/)
 const ids=await Promise.all(pending.map(async req=>(await req).results[0].id))
 assert.deepEqual(ids,['a','b','c','d'])
 assert.equal(service.pending,false)
 const a=lookup('show a')
 state.videos.reverse()
 const b=lookup('show b')
 await assert.rejects(a,/Library changed/)
 assert.equal(service.pending,true)
 assert.equal((await b).results[0].id,'b')
 assert.equal(service.pending,false)
})

test('overlapping searches project each caller’s labels even when the recording ID stays the same',async t=>{
 const {state,editor}=fixture(t)
 const service=editor()
 const lookup=query=>service.action({action:'search',query})
 const original=lookup('Show d')
 state.shelf[0].name='Renamed'
 const edited=lookup('Renamed')
 state.shelf[0]={...state.shelf[0],name:'Replacement'}
 const replaced=lookup('Replacement')
 const absent=lookup('Renamed')
 const answers=await Promise.all([original,edited,replaced,absent])
 assert.deepEqual(answers.map(a=>a.results.map(r=>r.name)),[['Show d'],['Renamed'],['Replacement'],[]])
 assert.equal(service.pending,false)
})

test('each overlapping search rechecks its own caption revisions and quarantine exclusions',async t=>{
 const {state,editor}=fixture(t)
 const service=editor()
 const lookup=()=>service.action({action:'search',query:'show'})
 const first=lookup(),second=lookup()
 state.shelf[0].captionRevision='edited'
 const current=lookup()
 await Promise.all([first,second].map(request=>assert.rejects(request,/Library changed/)))
 assert.equal((await current).results.length,4)
 const before=lookup()
 state.videos[1].quarantined=true
 const after=lookup()
 await assert.rejects(before,/Library changed/)
 assert.deepEqual((await after).results.map(r=>r.id),['a','c','d'])
 assert.equal(service.pending,false)
})

test('Station IDs persist per data directory and allow an explicit migration',t=>{
 const {dir}=fixture(t)
 const id=stationIdentity(dir)
 assert.notEqual(id,stationIdentity(fixture(t).dir))
 assert.equal(stationIdentity(dir,'247ctrl.local'),'247ctrl.local')
 assert.throws(()=>stationIdentity(dir,'<markup>'))
 assert.equal(stationIdentity(dir),id)
})

test('Caption publication rolls back both sidecars and the metadata on state failure',async t=>{
 const {dir,state,save}=fixture(t),v=state.videos[0]
 await saveCaptions(dir,v,captions,save)
 const before={...v}
 const fail=()=>{throw Error('out of space')}
 await assert.rejects(saveCaptions(dir,v,draft,fail,true),/out of space/)
 assert.deepEqual(v,before)
 assert.equal(fs.readFileSync(join(dir,'a.caption-source'),'utf8'),captions)
 assert.match(fs.readFileSync(join(dir,'a.vtt'),'utf8'),/School concert/)
 await assert.rejects(saveCaptions(dir,state.videos[1],draft,fail,true))
 assert.deepEqual(fs.readdirSync(dir).filter(k=>!k.endsWith('.mp4')).sort(),['a.caption-source','a.vtt'])
})

function stagedCaptions(t){
 const {dir,state}=fixture(t)
 const file=join(dir,'state.json')
 const read=()=>JSON.parse(fs.readFileSync(file,'utf8'))
 let revision=0,flushes=0
 const store={file,revision:()=>revision,
  serialize(video,fields){
   return JSON.stringify({...state,videos:state.videos.map(v=>v===video?{...v,...fields}:v)})
  },
  publish(){revision++}
 }
 fs.writeFileSync(file,JSON.stringify(state))
 const open=fs.promises.open
 t.mock.method(fs.promises,'open',async(path,...args)=>{
  const fd=await open(path,...args)
  if(path.startsWith(file+'.captions-')){
   const sync=fd.sync.bind(fd)
   fd.sync=async()=>{
    await store.onFlush?.(++flushes)
    await sync()
   }
  }
  return fd
 })
 const api=createEditorial({dir,state,store})
 return {api,state,dir,file,store,read}
}

test('A delayed caption flush retries with the newest state without exposing pending captions',async t=>{
 const {api,state,dir,store,read}=stagedCaptions(t),[a,b]=state.videos
 const entered=Promise.withResolvers(),release=Promise.withResolvers()
 const flushes=[]
 store.onFlush=n=>{
  flushes.push(n)
  if(n===1){entered.resolve();return release.promise}
 }
 const first=api.upload(a,captions)
 await entered.promise
 assert.equal(api.pending,true)
 assert.equal(a.hasCaptions,undefined)
 assert.equal(fs.existsSync(join(dir,'a.vtt')),false)
 assert.deepEqual(read(),state)
 await api.upload(b,draft)
 assert.equal(store.revision(),1)
 assert.equal(b.hasCaptions,true)
 assert.deepEqual(read(),state)
 release.resolve()
 await first
 assert.deepEqual(flushes,[1,2,3])
 assert.equal(a.hasCaptions,true)
 assert.equal(store.revision(),2)
 assert.deepEqual(read(),state)
 assert.equal(api.pending,false)
 assert.deepEqual(fs.readdirSync(dir).filter(name=>name.startsWith('state.')),['state.json'])
})

test('Failed caption flush, stale snapshots and failed state promotion preserve the committed pair',async t=>{
 const {api,state,dir,file,store,read}=stagedCaptions(t),[v]=state.videos
 await api.upload(v,captions)
 const before=structuredClone(v),files=fs.readdirSync(dir).sort()
 const rename=fs.renameSync
 let promote=true
 t.mock.method(fs,'renameSync',(from,to)=>{
  if(to===file&&!promote)throw Error('promotion failed')
  rename(from,to)
 })
 for(const failure of ['flush','churn','promotion']){
  promote=failure!=='promotion'
  store.onFlush=()=>{
   if(failure==='flush')throw Error('flush failed')
   if(failure==='churn'){
    state.channelName='Revision '+store.revision()
    fs.writeFileSync(file,JSON.stringify(state))
    store.publish()
   }
  }
  await assert.rejects(api.upload(v,draft),failure==='churn'?/library is changing/:new RegExp(failure+' failed'))
  assert.deepEqual(v,before)
  assert.deepEqual(read(),state)
  assert.deepEqual(fs.readdirSync(dir).sort(),files)
  assert.equal(fs.readFileSync(join(dir,'a.caption-source'),'utf8'),captions)
  assert.match(fs.readFileSync(join(dir,'a.vtt'),'utf8'),/School concert/)
  assert.equal(api.pending,false)
 }
 promote=true
 await api.upload(v,draft)
 assert.notEqual(v.captionRevision,before.captionRevision)
 assert.deepEqual(read(),state)
 assert.deepEqual(fs.readdirSync(dir).sort(),files)
})

test('Slow caption backups leave playback responsive and cannot overwrite edits, removal or shutdown',async t=>{
 const {dir,state,editor}=fixture(t),[v,other]=state.videos,api=editor()
 const file=join(dir,'a.vtt')
 await api.upload(v,captions)
 const original=fs.readFileSync(file,'utf8')
 const copy=fs.promises.copyFile
 let gate
 t.mock.method(fs.promises,'copyFile',async(...args)=>{
  await copy(...args)
  if(args[0]===dir+'/a.vtt'){
   gate.waiting.resolve()
   await gate.resume.promise
  }
 })
 for(const reason of ['remove','replace','metadata','quarantine','close']){
  gate={waiting:Promise.withResolvers(),resume:Promise.withResolvers()}
  const pending=api.upload(v,draft)
  await gate.waiting.promise
  await turn()
  assert.equal(api.pending,true)
  assert.equal(fs.readFileSync(file,'utf8'),original)
  await assert.rejects(api.upload(v,captions),/current caption save/)
  if(reason==='remove'){
   await api.upload(other,draft)
   assert.equal(other.hasCaptions,true)
   api.forget(v.id)
   state.videos.shift()
   state.videos.unshift(v)
  }
  if(reason==='replace'){
   fs.writeFileSync(file,'different external captions')
  }
  if(reason==='metadata')v.captionRevision='new revision'
  if(reason==='quarantine')v.quarantined=true
  if(reason==='close')await api.shutdown()
  const before={...v}
  gate.resume.resolve()
  await assert.rejects(pending,/changed|cancelled/)
  assert.equal(api.pending,false)
  assert.deepEqual(v,before)
  assert.equal(fs.readFileSync(file,'utf8'),reason==='replace'?'different external captions':original)
  assert.equal(fs.readFileSync(join(dir,'a.caption-source'),'utf8'),captions)
  assert.deepEqual(fs.readdirSync(dir).filter(k=>k.startsWith('a.')).sort(),['a.caption-source','a.mp4','a.vtt'])
  delete v.quarantined
  if(reason==='replace')fs.writeFileSync(file,original)
 }
})

test('Discarding a draft during preparation does not publish it or clear the next draft',async t=>{
 const {dir,editor}=fixture(t),api=editor({transcribe:async()=>draft})
 const {job}=await api.action({action:'transcribe',id:'a'})
 await turn()
 const gate=Promise.withResolvers(),opening=Promise.withResolvers(),open=fs.promises.open
 t.mock.method(fs.promises,'open',async(...args)=>{
  opening.resolve()
  await gate.promise
  return open(...args)
 })
 const publish=api.action({action:'publish',job:job.id,confirm:true})
 await opening.promise
 await api.action({action:'discard',job:job.id})
 const {job:next}=await api.action({action:'transcribe',id:'b'})
 await turn()
 gate.resolve()
 await assert.rejects(publish,/Refresh/)
 assert.equal(api.text(next.id),draft)
 assert.deepEqual(fs.readdirSync(dir).filter(k=>!k.endsWith('.mp4')),[])
})

test('A failed second promotion restores the first file and keeps concurrent metadata changes',async t=>{
 const {dir,state,editor}=fixture(t),v=state.videos[0],api=editor()
 await api.upload(v,captions)
 const rename=fs.renameSync
 t.mock.method(fs,'renameSync',(src,dst)=>{
  if(dst===dir+'/a.vtt')throw Error('cannot replace')
  rename(src,dst)
 })
 const upload=api.upload(v,draft)
 v.name='New name'
 await assert.rejects(upload,/cannot replace/)
 assert.equal(v.name,'New name')
 assert.equal(fs.readFileSync(join(dir,'a.caption-source'),'utf8'),captions)
 assert.match(fs.readFileSync(join(dir,'a.vtt'),'utf8'),/School concert/)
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
 await saveCaptions(dir,state.videos[0],captions,save)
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
 const [search,title,missing,spoken]=await Promise.all(['school concert','show b','absent','concert'].map(
  query=>api('editorial',{action:'search',query})))
 assert.equal(title.results[0].id,'b')
 assert.equal(missing.results.length,0)
 assert.equal(spoken.results[0].id,'a')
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
