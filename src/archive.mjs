import fs from 'node:fs'
import {randomUUID} from 'node:crypto'
import {join,basename} from 'node:path'
import {conform,needsConform,probeAny} from './conform.mjs'
import {detectDeadAir} from './analyze.mjs'
import {allowedRoots,resolveSafeLibraryFile} from './library.mjs'
import {identity} from './reliability.mjs'
import {validAirDate} from './platforms.mjs'

const requireThat=(ok,msg)=>{if(!ok)throw Error(msg)}
const label=value=>String(value||'').trim().slice(0,140)
const safeError=e=>e.code||e instanceof SyntaxError?'Check the source, FFmpeg and available space.':e.message
export function keepRanges(raw,duration){
 requireThat(Array.isArray(raw)&&raw.length>0&&raw.length<=64,'Keep between 1 and 64 sections.')
 let previous=0
 return raw.map(({start,end})=>{
  requireThat(Number.isFinite(start)&&Number.isFinite(end)&&start>=previous&&end-start>=0.1&&end<=duration+0.001,'Use ordered, non-overlapping ranges inside this recording.')
  previous=end
  return {start,end}
 })
}

// These objects never enter state.videos, the public guide, manifests or the
// remote. Only approval can create a normal playlist entry.
export function createArchive({state,dir,save,digestFile,diskFree,register,fetchVods,ingest,note,isLive}){
 state.inbox??=[]
 state.discovered??=[]
 const file=id=>join(dir,id+'.mp4')
 const available=()=>Math.max(0,(diskFree()||0)-1e9)
 const target=()=>state.videos[0]?.profile||state.shelf?.[0]?.profile||null
 const known=id=>[state.videos,state.inbox,state.shelf||[]].some(list=>list.some(v=>v.twitchId===id))
 const find=id=>state.inbox.find(v=>v.id===id)
 function commit(key,value){
  const old=state[key]
  state[key]=value
  try{save()}catch(e){state[key]=old;throw e}
 }
 const change=(v,fields)=>commit('inbox',state.inbox.map(x=>x===v?{...x,...fields}:x))
 function media(id){
  const v=find(id)||state.inbox.find(x=>x.edit?.id===id)?.edit
  requireThat(v,'Recording unavailable.')
  return identity(dir,v).path
 }
 async function stage({id,name,source,digest,twitchId,airDate}){
  const path=file(id),size=fs.statSync(path).size
  requireThat(size>0&&size<=100e9,'Use a recording up to 100 GB.')
  const info=await probeAny(path)
  const v={id,name:label(name)||'Recording',source,digest:digest||await digestFile(path),
   duration:info.duration,size,profile:info.profile,compatible:info.compatible,at:Date.now(),
   ...(twitchId?{twitchId}:{}),...(validAirDate(airDate)?{airDate}:{})}
  commit('inbox',[v,...state.inbox])
  return id
 }
 async function batch({root,files}){
  requireThat(Number.isInteger(root)&&root>=0,'Choose a configured folder.')
  const folder=allowedRoots()[root]
  requireThat(folder&&Array.isArray(files)&&files.length&&files.length<=120,'Choose up to 120 recordings in one folder.')
  const paths=[...new Set(files.map(f=>resolveSafeLibraryFile(folder,f)))]
  const bytes=paths.reduce((s,p)=>s+fs.statSync(p).size,0)
  requireThat(available()>=bytes,'Not enough room for the selected copies and 1 GB reserve.')
  const results=[]
  for(const path of paths){
   const id=randomUUID(),name=basename(path)
   try{
    const before=fs.statSync(path)
    requireThat(before.size<=available()&&before.size<=100e9,'Insufficient space or file too large.')
    await fs.promises.copyFile(path,file(id),fs.constants.COPYFILE_EXCL)
    const after=fs.statSync(path)
    requireThat(before.size===after.size&&before.mtimeMs===after.mtimeMs,'Recording changed during copy.')
    results.push({name,id:await stage({id,name,source:'Folder'})})
   }catch(e){
    fs.rmSync(file(id),{force:true})
    results.push({name,error:safeError(e)})
   }
  }
  return {results}
 }
 async function scan(v,seconds=15){
  const source=identity(dir,v)
  requireThat(Number.isFinite(seconds)&&seconds>=1&&seconds<=300,'Choose 1–300 seconds.')
  const {suggestions}=await detectDeadAir(source.path,{totalDuration:v.duration,minDuration:seconds})
  requireThat(identity(dir,v).key===source.key,'Recording changed during analysis.')
  change(v,{suggestions:suggestions.slice(0,200),more:suggestions.length>200})
 }
 async function prepare(v,d){
  const source=identity(dir,v),id=randomUUID(),out=file(id)
  const keeps=keepRanges(d.keeps,v.duration)
  const full=keeps.length===1&&keeps[0].start===0&&keeps[0].end===v.duration
  const name=label(d.name),airDate=d.airDate||''
  requireThat(name&&(!airDate||validAirDate(airDate)),'Choose a title and a valid original date or leave the date blank.')
  requireThat(await digestFile(source.path)===v.digest,'Original changed. Import a fresh copy.')
  const copy=full&&d.normalize!==true&&!needsConform(v,target())
  try{
   if(!copy)await conform(source.path,out,target(),undefined,keeps)
   const path=copy?source.path:out
   const info=await probeAny(path)
   const expected=keeps.reduce((s,k)=>s+k.end-k.start,0)
   requireThat(!needsConform(info,target())&&Math.abs(info.duration-expected)<0.25,'Edited playback failed verification. Adjust the sections.')
   const edit={id:copy?v.id:id,size:fs.statSync(path).size,digest:copy?v.digest:await digestFile(path),
    encoder:info.v.extradata_hash&&info.a.extradata_hash?info.v.extradata_hash+info.a.extradata_hash:undefined,
    name,airDate,game:label(d.game),gameId:validGame(d.gameId),duration:info.duration,keeps,token:randomUUID()}
   requireThat(identity(dir,v).key===source.key,'Original changed. Review a fresh copy.')
   change(v,{edit})
  }catch(e){fs.rmSync(out,{force:true});throw e}
  if(v.edit&&v.edit.id!==v.id)fs.rmSync(file(v.edit.id),{force:true})
 }
 async function approve(v,d){
  const edit=v.edit
  requireThat(edit&&edit.token===d.token&&d.authorized===true,'Review this version and confirm permission before approval.')
  const source=identity(dir,edit),id=randomUUID(),out=file(id)
  requireThat(await digestFile(source.path)===edit.digest&&identity(dir,edit).key===source.key,'Preview changed. Prepare it again.')
  requireThat(!state.switchPlan,'Wait for the scheduled switch before approving.')
  try{
   await fs.promises.link(source.path,out)
   await register(id,edit.name,out,v.twitchId,edit.digest,edit.airDate,{source:v.source,game:edit.game,gameId:edit.gameId,archiveId:v.id})
  }catch(e){fs.rmSync(out,{force:true});throw e}
  return {id}
 }
 function view(){
  const seen=new Set([...state.inbox,...state.videos,...(state.shelf||[])].map(v=>v.twitchId).filter(Boolean))
  return {available:available(),watch:state.archiveWatch,discovered:state.discovered.map(x=>({...x,status:seen.has(x.id)?'Saved':x.status})),
   inbox:state.inbox.map(({digest,profile,compatible,edit,...v})=>({...v,needsConversion:needsConform({profile,compatible},target()),
    ...(edit?{edit:{encoderMismatch:!!(edit.encoder&&state.videos[0]?.encoder&&edit.encoder!==state.videos[0].encoder),id:edit.id,name:edit.name,duration:edit.duration,size:edit.size,token:edit.token,keeps:edit.keeps,airDate:edit.airDate,game:edit.game,gameId:edit.gameId}}:{})}))}
 }
 async function discover(login,owner){
  const {videos,user}=await fetchVods(login)
  requireThat((!owner||owner===user.id)&&user.login.toLowerCase()===login.toLowerCase(),'Twitch channel changed. Check the login.')
  const existing=new Map(state.discovered.map(x=>[x.id,x]))
  for(const x of existing.values())if(x.login===user.login)existing.set(x.id,{...x,present:false})
  for(const v of videos){
   const old=existing.get(v.id)
   existing.set(v.id,{id:v.id,login:user.login,title:label(v.title),airDate:v.airDate,duration:v.duration,
    created:Date.parse(v.createdAt)||null,present:true,firstSeen:old?.firstSeen||Date.now(),seen:Date.now(),status:old?.status||'Available'})
  }
  commit('discovered',[...existing.values()].sort((a,b)=>b.seen-a.seen).slice(0,2000))
  return user.id
 }
 async function pull(row,auto){
  requireThat(row&&!known(row.id),'Choose an unsaved recording.')
  row.status='Interrupted'
  save()
  const result=await ingest(row.id,row.airDate,row.title)
  row.status=result?.added?'Saved':'Retry manually'
  save()
  if(!auto)requireThat(result?.added,'Import failed. Check availability or supply an original from your files.')
  if(auto&&result?.added){
   const v=state.inbox.find(x=>x.twitchId===row.id)
   if(v)try{await scan(v)}catch{note('Archive saved. Retry break detection in the inbox.','warning')}
  }
 }
 async function action(d){
  if(d.action==='prepareBatch'){
   requireThat(Array.isArray(d.ids)&&d.ids.length&&d.ids.length<=120,'Choose up to 120 recordings.')
   const results=[]
   for(const id of new Set(d.ids)){
    const v=find(id)
    if(!v||v.hidden||v.edit||v.approved)continue
    try{
     await scan(v)
     const latest=find(id)
     if(!latest.suggestions.length)await prepare(latest,{name:v.name,airDate:v.airDate,keeps:[{start:0,end:v.duration}]})
     results.push({id,review:!!latest.suggestions.length})
    }catch(e){results.push({id,error:safeError(e)})}
   }
   return {results}
  }
  if(d.action==='batch')return batch(d)
  if(d.action==='watch'){
   if(!d.login){commit('archiveWatch',null);return}
   requireThat(d.authorized===true&&/^[a-z0-9_]{1,25}$/.test(d.login),'Confirm permission and enter a Twitch login.')
   const owner=await discover(d.login)
   // Remember the initial page. Only later discoveries are eligible for unattended import.
   commit('archiveWatch',{login:d.login,owner,since:Date.now(),due:Date.now()+900000})
   return
  }
  if(d.action==='discover'){await discover(d.login);return}
  if(d.action==='pull'){
   requireThat(d.authorized===true,'Confirm permission to import.')
   return pull(state.discovered.find(x=>x.id===d.id),false)
  }
  const v=find(d.id)
  requireThat(v,'Choose an archived recording.')
  if(d.action==='hide'){change(v,{hidden:!v.hidden});return}
  requireThat(!v.approved,'Already approved. The original stays in the archive.')
  if(d.action==='scan')return scan(v,d.seconds)
  if(d.action==='prepare')return prepare(v,d)
  if(d.action==='approve')return approve(v,d)
  throw Error('Unknown archive action.')
 }
 async function tick(){
  const w=state.archiveWatch
  if(!w||Date.now()<w.due)return
  w.due=Date.now()+900000
  if(await isLive?.(w.login)||w!==state.archiveWatch)return
  await discover(w.login,w.owner)
  const candidates=state.discovered.filter(x=>x.login===w.login&&x.present&&x.status==='Available'&&x.firstSeen>w.since&&x.created>=w.since&&!known(x.id))
  for(const row of candidates.reverse()){
   if(w!==state.archiveWatch)break
   if(available()<10e9){note('Automatic import paused. Keep 10 GB available after reserve.','warning');break}
   await pull(row,true)
  }
 }
 return {stage,view,media,action,tick,known,find}
}

function validGame(value){
 if(!value)return ''
 requireThat(typeof value==='string'&&/^\d{1,16}$/.test(value),'Enter a numeric Twitch game ID or leave it blank.')
 return value
}
