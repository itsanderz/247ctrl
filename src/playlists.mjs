import {randomUUID} from 'node:crypto'
import {closeSync,openSync,readdirSync,readSync,unlink} from 'node:fs'
import {join} from 'node:path'
import {parseProfile} from './conform.mjs'

// Direct publishers restart their own concat reader on retry. Index the
// committed order once, including separate occurrences of repeated clips.
export function createPlayoutClock(videos){
 const count=videos.length
 const frames=new Float64Array(count+1),times=new Float64Array(count+1)
 const fps=parseProfile(videos[0]?.profile)?.fps
 for(let i=0;i<count;i++){
  const clip=videos[i],us=Math.round(clip.duration*1e6)
  if(!(us>0)||!Number.isSafeInteger(times[i]+us))return ()=>null
  times[i+1]=times[i]+us
  const n=clip.frames||Math.max(1,Math.round(clip.duration*fps))
  frames[i+1]=n>0&&Number.isSafeInteger(n)?frames[i]+n:NaN
 }
 return (jobs,now=Date.now())=>{
  let position=0,earliest=Infinity,latest=-Infinity,updated=0,remainingMs
  for(const job of jobs){
   if(job.status!=='running'||!(job.updated>0&&job.updated<=now&&now-job.updated<5000))continue
   // Once frame counters appear, supervisor stops advancing outputUs.
   const byFrame=job.frame>0,progress=byFrame?job.frame:job.outputUs
   const ends=byFrame?frames:times,total=ends[count]
   if(!(progress>0&&Number.isSafeInteger(progress)&&total>0&&Number.isSafeInteger(total)))continue
   // Frame N belongs to the clip ending at N. A timestamp at a cut
   // already belongs to the next clip.
   const offset=(byFrame?progress-1:progress)%total
   let lo=1,hi=count
   while(lo<hi){
    const mid=Math.floor((lo+hi)/2)
    if(ends[mid]<=offset)lo=mid+1
    else hi=mid
   }
   if(position&&position!==lo)return null
   position=lo
   const us=byFrame?(frames[lo]-offset-1)*(times[lo]-times[lo-1])/(frames[lo]-frames[lo-1]):times[lo]-offset
   const ms=Math.ceil(us/1000)
   // Allow two normal FFmpeg progress intervals of reporting skew. Wider
   // disagreement could announce the wrong timed cue after a reconnect.
   earliest=Math.min(earliest,ms)
   latest=Math.max(latest,ms)
   if(latest-earliest>1000)return null
   if(job.updated>updated){updated=job.updated;remainingMs=ms}
  }
  return position?{position,remainingMs}:null
 }
}

// Keep concat lists beside the clips so FFmpeg resolves relative filenames.
export function temporaryPlaylist(dir,kind){
 return join(dir,kind+'-'+process.pid+'-'+randomUUID()+'.txt')
}

export function removePlaylist(file,note,attempt=0){
 unlink(file,error=>{
  if(!error||error.code==='ENOENT')return
  // An orphaned FFmpeg process can hold its Windows handle until its pipe closes.
  if(attempt<6&&['EBUSY','EPERM','EACCES'].includes(error.code)){
   setTimeout(()=>removePlaylist(file,note,attempt+1),100*2**attempt).unref()
   return
  }
  note('Could not remove a temporary playlist. Check storage permissions.','warning')
 })
}

const temporary=/^(reader|next-reader|next)-(?:([1-9]\d{0,9})-)?[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.txt$/

export function isLegacyPending(name){
 const match=temporary.exec(name)
 return match?.[1]==='next'&&!match[2]
}

// Legacy Windows copies had no owner. Check the first generated concat
// entry without reading an entire file on the strength of its name alone.
function legacyReader(file){
 try{
  const fd=openSync(file,'r')
  try{
   const line=Buffer.alloc(48)
   return readSync(fd,line)===line.length&&/^file '[a-f0-9-]{36}\.mp4'\n$/.test(line.toString())
  }finally{closeSync(fd)}
 }catch{return false}
}

// Call once after binding, before any new readers or scheduled switches exist.
// Take a fixed list of names so retries can never sweep newly created files.
export function reclaimPlaylists(dir,note){
 let entries
 try{entries=readdirSync(dir,{withFileTypes:true})}
 catch{return note('Could not check for temporary playlists. Check storage permissions.','warning')}
 for(const entry of entries){
  if(!entry.isFile())continue
  const match=temporary.exec(entry.name)
  if(!match)continue
  const [,kind,owner]=match
  const file=join(dir,entry.name)
  if(!owner){
   // An untagged next-UUID.txt could still be awaiting a scheduled rename.
   if(kind==='next'||!legacyReader(file))continue
  }else if(Number(owner)!==process.pid){
   // Signal zero only checks existence. Leave inaccessible owners alone.
   try{process.kill(Number(owner),0);continue}
   catch(error){if(error.code!=='ESRCH')continue}
  }
  removePlaylist(file,note)
 }
}
