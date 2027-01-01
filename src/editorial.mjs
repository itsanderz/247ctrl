import fs from 'node:fs'
import {randomUUID} from 'node:crypto'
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

// Keep the submitted text private. Replace sidecars before publishing the
// metadata, and restore the previous pair if the state commit fails.
export function saveCaptions(dir,v,raw,save,machine=false){
 check(/^[\w-]+$/.test(v.id),'Invalid recording.')
 const {cues,skipped}=parseCaptionReport(raw)
 const normalized=toWebVtt(cues)
 const before={...v},id=randomUUID(),files=[]
 try{
  for(const [ext,text] of [['.caption-source',raw],['.vtt',normalized]]){
   const path=dir+'/'+v.id+ext
   const entry={path,tmp:path+'.'+id,old:path+'.old-'+id}
   files.push(entry)
   fs.writeFileSync(entry.tmp,text,{flag:'wx',mode:0o600})
   if(fs.existsSync(path)){
    check(fs.lstatSync(path).isFile(),'Check the existing caption files.')
    fs.copyFileSync(path,entry.old,fs.constants.COPYFILE_EXCL)
    entry.backup=true
   }
   fs.renameSync(entry.tmp,path)
   entry.installed=true
  }
  Object.assign(v,{hasCaptions:true,captionCount:cues.length,captionVersion:2,captionSkipped:skipped,
   captionMachine:machine,captionRevision:id})
  save({videos:[v]})
 }catch(error){
  for(const key of Object.keys(v))if(!Object.hasOwn(before,key))delete v[key]
  Object.assign(v,before)
  for(const f of files.reverse()){
   if(f.installed&&f.backup)fs.renameSync(f.old,f.path)
   else if(f.installed)fs.rmSync(f.path,{force:true})
  }
  throw error
 }finally{
  for(const f of files)try{
   fs.rmSync(f.tmp,{force:true})
   if(f.backup&&v.captionRevision===id)fs.rmSync(f.old,{force:true})
  }catch{} // A leftover private backup is safer than discarding the original.
 }
 return {ok:true,videoId:v.id,count:cues.length,skipped,vttUrl:'/captions/'+encodeURIComponent(v.id)+'.vtt'}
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
export function createEditorial({state,dir,save,review,isAvailable,engine=media,setup=media.createWhisperSetup({dir})}){
 let job,controller,raw,searching=false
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
 async function action(d){
  if(d.action==='capabilities')return setup.status()
  if(d.action==='installWhisper')return setup.start(d.confirm)
  if(d.action==='cancelWhisper')return setup.cancel()
  if(d.action==='status')return {job:visible()}
  if(d.action==='search'){
   check(!searching,'Wait for the current search to finish.')
   check(typeof d.query==='string'&&d.query.trim()&&d.query.length<=160,'Search for up to 160 characters.')
   searching=true
   try{
    const videos=catalog().filter(v=>!v.quarantined)
    const revisions=new Map(videos.map(v=>[v.id,v.captionRevision]))
    const result=await searchArchive({dir,videos,query:d.query.trim(),limit:40})
    const current=catalog().filter(v=>!v.quarantined)
    check(current.length===videos.length&&current.every(v=>revisions.has(v.id)&&revisions.get(v.id)===v.captionRevision),
     'Library changed. Search again for current results.')
    return result
   }
   finally{searching=false}
  }
  if(d.action==='transcribe'||d.action==='match')return {job:await start(d)}
  if(d.action==='discard'||d.action==='publish'){
   check(job&&d.job===job.id,'Refresh the current analysis.')
   if(d.action==='publish'){
    check(raw&&d.confirm===true,'Review and confirm these captions first.')
    assertCurrent()
    const v=approved(job.ids[0])
    // Shelf-only metadata must never enter the paired remote's playlist delta.
    const result=saveCaptions(dir,v,raw,state.videos.includes(v)?save:()=>save(),true)
    discard()
    return result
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
 function shutdown(){discard();return setup.shutdown()}
 return {action,text,discard,shutdown,forget:id=>{if(job?.ids.includes(id))discard()}}
}
