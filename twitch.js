import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {pipeline} from 'node:stream/promises'

export function vodId(input){
 if(typeof input!=='string')return null
 return /^https:\/\/(?:www\.|m\.)?twitch\.tv\/videos\/([1-9]\d{0,19})\/?(?:[?#][^\s]*)?$/i.exec(input.trim())?.[1]??null
}

// Never pass the submitted URL, query parameters or a user-selected path to a child.
export async function download(id,path,job,signal,cap=100e9){
 const disk=fs.statfsSync(path.slice(0,path.lastIndexOf('/'))||'.')
 const limit=Math.min(cap,Math.floor(disk.bavail*disk.bsize-1e9))
 if(limit<1e6)throw Error('Free up space before importing. Keep 1 GB in reserve.')
 const children=[]
 const kill=()=>{for(const p of children)if(p.exitCode===null)p.kill('SIGKILL')}
 const timeout=setTimeout(kill,24*3600*1000)
 signal.addEventListener('abort',kill,{once:true})
 try{
  const source=spawn('yt-dlp',['--ignore-config','--no-playlist','--no-cache-dir','--no-part',
   '--abort-on-unavailable-fragments','--socket-timeout','20','--retries','3','-f','best[height<=1080]',
   '-o','-','https://www.twitch.tv/videos/'+id],{stdio:['ignore','pipe','ignore']})
  children.push(source)
  const mux=spawn('ffmpeg',['-nostdin','-loglevel','error','-protocol_whitelist','pipe','-i','pipe:0',
   '-map','0:v:0','-map','0:a:0','-c','copy','-bsf:a','aac_adtstoasc','-fs',String(limit),'-n',path],
   {stdio:['pipe','ignore','ignore']})
  children.push(mux)
  const exits=children.map(p=>once(p,'close'))
  source.stdout.on('data',b=>{job.bytes+=b.length;if(job.bytes>limit)kill()})
  const [a,b]=await Promise.all([...exits,pipeline(source.stdout,mux.stdin)])
  if(a[0]!==0||b[0]!==0||!fs.existsSync(path)||fs.statSync(path).size>=limit)throw Error()
 }catch(e){
  if(signal.aborted)throw Error('Twitch import cancelled.')
  if(job.bytes>limit||fs.existsSync(path)&&fs.statSync(path).size>=limit)throw Error('Recording exceeds the available space or import limit.')
  if(e.code==='ENOENT')throw Error('Install yt-dlp and FFmpeg to import Twitch videos.')
  throw Error('Could not import this VOD. Check that it is public and available, or upload your Twitch export.')
 }finally{
  clearTimeout(timeout);signal.removeEventListener('abort',kill);kill()
 }
}
