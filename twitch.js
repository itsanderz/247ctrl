import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {pipeline} from 'node:stream/promises'
import {dirname} from 'node:path'

export const vodLimit=100e9
export function importBudget(free,cap=vodLimit){
 if(!Number.isFinite(free)||!Number.isFinite(cap))return 0
 return Math.max(0,Math.floor(Math.min(vodLimit,cap,free-1e9)))
}

export function vodId(input){
 if(typeof input!=='string')return null
 return /^https:\/\/(?:www\.|m\.)?twitch\.tv\/videos\/([1-9]\d{0,19})\/?(?:[?#][^\s]*)?$/i.exec(input.trim())?.[1]??null
}

// Never pass the submitted URL, query parameters or a user-selected path to a child.
export async function download(id,path,job,signal,cap=vodLimit){
 if(signal.aborted)throw Error('Twitch import cancelled.')
 const free=()=>{const disk=fs.statfsSync(dirname(path));return disk.bavail*disk.bsize}
 const limit=job.limit=importBudget(free(),cap)
 if(limit<1e6)throw Error('Free up space before importing. Keep 1 GB in reserve.')
 const children=[],closed=[]
 function launch(...args){
  const child=spawn(...args)
  children.push(child)
  // A failed pipeline or spawn error can reject before the OS releases
  // the output file. Track close separately, including on the error path.
  closed.push(new Promise(resolve=>child.once('close',resolve)))
  return child
 }
 const kill=()=>{for(const p of children)if(p.exitCode===null)p.kill('SIGKILL')}
 let timedOut=false,lowSpace=false,empty=false,nextCheck=32e6
 const timeout=setTimeout(()=>{timedOut=true;kill()},24*3600*1000)
 signal.addEventListener('abort',kill,{once:true})
 try{
  // A Twitch /videos/ URL can point at a broadcast still in progress.
  // Prefer compatible renditions over HEVC, AV1, Opus and HE-AAC. The
  // registry requires AAC-LC (MPEG-4 object type 2). Keep generic AAC
  // labels and missing metadata eligible for the final FFprobe check.
  const source=launch('yt-dlp',['--ignore-config','--no-playlist','--no-cache-dir','--no-part',
   '--abort-on-unavailable-fragments','--socket-timeout','20','--retries','3',
   '--match-filters','!is_live & live_status!=?is_live & live_status!=?is_upcoming & live_status!=?post_live',
   '-f',"best[height<=1080][vcodec~=?'(?i)^(avc|h264)'][acodec~=?'(?i)^(mp4a([.]40([.]0?2)?)?|aac([_-]lc)?)$']",
   '-o','-','https://www.twitch.tv/videos/'+id],{stdio:['ignore','pipe','ignore']})
  const mux=launch('ffmpeg',['-nostdin','-loglevel','error','-protocol_whitelist','pipe','-i','pipe:0',
   '-map','0:v:0','-map','0:a:0','-c','copy','-bsf:a','aac_adtstoasc','-fs',String(limit),'-n',path],
   {stdio:['pipe','ignore','ignore']})
  const exits=children.map(p=>once(p,'close'))
  source.stdout.on('data',b=>{
   job.bytes+=b.length
   // Long downloads share a disk with other processes. Re-check as data arrives.
   if(job.bytes>=nextCheck){
    nextCheck=job.bytes+32e6
    try{if(free()<=1e9)lowSpace=true}catch{lowSpace=true}
   }
   if(job.bytes>limit||lowSpace)kill()
  })
  const [a,b]=await Promise.all([...exits,pipeline(source.stdout,mux.stdin)])
  empty=a[0]===0&&job.bytes===0
  if(empty||a[0]!==0||b[0]!==0||!fs.existsSync(path)||fs.statSync(path).size>=limit||job.bytes>limit||lowSpace||timedOut)throw Error()
 }catch(e){
  if(signal.aborted)throw Error('Twitch import cancelled.')
  if(timedOut)throw Error('Twitch import timed out after 24 hours. Retry manually.')
  if(lowSpace||job.bytes>limit||fs.existsSync(path)&&fs.statSync(path).size>=limit){
   if(lowSpace||limit<cap)throw Error('Free up disk space for this VOD and a 1 GB reserve. Then retry manually.')
   throw Error('Recording exceeds the '+limit/1e9+' GB import limit.')
  }
  if(e.code==='ENOENT')throw Error('Install yt-dlp and FFmpeg to import Twitch videos.')
  if(empty)throw Error('No completed Twitch recording was returned. Wait for processing to finish or upload your export.')
  throw Error('Could not import this VOD. Check that it is public and available, or upload your Twitch export.')
 }finally{
  clearTimeout(timeout);signal.removeEventListener('abort',kill);kill()
  await Promise.all(closed)
 }
}
