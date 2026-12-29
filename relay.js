import {spawn} from 'node:child_process'
import {quiet,playlist,copy,retryDelay} from './supervisor.js'

// Read complete FLV tags, including PreviousTagSize, from our FFmpeg remuxers.
function parser(accept){
 let buf=Buffer.alloc(0),header=true
 return chunk=>{
  buf=buf.length?Buffer.concat([buf,chunk]):chunk
  if(header){
   if(buf.length<13)return
   buf=buf.subarray(13);header=false
  }
  while(buf.length>=11){
   const size=15+buf.readUIntBE(1,3)
   if(buf.length<size)return
   const tag=buf.subarray(0,size)
   buf=buf.subarray(size)
   if(size>=17&&(tag[0]===8||tag[0]===9))accept(tag)
  }
 }
}
function stamp(tag,time){
 const b=Buffer.from(tag)
 b.writeUIntBE(time&0xffffff,4,3);b[7]=time>>>24
 return b
}
const header=Buffer.from('464c5601050000000900000000','hex')
const config=t=>t.subarray(13,-4)
// Compare AVC length format and SPS/PPS. RTMP remuxers can omit the
// optional high-profile extension following the parameter sets.
function avc(tag){
 const b=config(tag).subarray(3)
 if(b.length<7||b[0]!==1)return null
 let pos=6
 for(const kind of ['sps','pps']){
  const count=kind==='sps'?b[5]&31:b[pos++]
  if(!count)return null
  for(let i=0;i<count;i++){
   if(pos+2>b.length)return null
   pos+=2+b.readUInt16BE(pos)
   if(pos>b.length)return null
  }
 }
 return b.subarray(0,pos)
}
export function createRelay(dir,url,note){
 const state={source:'waiting',live:'connecting',switches:0,changed:0}
 const clients=new Map(),children=new Set(),timers=new Set()
 let active,base=0,last=-1,offset=0,stopped=false
 const vod={},live={}
 function ready(s,now){
  return s.video&&s.audio&&now-s.v<1800&&now-s.a<1800
 }
 function compatible(){
  const a=avc(vod.video),b=avc(live.video)
  return a&&b&&a.equals(b)&&
   config(vod.audio).subarray(0,2).equals(config(live.audio).subarray(0,2))
 }
 function accept(s,t){
  const video=t[0]===9,now=Date.now()
  if(t[12]===0){s[video?'video':'audio']=Buffer.from(t);return}
  if(t[12]!==1)return
  s[video?'v':'a']=now
  const key=video&&(t[11]>>4)===1
  const pts=t.readUIntBE(4,3)+t[7]*16777216
  if(key&&ready(s,now)){
   if(s===live&&vod.video&&vod.audio){
    if(!compatible()){state.live='incompatible';return}
    state.live='healthy'
   }
   if(s!==active&&(s===live?state.live==='healthy':!active||!ready(live,now)||state.live!=='healthy')){
    if(state.changed)state.switches++
    active=s;base=pts;offset=last+1
    state.source=s===live?'live':'playlist';state.changed=now
    note('Source • '+state.source)
   }
  }
  if(s!==active||pts<base||s===live&&state.live!=='healthy')return
  last=Math.max(last,offset+pts-base)
  let packet,origin
  for(const [child,c] of clients){
   if(child.stdin.destroyed)continue
   if(c.start===null){
    if(!key)continue
    c.start=last
    child.stdin.write(header)
    child.stdin.write(stamp(s.video,0));child.stdin.write(stamp(s.audio,0))
   }
   if(child.stdin.writableLength>4*1024*1024){child.kill('SIGKILL');continue}
   // Destinations that joined on the same keyframe share an immutable packet.
   if(origin!==c.start){origin=c.start;packet=stamp(t,last-origin)}
   child.stdin.write(packet)
  }
 }
 function launch(s,failures=0){
  if(stopped)return
  Object.assign(s,{a:0,v:0,audio:null,video:null})
  const input=s===vod?playlist(dir):['-rw_timeout','5000000','-i',url]
  const p=spawn('ffmpeg',[...quiet,...input,...copy,'-flvflags','no_duration_filesize','-f','flv','pipe:1'],{stdio:['ignore','pipe','ignore']})
  children.add(p)
  const started=Date.now()
  const watch=setInterval(()=>{
   if(Date.now()-(s.v||started)>8000||Date.now()-(s.a||started)>8000)p.kill('SIGKILL')
   if(s===live&&state.live==='healthy'&&!ready(live,Date.now()))state.live='stalled'
  },500)
  p.on('error',()=>note('Source worker could not start','error'))
  p.stdout.on('data',parser(t=>accept(s,t)))
  p.once('close',()=>{
   clearInterval(watch);children.delete(p)
   if(stopped)return
   s.a=s.v=0
   if(s===live)state.live='offline'
   if(active===s){active=null;state.source='waiting'}
   if(Date.now()-started>30000&&s.video)failures=0
   const timer=setTimeout(()=>{timers.delete(timer);launch(s,failures+1)},Math.min(5000,retryDelay(failures+1)))
   timers.add(timer)
  })
 }
 launch(vod);launch(live)
 return {state,subscribe(child){
  child.stdin.on('error',()=>{})
  clients.set(child,{start:null})
  return ()=>clients.delete(child)
 },stop(){
  stopped=true
  for(const t of timers)clearTimeout(t)
  for(const p of children)p.kill('SIGKILL')
  clients.clear()
 }}
}
