import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {pipeline} from 'node:stream/promises'

export function vodId(input){
 if(typeof input!=='string')return null
 return /^https:\/\/(?:www\.|m\.)?twitch\.tv\/videos\/([1-9]\d{0,19})\/?(?:[?#][^\s]*)?$/i.exec(input.trim())?.[1]??null
}

// Never pass the submitted URL, query parameters or a user-selected path to a child.
export async function download(id,path,job,signal){
 const children=[]
 const kill=()=>{for(const p of children)if(p.exitCode===null)p.kill('SIGKILL')}
 const timeout=setTimeout(kill,6*3600*1000)
 signal.addEventListener('abort',kill,{once:true})
 try{
  const source=spawn('yt-dlp',['--ignore-config','--no-playlist','--no-cache-dir','--no-part',
   '--abort-on-unavailable-fragments','--socket-timeout','20','--retries','3','-f','best[height<=1080]',
   '-o','-','https://www.twitch.tv/videos/'+id],{stdio:['ignore','pipe','ignore']})
  children.push(source)
  const mux=spawn('ffmpeg',['-nostdin','-loglevel','error','-protocol_whitelist','pipe','-i','pipe:0',
   '-map','0:v:0','-map','0:a:0','-c','copy','-bsf:a','aac_adtstoasc','-fs','10000000000','-n',path],
   {stdio:['pipe','ignore','ignore']})
  children.push(mux)
  const exits=children.map(p=>once(p,'close'))
  source.stdout.on('data',b=>{job.bytes+=b.length;if(job.bytes>10e9)kill()})
  const [a,b]=await Promise.all([...exits,pipeline(source.stdout,mux.stdin)])
  if(a[0]!==0||b[0]!==0||!fs.existsSync(path))throw Error()
 }catch(e){
  if(signal.aborted)throw Error('Twitch import cancelled.')
  if(job.bytes>10e9)throw Error('VOD exceeds the 10 GB import limit.')
  if(e.code==='ENOENT')throw Error('Install yt-dlp and FFmpeg to import Twitch videos.')
  throw Error('Could not import this VOD. Check that it is public and available, or upload your Twitch export.')
 }finally{
  clearTimeout(timeout);signal.removeEventListener('abort',kill);kill()
 }
}
