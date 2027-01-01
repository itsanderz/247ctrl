import fs from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {temporaryPlaylist,removePlaylist,reclaimPlaylists} from './playlists.mjs'
import {identity,identityKey,inspectQueue,recheckQueue,verifyQueue} from './reliability.mjs'
import {playbackDelay,withPlaybackPriority} from './archive-search.mjs'
import {conform,probeAny,parseProfile} from './conform.mjs'

export const rates=[0,2500,4500]
function profile(video,rate){
 const {width,height}=parseProfile(video.profile)
 const ratio=Math.min(1,(rate===2500?720:1080)/height)
 const even=n=>Math.max(2,2*Math.round(n*ratio/2))
 return [even(width),even(height),...video.profile.split('/').slice(2)].join('/')
}

export function renditions({dir,state,save,digestFile}){
 const folder=rate=>join(dir,'quality-'+rate)
 const key=(v,rate)=>rate+'-'+(v.digest||v.id)
 state.variants??={}
 function reclaim(note){
  for(const rate of rates.slice(1)){
   const root=folder(rate)
   try{
    if(fs.lstatSync(root,{throwIfNoEntry:false})?.isDirectory())reclaimPlaylists(root,note)
   }catch{note('Check storage permissions for prepared versions.','warning')}
  }
 }
 function find(v,rate){
  const item=state.variants[key(v,rate)]
  if(!item)return null
  try{
   if(identity(folder(rate),item).key===item.stamp&&identity(dir,v).key===item.original)return item
  }catch{}
  return null
 }
 async function prepare(rate,list=state.videos,playing=false){
  if(!rates.includes(rate)||!rate||!list.length)throw Error('Choose a quality and a saved playlist first.')
  const root=folder(rate)
  fs.mkdirSync(root,{recursive:true})
  let reused=0,created=0
  for(const v of list){
   if(v.quarantined||!v.digest)throw Error('Verify all source recordings first.')
   const found=find(v,rate)
   if(found&&await digestFile(identity(root,found).path)===found.digest){reused++;continue}
   if(playing&&found)throw Error('A playing version failed verification. Stop playback before rebuilding it.')
   const source=identity(dir,v),id=randomUUID(),out=join(root,id+'.mp4')
   if(await digestFile(source.path)!==v.digest)throw Error('A recording has changed. Verify the library.')
   const k=key(v,rate),previous=state.variants[k]
   try{
    const {after:size}=await conform(source.path,out,profile(v,rate),undefined,null,rate,v.frames)
    const info=await probeAny(out)
    if(identity(dir,v).key!==source.key||Math.abs(info.duration-v.duration)>.08||v.frames&&+info.v.nb_frames!==v.frames)throw Error('Version timing differs. Expected '+v.frames+' frames in '+v.duration+'s, got '+info.v.nb_frames+' in '+info.duration+'s. Check the original frame rate.')
    const item={id,size,digest:await digestFile(out),original:source.key,stamp:identity(root,{id,size}).key}
    state.variants[k]=item
    save()
    created++
   }catch(e){
    if(previous)state.variants[k]=previous
    else delete state.variants[k]
    fs.rmSync(out,{force:true})
    throw e
   }
   if(previous&&!playing)try{fs.unlinkSync(identity(root,previous).path)}catch{}
  }
  return {created,reused}
 }
 function render(list,rate){
  if(!rates.includes(rate))throw Error('Unsupported output quality.')
  return list.map(v=>{
   const copy=find(v,rate)
   if(!copy)throw Error('Prepare missing versions in Archive → Delivery before switching.')
   return "file '"+copy.id+".mp4'"
  }).join('\n')+'\n'
 }
 function queues(list,outputs){
  const result=new Map()
  for(const {rate} of outputs){
   if(!rate||result.has(rate))continue
   fs.writeFileSync(join(folder(rate),'queue.txt'),render(list,rate))
   result.set(rate,folder(rate))
  }
  return result
 }
 async function stage(list,readers,note,signal){
  const source=await inspectQueue(dir,list,signal,true)
  const entries=[],files=[]
  // Check one quality at a time to keep a single bound on outstanding stats.
  function copies(rate){
   return list.map((v,i)=>{
    const item=state.variants[key(v,rate)]
    if(!item||item.original!==source.keys[i])throw Error('Prepare missing versions in Archive → Delivery before switching.')
    return item
   })
  }
  function prepareFile(root,rate,verified){
   const target=join(root,'queue.txt')
   const path=temporaryPlaylist(root,'next')
   files.push({root,rate,verified,path,target,backup:temporaryPlaylist(root,'next')})
   return path
  }
  for(const [rate,reader] of readers){
   if(!rate)continue
   if(!rates.includes(rate))throw Error('Unsupported output quality.')
   const root=folder(rate),items=copies(rate)
   const verified=await inspectQueue(root,items,signal,true)
   if(items.some((v,i)=>v.stamp!==verified.keys[i]))throw Error('Prepare changed versions in Archive → Delivery before switching.')
   entries.push({rate,reader,path:prepareFile(root,rate,verified)})
  }
  const path=prepareFile(dir,0,source)
  if(readers.has(0))entries.unshift({rate:0,reader:readers.get(0),path})
  // One bounded pass across qualities. A slow file in one quality must
  // not hold up checks of all the others. Keep every distinct path.
  const probes=files.length===1?source.probes:files.flatMap(f=>f.verified.probes)
  const lifetime=new AbortController()
  let claimed=false
  function cleanup(){
   lifetime.abort()
   for(const f of files){
    if(f.created){removePlaylist(f.path,note);f.created=false}
    if(f.saved){removePlaylist(f.backup,note);f.saved=false}
   }
  }
  try{
   for(const f of files){
    signal.throwIfAborted()
    // Reserve the rollback copy now. A failed settings save can leave the
    // disk full, so rollback must not require writing a new playlist.
    await fs.promises.copyFile(f.target,f.backup,fs.constants.COPYFILE_EXCL)
    f.saved=true
    signal.throwIfAborted()
    const fd=await fs.promises.open(f.path,'wx')
    f.created=true
    try{await fd.writeFile(f.verified.text)}finally{await fd.close()}
   }
   signal.throwIfAborted()
  }catch(e){cleanup();throw e}
  function claim(){
   if(claimed||lifetime.signal.aborted)throw Error('This playlist switch is no longer available.')
   claimed=true
  }
  function commit(beforeRename,persist){
   claim()
   finalize(beforeRename,persist,false)
  }
  async function validate(cancel){
   claim()
   const check=AbortSignal.any([signal,lifetime.signal,cancel])
   await withPlaybackPriority(()=>recheckQueue(probes,check))
   // The relay must consume the result in the same turn after checking that
   // all readers are still ready. Never cache a successful scan for later.
   let valid=true
   const expiry=setImmediate(()=>{valid=false})
   return (beforeRename,persist)=>{
    check.throwIfAborted()
    if(!valid)throw Error('Playlist validation expired.')
    clearImmediate(expiry)
    valid=false
    finalize(beforeRename,persist,true)
   }
  }
  function finalize(beforeRename,persist,fresh){
   verifyQueue(dir,list,source,fresh)
   for(const f of files)if(f.rate){
    const items=copies(f.rate)
    verifyQueue(f.root,items,f.verified,fresh)
    if(items.some((v,i)=>v.stamp!==f.verified.keys[i]))throw Error('Version changed.')
   }
   beforeRename?.(source.keys)
   const applied=[]
   try{
    for(const f of files){
     fs.renameSync(f.path,f.target)
     f.created=false
     applied.push(f)
    }
    // Returning from commit authorizes *all* readers to retire the old feed.
    persist?.()
   }catch(e){
    let rollbackFailed=false
    for(const f of applied){
     f.saved=false
     try{fs.renameSync(f.backup,f.target)}catch{
      rollbackFailed=true
      note('Check playlist storage before restarting.','error')
     }
    }
    if(rollbackFailed)throw Object.assign(new Error('Playlist rollback failed.',{cause:e}),{playlistRollbackFailed:true})
    throw e
   }finally{cleanup()}
  }
  return {path,entries,cleanup,commit,validate}
 }
 // Delivery is a display read. Share one bounded scan across tabs, with a
 // fresh follow-up for requests arriving after the first lookup started.
 let running,queued
 function stats(){
  return queued??=(running??Promise.resolve()).then(startStats,startStats)
 }
 function startStats(){
  queued=null
  return running=readStats().finally(()=>{running=null})
 }
 async function readStats(){
  let delay
  while((delay=playbackDelay()))await delay
  const unique=new Map()
  for(const list of [state.videos,state.shelf||[]])for(const v of list)unique.set(v.digest||v.id,v)
  const rows=rates.slice(1).map(rate=>({rate,total:unique.size,prepared:0,bytes:0,estimate:0}))
  const videos=unique.values()
  async function lookup(root,v){
   let delay
   while((delay=playbackDelay()))await delay
   return identityKey(root,v)
  }
  async function scan(){
   for(const v of videos){
    let original
    for(const row of rows){
     row.estimate+=v.duration*(row.rate+160)*125
     const k=key(v,row.rate),item=state.variants[k]
     if(!item)continue
     try{
      if(await lookup(folder(row.rate),item)!==item.stamp)continue
      original??=await lookup(dir,v)
      if(original!==item.original||state.variants[k]!==item)continue
      row.prepared++
      row.bytes+=item.size
     }catch{} // Missing or replaced files are not prepared.
    }
   }
  }
  await Promise.all(Array.from({length:Math.min(unique.size,4)},scan))
  return rows
 }
 return {prepare,queues,stats,stage,find,reclaim}
}
