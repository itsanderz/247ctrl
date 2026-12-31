import fs from 'node:fs'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {temporaryPlaylist,removePlaylist} from './playlists.mjs'
import {identity} from './reliability.mjs'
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
 function stage(list,readers,original,note){
  const entries=[]
  const cleanup=()=>{for(const e of entries)if(e.rate)removePlaylist(e.path,note)}
  try{
   for(const [rate,reader] of readers){
    if(!rate){entries.push({rate,reader,path:original});continue}
    const content=render(list,rate),path=temporaryPlaylist(folder(rate),'next')
    const target=join(folder(rate),'queue.txt')
    const old=fs.readFileSync(target)
    fs.writeFileSync(path,content,{flag:'wx'})
    entries.push({rate,reader,path,content,target,old})
   }
  }catch(e){cleanup();throw e}
  function commit(){
   const applied=[]
   try{
    for(const e of entries)if(e.rate){
     if(render(list,e.rate)!==e.content)throw Error('Version changed.')
     fs.renameSync(e.path,e.target)
     applied.push(e)
    }
    fs.renameSync(original,join(dir,'queue.txt'))
   }catch(e){
    for(const item of applied)try{fs.writeFileSync(item.target,item.old)}catch{note('Check version storage before restarting.','error')}
    throw e
   }
  }
  return {entries,cleanup,commit}
 }
 function stats(){
  return rates.slice(1).map(rate=>{
   const unique=[...new Map([...state.videos,...(state.shelf||[])].map(v=>[key(v,rate),v])).values()]
   const ready=unique.map(v=>find(v,rate)).filter(Boolean)
   return {rate,total:unique.length,prepared:ready.length,bytes:ready.reduce((s,x)=>s+x.size,0),
    estimate:unique.reduce((s,v)=>s+v.duration*(rate+160)*125,0)}
  })
 }
 return {prepare,queues,stats,stage,find}
}
