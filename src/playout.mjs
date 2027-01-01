import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {identity} from './reliability.mjs'
import {createCheckpoint} from './vault.mjs'

export const advancing=(j,now=Date.now())=>j.status==='running'&&j.updated>0&&j.updated<=now&&now-j.updated<5000

// After a backward clock step, ignore only boundaries on the old clock.
// A newer clip or source change still needs fresh progress of its own.
export function playoutGate({changed,clip},jobs,lastWrite,now=Date.now()){
 const since=Math.max(changed>now?0:changed,clip.began>now?0:clip.began)
 const ready=jobs.some(j=>advancing(j,now)&&j.updated>=since)
 return {ready,due:ready&&(now<lastWrite||now-lastWrite>=10000)}
}

// A bookmark is never a playback instruction. Only an already authorized
// workflow can read it, after destination checks and media validation.
export function bookmark(dir,pilot,list,fps,note,verifiedKeys,disk=createCheckpoint(dir+'/playhead.json','playhead')){
 const file=dir+'/playhead.json'
 const signature=createHash('sha256').update(JSON.stringify([
  pilot.session,pilot.recipe,pilot.outputs,fps,
  list.map((v,i)=>[v.id,v.digest,v.frames,v.duration,verifiedKeys?.[i]??identity(dir,v).key])
 ])).digest('hex')
 let last='',lastAt=0,warned=false
 function restore(now=Date.now()){
  if(!disk.latest&&!fs.existsSync(file))return
  try{
   const saved=JSON.parse(disk.latest||fs.readFileSync(file,'utf8'))
   const {index,frame,at}=saved
   const v=Number.isSafeInteger(index)&&list[index]
   if(signature===saved.signature&&Number.isSafeInteger(at)&&at<=now&&now-at<=8*86400000&&
      v&&Number.isSafeInteger(frame)&&frame>=0&&frame<(v.frames||Math.round(v.duration*fps))){
    return {index,frame}
   }
  }catch{}
  note('Saved position expired or no longer matches this queue. Starting at the beginning.','warning')
 }
 async function write(clip,at=Date.now()){
  const index=clip?.position-1,frame=clip?.keyframe
  if(!list[index]||!Number.isSafeInteger(frame))return
  // A short loop may always report the same keyframe. Refresh it daily
  // and after a backward clock adjustment so an active position stays valid.
  if(last===index+'/'+frame&&at>=lastAt&&at-lastAt<86400000)return
  last=index+'/'+frame
  lastAt=at
  const saved=await disk.write(JSON.stringify({signature,index,frame,at}))
  if(saved===false){
   if(lastAt===at)last=''
   if(!warned)note('Position could not be saved. Check free space.','warning')
   warned=true
  }else if(saved)warned=false
 }
 return {restore,write}
}

export const recordingKey=v=>v.digest||v.id
export function rotation(videos){
 const entries=new Map()
 for(const v of videos){
  const key=recordingKey(v)
  const found=entries.get(key)
  if(!found)entries.set(key,{video:v,at:v.lastAiredAt||0})
  else found.at=Math.max(found.at,v.lastAiredAt||0)
 }
 return [...entries.values()].sort((a,b)=>a.at-b.at).map(x=>x.video)
}
