import {guard} from './continuity.mjs'
import {spawn} from 'node:child_process'
import {quiet,playlist,copy,retryDelay} from './supervisor.js'

// Read complete FLV tags, including PreviousTagSize, from our FFmpeg remuxers.
export function parser(accept){
 // Contiguous tags are views. A split tag gets exactly one payload allocation.
 const prefix=Buffer.allocUnsafe(11)
 let skip=13,used=0,partial
 return chunk=>{
  let pos=Math.min(skip,chunk.length)
  skip-=pos
  while(pos<chunk.length){
   if(!partial){
    if(!used&&chunk.length-pos>=11){
     const size=15+chunk.readUIntBE(pos+1,3)
     if(chunk.length-pos>=size){
      const tag=chunk.subarray(pos,pos+size)
      pos+=size
      if(size>=17&&(tag[0]===8||tag[0]===9))accept(tag)
      continue
     }
    }
    const n=Math.min(11-used,chunk.length-pos)
    chunk.copy(prefix,used,pos,pos+n)
    used+=n;pos+=n
    if(used<11)return
    partial=Buffer.allocUnsafe(15+prefix.readUIntBE(1,3))
    prefix.copy(partial)
   }
   const n=Math.min(partial.length-used,chunk.length-pos)
   chunk.copy(partial,used,pos,pos+n)
   used+=n;pos+=n
   if(used===partial.length){
    const tag=partial
    partial=null;used=0
    if(tag.length>=17&&(tag[0]===8||tag[0]===9))accept(tag)
   }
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
export function unwrap(raw,clock){
 const wrap=2**32
 return raw+Math.max(0,Math.round((clock-raw)/wrap))*wrap
}
export function createRelay(dir,url,note,policy=[],fps=0){
 const state={source:'waiting',live:url?'connecting':'inactive',backup:'warming',switches:0,changed:0}
 const detector=url&&policy.length?guard(policy,state,note):null
 const clients=new Map(),children=new Set(),timers=new Set()
 let active,base=0,last=-1,offset=0,stopped=false
 let videoEnd=0,audioEnd=0,pace=true
 const frameMs=fps>0?1000/fps:40
 let vod={},pending
 const live={}
 // Warm an isolated reader. Only publish after both tracks and a compatible
 // keyframe arrive. The old reader remains the recovery path until commit.
 function replace(path,commit,done){
  if(stopped||pending||state.backup!=='ready')throw Error('Wait for the current playlist to be ready.')
  const candidate={}
  state.update='checking'
  pending={candidate,commit,done,deadline:setTimeout(()=>reject(candidate),15000)}
  launch(candidate,0,path)
 }
 function retire(s){
  s.retired=true
  s.proc?.kill('SIGKILL')
 }
 function reject(s){
  if(pending?.candidate!==s)return
  const task=pending
  pending=null;clearTimeout(task.deadline);retire(s)
  state.update='rejected'
  task.done(false)
 }
 function activate(s){
  const task=pending
  const a=vod.video&&avc(vod.video),b=avc(s.video)
  if(!a||!b||!a.equals(b)||!vod.audio||!config(vod.audio).equals(config(s.audio)))return reject(s)
  try{task.commit()}catch{return reject(s)}
  clearTimeout(task.deadline);pending=null
  retire(vod)
  if(active===vod)active=null
  vod=s;state.update='applied'
  task.done(true)
 }

 function ready(s,now){
  return s.video&&s.audio&&now-s.v<1800&&now-s.a<1800
 }
 function compatible(){
  const a=avc(vod.video),b=avc(live.video)
  // Accept AAC-LC with explicit mono/stereo channel configuration.
  const ac=config(live.audio)
  return ac.length>=2&&(ac[0]>>3)===2&&[1,2].includes((ac[1]>>3)&15)&&a&&b&&a.equals(b)&&
   config(vod.audio).subarray(0,2).equals(config(live.audio).subarray(0,2))
 }
 function accept(s,t){
  if(stopped||s.retired)return
  const video=t[0]===9,now=Date.now()
  if(t[12]===0){
   const field=video?'video':'audio'
   if(s===live&&s[field]&&!config(s[field]).equals(config(t)))state.live='checking'
   s[field]=Buffer.from(t)
   if(!video)s.audioMs=1024000/((((t[13]&7)<<1)|(t[14]>>7))===4?44100:48000)
   return
  }
  if(t[12]!==1)return
  s[video?'v':'a']=now
  const key=video&&(t[11]>>4)===1
  // A first keyframe often precedes the first AAC packet. Retain that
  // short prefix rather than losing a GOP or waiting an entire long clip.
  if(s!==live&&s!==active&&(s.prefix||key&&!s.a)){
   s.prefix??=[]
   if(!s.a){
    s.bytes=(s.bytes||0)+t.length
    if(s.bytes>4*1024*1024){s.prefix=null;s.bytes=0;return}
    s.prefix.push(t)
    return
   }
   const prefix=s.prefix;s.prefix=null;s.bytes=0
   for(const packet of prefix)accept(s,packet)
   if(s.retired)return
  }
  const raw=t.readUIntBE(4,3)+t[7]*16777216
  // Unwrap 32-bit FLV milliseconds across the ~49.7 day boundary.
  const pts=unwrap(raw,s.clock)
  s.clock=Math.max(s.clock,pts)
  if(s===pending?.candidate){
   if(!key||!ready(s,now))return
   activate(s)
   if(s!==vod)return
  }
  if(s===live&&detector&&s.video&&s.audio)
   detector.write(t,key?()=>[header,s.video,s.audio]:null)
  // FLV packet time is DTS. The decoder can still hold B-frames whose
  // presentation time leads the last DTS by several frame intervals.
  const composition=video&&t.length>=20?t.readIntBE(13,3):0
  if(key&&ready(s,now)){
   if(s===vod)state.backup='ready'
   if(s===live&&vod.video&&vod.audio){
    if(!compatible()){
     if(state.live!=='incompatible')note('Shield rejected an incompatible live feed','warning')
     state.live='incompatible';return
    }
    state.live='healthy'
   }
   const hold=state.quality?.holding
   const takeLive=state.live==='healthy'&&(!hold||!ready(vod,now)||state.backup!=='ready')
   if(s!==active&&(s===live?takeLive:!active||!ready(live,now)||!takeLive)){
    if(state.changed)state.switches++
    // Keep the new DTS origin on the output frame grid. An arbitrary
    // millisecond offset can round two distinct 60 fps PTS to one frame.
    const floor=Math.max(last+1,videoEnd-composition,audioEnd)
    offset=Math.round(Math.ceil((floor-0.5)/frameMs)*frameMs)
    active=s;base=pts
    state.source=s===live?'live':'playlist';state.changed=now
    note('Source • '+state.source)
   }
  }
  if(s!==active||pts<base||s===live&&state.live!=='healthy')return
  last=Math.max(last,offset+pts-base)
  if(video)videoEnd=Math.max(videoEnd,last+composition+frameMs)
  else audioEnd=last+(s.audioMs||22)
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
 function launch(s,failures=0,path){
  if(stopped||s.retired)return
  Object.assign(s,{clock:0,a:0,v:0,audio:null,video:null,prefix:null,bytes:0})
  const input=s!==live?(path?[...playlist(dir).slice(0,-1),path]:playlist(dir)):['-rw_timeout','5000000','-i',url]
  // Prevent repeated launches from accumulating accelerated catch-up.
  // Older builds predate the option and use their native -re pacing.
  const paced=s!==live&&pace
  if(paced)input.unshift('-readrate_catchup','1')
  const p=spawn('ffmpeg',[...quiet,'-threads','1',...input,...copy,'-flvflags','no_duration_filesize','-f','flv','pipe:1'],{stdio:['ignore','pipe',paced?'pipe':'ignore']})
  let diagnostic=''
  p.stderr?.on('data',b=>{if(diagnostic.length<2048)diagnostic+=b.toString().slice(0,2048)})
  s.proc=p;children.add(p)
  const started=Date.now()
  const watch=setInterval(()=>{
   if(Date.now()-(s.v||started)>8000||Date.now()-(s.a||started)>8000)p.kill('SIGKILL')
   if(s===vod&&state.backup==='ready'&&!ready(s,Date.now())){
    state.backup='stalled';note('Playlist feed stalled','warning')
   }
   if(s===live)detector?.tick()
   if(s===live&&state.live==='healthy'&&!ready(live,Date.now())){
    state.live='stalled';note('Shield detected missing audio or video','warning')
   }
  },500)
  p.on('error',()=>note('Source worker could not start','error'))
  const parse=parser(t=>accept(s,t))
  p.stdout.on('data',chunk=>{
   // Coalesce the tags in each source read into a writev per publisher.
   for(const p of clients.keys())p.stdin.cork()
   try{parse(chunk)}finally{for(const p of clients.keys())p.stdin.uncork()}
  })
  p.once('close',()=>{
   clearInterval(watch);children.delete(p)
   if(stopped||s.retired)return
   if(paced&&!s.video&&diagnostic.includes('readrate_catchup')){
    pace=false
    return launch(s,failures,path)
   }
   if(pending?.candidate===s)return reject(s)
   s.a=s.v=0
   if(s===live){state.live='offline';detector?.disconnect()}
   else state.backup='offline'
   if(active===s){active=null;state.source='waiting'}
   if(Date.now()-started>30000&&s.video)failures=0
   const timer=setTimeout(()=>{timers.delete(timer);launch(s,failures+1)},Math.min(5000,retryDelay(failures+1)))
   timers.add(timer)
  })
 }
 launch(vod);if(url)launch(live)
 return {state,replace,subscribe(child){
  child.stdin.on('error',()=>{})
  clients.set(child,{start:null})
  return ()=>clients.delete(child)
 },stop(){
  stopped=true;detector?.stop()
  if(pending)reject(pending.candidate)
  for(const t of timers)clearTimeout(t)
  for(const p of children)p.kill('SIGKILL')
  clients.clear()
 }}
}
