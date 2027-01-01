import fs from 'node:fs'
import {randomUUID} from 'node:crypto'
import {withStateSnapshot} from './vault.mjs'
import {identity} from './reliability.mjs'
import {parseCaptionReport,toWebVtt} from './captions.mjs'
import {searchArchive} from './archive-search.mjs'
import * as media from './archive-media.mjs'
import {families,fitSchedule,previewWeek} from './scheduling.mjs'

const check=(ok,message)=>{if(!ok)throw Error(message)}
export function stationIdentity(dir,configured){
 const file=dir+'/guide.id'
 if(configured){
  check(/^[A-Za-z0-9_.-]{1,100}$/.test(configured),'Invalid XMLTV_CHANNEL_ID.')
  return configured
 }
 if(!fs.existsSync(file))fs.writeFileSync(file,randomUUID()+'.247ctrl.local',{flag:'wx',mode:0o600})
 const id=fs.readFileSync(file,'utf8').trim()
 check(/^[A-Za-z0-9_.-]{1,100}$/.test(id),'Invalid saved guide identity.')
 return id
}

function captionStamp(path){
 const info=fs.lstatSync(path,{throwIfNoEntry:false,bigint:true})
 if(!info)return null
 check(info.isFile()&&info.nlink===1n,'Check the existing caption files.')
 return [info.dev,info.ino,info.size,info.ctimeNs,info.mtimeNs].join('/')
}

// Prepare private files and rollback copies without stalling the relay. After
// revalidation, both renames and the metadata commit run in one turn.
export async function saveCaptions(dir,v,raw,save,machine=false,{validate=()=>{},store}={}){
 const {id:videoId,captionRevision}=v
 check(typeof videoId==='string'&&/^[\w-]+$/.test(videoId),'Invalid recording.')
 const {cues,skipped}=parseCaptionReport(raw)
 const normalized=toWebVtt(cues)
 const id=randomUUID()
 const files=['.caption-source','.vtt'].map(ext=>{
  const path=dir+'/'+videoId+ext
  return {path,tmp:path+'.'+id,old:path+'.old-'+id,stamp:captionStamp(path)}
 })
 const fields={hasCaptions:true,captionCount:cues.length,captionVersion:2,captionSkipped:skipped,
  captionMachine:machine,captionRevision:id}
 try{
  for(const [i,entry] of files.entries()){
   const fd=await fs.promises.open(entry.tmp,'wx',0o600)
   entry.created=true
   try{await fd.writeFile(i?normalized:raw)}finally{await fd.close()}
   if(entry.stamp){
    await fs.promises.copyFile(entry.path,entry.old,fs.constants.COPYFILE_EXCL)
    entry.backup=true
   }
  }
  function install(promote){
   validate()
   check(v.id===videoId&&!v.quarantined&&v.captionRevision===captionRevision&&
    files.every(f=>captionStamp(f.path)===f.stamp),'Captions or recording changed. Refresh and try again.')
   const before={...v}
   try{
    for(const entry of files){
     fs.renameSync(entry.tmp,entry.path)
     entry.installed=true
    }
    Object.assign(v,fields)
    if(promote)promote()
    else save({videos:[v]})
   }catch(error){
    // Roll back before the asynchronous cleanup can yield to a reader.
    for(const key of Object.keys(v))if(!Object.hasOwn(before,key))delete v[key]
    Object.assign(v,before)
    for(const f of files.reverse()){
     if(!f.installed)continue
     try{
      if(f.backup)fs.renameSync(f.old,f.path)
      else fs.unlinkSync(f.path)
     }catch{error=Error('Could not restore captions. Check storage and the previous caption files.')}
    }
    throw error
   }
   // Notification failures cannot undo an already durable commit.
   if(promote)save({videos:[v]})
  }
  if(store)await withStateSnapshot(store,'captions',()=>{
   validate()
   return store.serialize(v,fields)
  },install)
  else install()
 }finally{
  // Preserve the backup if restoring an installed file failed.
  const cleanup=[]
  for(const f of files){
   if(f.created&&!f.installed)cleanup.push(fs.promises.unlink(f.tmp))
   if(f.backup&&(!f.installed||v.captionRevision===id))cleanup.push(fs.promises.unlink(f.old))
  }
  await Promise.allSettled(cleanup)
 }
 return {ok:true,videoId,count:cues.length,skipped,vttUrl:'/captions/'+videoId+'.vtt'}
}

