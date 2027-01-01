import {createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import fs from 'node:fs'
const run=promisify(execFile)
const input=['-v','error','-protocol_whitelist','file','-f','mov']
const requireThat=(pass,text)=>{if(!pass)throw Error(text)}
async function keys(file,time){
 const {stdout}=await run('ffprobe',[...input,'-select_streams','v:0','-read_intervals',time+'%+32','-show_packets','-show_data_hash','sha256','-show_entries','packet=pts_time,flags,data_hash','-of','json',file],{timeout:30000,maxBuffer:4*1024*1024})
 return JSON.parse(stdout).packets.filter(p=>p.flags.includes('K')&&Number.isFinite(+p.pts_time))
}
export async function trimPlan(file,v,start,end){
 requireThat(Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end<=v.duration+.01&&end-start>=.1,'Choose a range within the video.')
 const [,,n,d]=v.profile.split('/'),fps=n/d
 const first=(await keys(file,start)).find(p=>+p.pts_time>=start-.00001)
 const eof=end>=v.duration-.001
 const last=eof?null:(await keys(file,end)).filter(p=>+p.pts_time<=end+.00001).at(-1)
 const from=Number(first?.pts_time),to=eof?v.duration:Number(last?.pts_time)
 requireThat(first?.data_hash&&to-from>=.1&&fps>0&&Number.isFinite(fps),'No complete keyframe interval fits. Choose a wider range.')
 return {from,to,hash:first.data_hash,frames:eof?null:Math.round((to-from)*fps)}
}
export async function cut(file,out,plan,limit){
 const {from,to,hash,frames}=plan
 requireThat(limit>1e6,'Keep at least 1 GB free for the new clip.')
 // Map only the two original streams. Verify the actual starting packet
 // after seeking, since a demuxer can select an earlier keyframe.
 await run('ffmpeg',['-nostdin','-n','-xerror',...input,'-ss',String(from),'-i',file,
  '-map','0:v:0','-map','0:a:0','-map_metadata','-1','-map_chapters','-1','-c','copy',
  ...(frames?['-frames:v',String(frames),'-t',String(to-from)]:[]),'-fs',String(limit),out],
 {timeout:3600000,killSignal:'SIGKILL'})
 requireThat(fs.statSync(out).size<limit,'Clip reached the storage limit.')
 const {stdout}=await run('ffprobe',[...input,'-show_streams','-show_entries','stream=nb_frames,duration,codec_type','-of','json',out],{timeout:30000})
 const [video,audio]=JSON.parse(stdout).streams
 requireThat(video&&audio&&(!frames||Number(video.nb_frames)===frames)&&
  Math.abs(video.duration-(to-from))<.12&&Math.abs(audio.duration-video.duration)<.15&&
  (await keys(out,0))[0]?.data_hash===hash,'The cut could not be verified. Try different boundaries.')
}

// Only fixed event names and one-based output numbers cross the notification boundary.
export function incidents(emit){
 const open=new Set()
 return (jobs,relay,now=Date.now())=>{
  const active=new Set()
  for(const [i,j] of jobs.entries()){
   const key='Output '+(i+1)
   if(j.status==='retrying'||j.status==='failed'||j.outageAt||j.status==='running'&&now-j.updated>10000||j.degraded||j.issues?.length||j.needsCheck||j.awaitingReceiver)active.add(key)
  }
  if(relay&&['stalled','offline','incompatible'].includes(relay.live)||relay?.quality?.holding)active.add('Live input')
  if(['stalled','offline'].includes(relay?.backup))active.add('Playlist reader')
  for(const key of active)if(!open.has(key)){open.add(key);emit(key,false)}
  for(const key of open)if(!active.has(key)){open.delete(key);emit(key,true)}
 }
}
export async function deliver(url,content,send=fetch){
 const endpoint=new URL(url)
 if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password)throw Error('Use an HTTPS webhook.')
 const response=await send(endpoint,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({content}),signal:AbortSignal.timeout(5000)})
 await response.body?.cancel()
 if(!response.ok){
  const retry=response.headers?.get('retry-after')
  const delay=retry?(Number.isFinite(+retry)?1000*Number(retry):Date.parse(retry)-Date.now()):0
  throw Object.assign(Error('Delivery failed.'),{delay:Math.min(3600000,delay||0),
   permanent:response.status<500&&![408,425,429].includes(response.status)})
 }
}

// One writer and one request in flight. Persist only fixed incident messages.
// A changed endpoint must never receive the previous operator's backlog.
export function outbox(dir,endpoint,note,send=deliver,now=Date.now){
 const file=dir+'/alerts.json',target=createHash('sha256').update(endpoint).digest('hex')
 let items=[],sending=false
 try{
  const saved=JSON.parse(fs.readFileSync(file))
  if(saved.target===target&&Array.isArray(saved.items))items=saved.items
 }catch(e){if(e.code!=='ENOENT')note('Could not restore alerts. Check disk.','warning')}
 function persist(){
  try{
   fs.writeFileSync(file+'.tmp',JSON.stringify({target,items}),{mode:0o600,flush:true})
   fs.renameSync(file+'.tmp',file)
  }catch{note('Alerts in memory only. Check free space.','warning')}
 }
 async function tick(){
  const item=items[0]
  if(!item||sending||item.due>now())return
  sending=true
  try{await send(endpoint,item.content);items.shift()}
  catch(e){
   if(++item.tries>=7||e?.permanent){
    items.shift()
    note('Webhook delivery failed. Check your endpoint and Activity.','warning')
   }else{
    item.due=now()+Math.max(e?.delay||0,5000*3**(item.tries-1))
    if(item.tries===1)note('Webhook unavailable. Retrying automatically.','warning')
   }
  }finally{persist();sending=false}
 }
 return {tick,get count(){return items.length},push(content){
  if(items.length>=100){note('Alert queue full. Check Activity.','warning');return}
  items.push({content,tries:0,due:now()});persist();void tick()
 }}
}