// Suggestions stay outside the approved pool until an operator adds them.
// Include the whole catalog in the family graph so an omitted cut can still
// connect a copy to its original. Bound synchronous file checks on large hosts.
function shorterChoices(catalog,pool,remaining,isAvailable){
 if(!remaining||pool.length>=200)return []
 const included=new Set(pool.map(v=>v.id)),eligible=[]
 for(const {items} of families(catalog)){
  if(items.some(i=>included.has(catalog[i].id)))continue
  for(const i of items){
   const v=catalog[i]
   if(!v.quarantined&&v.profile===catalog[0].profile&&v.duration>0&&v.duration<=remaining)
    eligible.push({v,items})
  }
 }
 eligible.sort((a,b)=>b.v.duration-a.v.duration)
 const seen=new Set(),ids=[]
 let checks=0
 for(const {v,items} of eligible){
  if(seen.has(items))continue
  if(++checks>40)break
  if(!isAvailable(v))continue
  seen.add(items)
  ids.push(v.id)
  if(ids.length===3)break
 }
 return ids
}

// One cancellable analysis job, independent from playout and Autopilot.
// Draft text lives only in the administrator's session on this process.
export function createEditorial({state,dir,save,store,review,isAvailable,engine=media,setup=media.createWhisperSetup({dir})}){
 let job,controller,raw,searching=0,closed=false
 const writing=new Map()
 const catalog=()=>[...state.videos,...state.shelf]
 function approved(id){
  const v=catalog().find(x=>x.id===id)
  check(v&&!v.quarantined,'Recording unavailable. Refresh the archive.')
  return v
 }
 function source(v){
  try{return identity(dir,v)}catch{throw Error('Recording missing or changed. Check the archive.')}
 }
 function discard(){
  controller?.abort()
  controller=raw=job=undefined
 }
 function visible(){
  if(!job)return null
  const {keys,captionRevision,...view}=job
  return view
 }
 function assertCurrent(){
  for(const [i,id] of job.ids.entries()){
   const v=approved(id)
   check(source(v).key===job.keys[i],'Recording changed. Run the analysis again.')
   if(job.kind==='transcribe')check(v.captionRevision===job.captionRevision,'Captions changed. Discard this draft.')
  }
 }
 async function publish(v,text,draft){
  const id=v.id
  check(!closed&&!writing.has(id),'Wait for the current caption save to finish.')
  const pending={}
  writing.set(id,pending)
  try{
   return await saveCaptions(dir,v,text,change=>{
    // A shelf-only clip must never enter the paired remote's playlist delta.
    if(draft&&store)discard()
    const notify=store?store.publish:save
    if(state.videos.includes(v))notify(change)
    else notify()
    if(draft&&!store)discard()
   },!!draft,{store,validate(){
    check(!closed&&!pending.cancelled,'Caption save cancelled.')
    if(draft){
     check(job===draft&&approved(id)===v,'Refresh the current analysis.')
     assertCurrent()
    }else check(state.videos.includes(v),'Recording changed while uploading captions.')
   }})
  }finally{writing.delete(id)}
 }
 async function start(d){
  check(!job||job.status==='failed'||job.kind==='match'&&job.status==='ready','Finish or discard the previous analysis first.')
  const kind=d.action
  const clips=[approved(d.id)]
  if(kind==='match'){
   check(d.other!==d.id,'Choose two different recordings.')
   clips.push(approved(d.other))
   clips.sort((a,b)=>a.duration-b.duration)
   check(clips[0].duration<=120&&clips[1].duration<=14400,'Compare an excerpt up to two minutes with a recording up to four hours.')
  }else check(clips[0].duration<=14400,'Choose a recording up to four hours.')
  const files=clips.map(source)
  const active=job={id:randomUUID(),kind,ids:clips.map(v=>v.id),keys:files.map(f=>f.key),
   captionRevision:clips[0].captionRevision,status:'running'}
  controller=new AbortController()
  const opts={signal:controller.signal,original:true,dir}
  async function work(){
   try{
    const result=kind==='match'?await engine.matchExcerpt(files[0].path,files[1].path,opts):await engine.transcribe(files[0].path,opts)
    if(active!==job)return
    assertCurrent()
    if(kind==='match')active.result=result
    else{
     const {cues,skipped}=parseCaptionReport(result)
     active.result={count:cues.length,skipped,sample:cues.slice(0,4).map(c=>c.text.slice(0,160)).join(' ')}
     raw=result
    }
    active.status='ready'
   }catch{
    if(active!==job)return
    active.status='failed'
    active.message=kind==='match'?'Comparison failed. Check the recordings and FFmpeg signature support.':
     'Transcription failed. Check the local Whisper model, recording, duration and caption size.'
   }finally{if(active===job)controller=undefined}
  }
  void work()
  return visible()
 }
 // Overlapping searches can share the approved order and caption revisions.
 // Reuse also requires the same objects so searchArchive projects current
 // labels on every call, even after an edit or a replacement under the same ID.
 let pendingCatalog
 function matchesCatalog({videos,ids,revisions},reuse=false){
  let i=0
  for(const list of [state.videos,state.shelf])for(let n=0;n<list.length;n++){
   const v=list[n]
   if(v.quarantined)continue
   if(i>=ids.length||ids[i]!==v.id||revisions[i]!==v.captionRevision)return false
   if(reuse&&videos[i]!==v)return false
   i++
  }
  return i===ids.length
 }
 function searchCatalog(){
  if(pendingCatalog&&matchesCatalog(pendingCatalog,true))return pendingCatalog
  const capacity=state.videos.length+state.shelf.length
  const videos=new Array(capacity),ids=new Array(capacity),revisions=new Array(capacity)
  let count=0
  for(const list of [state.videos,state.shelf])for(let n=0;n<list.length;n++){
   const v=list[n]
   if(v.quarantined)continue
   videos[count]=v
   ids[count]=v.id
   revisions[count++]=v.captionRevision
  }
  videos.length=ids.length=revisions.length=count
  return pendingCatalog={videos,ids,revisions}
 }
 async function action(d){
  if(d.action==='capabilities')return setup.status()
  if(d.action==='installWhisper')return setup.start(d.confirm)
  if(d.action==='cancelWhisper')return setup.cancel()
  if(d.action==='status')return {job:visible()}
  if(d.action==='search'){
   // The search worker can serve up to four independent callers. Keep
   // maintenance blocked until the last one has checked its results.
   check(searching<4,'Archive search is busy. Please try again.')
   check(typeof d.query==='string'&&d.query.trim()&&d.query.length<=160,'Search for up to 160 characters.')
   searching++
   try{
    const snapshot=searchCatalog()
    const result=await searchArchive({dir,videos:snapshot.videos,query:d.query.trim(),limit:40})
    check(matchesCatalog(snapshot),'Library changed. Search again for current results.')
    return result
   }
   finally{if(!--searching)pendingCatalog=undefined}
  }
  if(d.action==='transcribe'||d.action==='match')return {job:await start(d)}
  if(d.action==='discard'||d.action==='publish'){
   check(job&&d.job===job.id,'Refresh the current analysis.')
   if(d.action==='publish'){
    check(raw&&d.confirm===true,'Review and confirm these captions first.')
    assertCurrent()
    return publish(approved(job.ids[0]),raw,job)
   }
   discard()
   return {ok:true}
  }
  if(d.action==='week')return {week:previewWeek(state.programs,catalog(),Date.now(),isAvailable)}
  check(d.action==='fit'&&d.review===review(),'Refresh the planner before fitting a block.')
  check(Array.isArray(d.pool)&&d.pool.length>0&&d.pool.length<=200&&new Set(d.pool).size===d.pool.length,'Choose 1–200 distinct recordings.')
  const all=catalog(),byId=new Map(all.map(v=>[v.id,v]))
  const selected=d.pool.map(id=>byId.get(id))
  const candidates=selected.filter(v=>v&&!v.quarantined&&v.profile===all[0]?.profile&&isAvailable(v))
  const fit=fitSchedule(candidates,{seconds:d.seconds,required:d.required||''})
  const programs=state.programs.slice()
  if(d.time){
   check(/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time)&&Array.isArray(d.days)&&d.days.length>0&&d.days.length<=7&&d.days.every(n=>Number.isInteger(n)&&n>=0&&n<7),'Choose UTC time and weekdays.')
   const draft={id:'draft',name:'Proposed block',time:d.time,days:d.days,ids:fit.ids}
   if(d.rotate===true&&fit.ids.length)draft.fit={pool:candidates.map(v=>v.id),required:d.required||'',seconds:d.seconds}
   programs.push(draft)
  }
  const suggestions=shorterChoices(all,candidates,fit.remaining,isAvailable)
  return {...fit,pool:candidates.map(v=>v.id),suggestions,week:previewWeek(programs,all,Date.now(),isAvailable)}
 }
 function text(id){
  check(job?.id===id&&raw,'Draft unavailable.')
  assertCurrent()
  return raw
 }
 function forget(id){
  const pending=writing.get(id)
  if(pending)pending.cancelled=true
  if(job?.ids.includes(id))discard()
 }
 function shutdown(){closed=true;discard();return setup.shutdown()}
 return {action,text,discard,shutdown,forget,upload:(v,text)=>publish(v,text),
  get pending(){return !!(writing.size||searching||controller||raw||setup.active)}}
}
