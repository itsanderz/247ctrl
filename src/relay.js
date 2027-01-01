import {randomUUID} from 'node:crypto'
import {constants,copyFileSync} from 'node:fs'
import {temporaryPlaylist,removePlaylist} from './playlists.mjs'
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
const millis=t=>t.readUIntBE(4,3)+t[7]*16777216
const config=t=>t.subarray(13,-4)
const validCodec=t=>t[0]===9?t.length>20&&(t[11]&15)===7:t.length>17&&t[11]>>4===10
// Compare AVC length format and SPS/PPS. RTMP remuxers can omit the
// optional high-profile extension following the parameter sets.
function avc(tag){
 const b=config(tag).subarray(3)
 if(b.length<7||b[0]!==1||(b[4]&3)===2)return null
 let pos=6
 for(const kind of ['sps','pps']){
  const count=kind==='sps'?b[5]&31:b[pos++]
  if(!count)return null
  for(let i=0;i<count;i++){
   if(pos+2>b.length)return null
   const size=b.readUInt16BE(pos)
   pos+=2
   if(size<(kind==='sps'?5:2)||pos+size>b.length||(b[pos]&0x9f)!==(kind==='sps'?7:8))return null
   pos+=size
  }
 }
 return b.subarray(0,pos)
}
// An FLV keyframe flag alone is not a safe decoder entry point. Walk the
// length-prefixed NAL units of flagged packets only. Distinguish a malformed
// packet from a complete non-IDR picture that an existing decoder can use.
function entryPoint(tag,sequence){
 const width=(sequence[20]&3)+1,end=tag.length-4
 let idr=false,picture=false,recovery=false
 for(let pos=16;pos<end;){
  if(pos+width>end)return null
  const size=tag.readUIntBE(pos,width)
  pos+=width
  if(!size||pos+size>end||(tag[pos]&128))return null
  const type=tag[pos]&31
  if(type===5&&size>1)idr=true
  if(type===1&&size>1)picture=true
  // x264 open GOPs can signal a non-IDR join with an immediate recovery
  // point. SEI type 6, one byte of payload, recovery_frame_cnt equal to 0.
  if(type===6&&size>=4&&tag[pos+1]===6&&tag[pos+2]===1&&(tag[pos+3]&128))recovery=true
  pos+=size
 }
 if(!idr&&!picture)return null
 return idr||recovery
}
const freshnessMs=1800
// Protect even the first slow transition. Start on the first keyframe,
// then build the reserve in parallel with playback.
const normalReserve=4200,maxReserve=6000,maxQueued=4*1024*1024
export function unwrap(raw,clock,wrap=2**32){
 return raw+Math.max(0,Math.round((clock-raw)/wrap))*wrap
}
// Some FFmpeg FLV muxers clear the timestamp's high bit. Learn this only
// at a fresh crossing from just below 2^31 to zero, per reader. Publishers
// still use the full 32-bit field, as do readers that pass through 2^31.
const shortWrap=2**31
function readerWrap(s,raw,horizon=freshnessMs){
 return s.clock<shortWrap&&shortWrap-s.clock+raw<=horizon?shortWrap:s.wrap
}
// Before startup establishes a clock, AAC can lead or trail the first IDR.
function prefixDelta(a,b){
 const delta=a-b
 if(a<shortWrap&&b<shortWrap&&Math.abs(delta)>=shortWrap-freshnessMs)
  return delta>0?delta-shortWrap:delta+shortWrap
 return delta|0
}
// One gate covers every quality. Check all readers immediately before
// granting the dashboard permission to commit, and again before adoption.
export function replaceReaders(entries,commit,done,options){
 const members=[]
 let finished=false,checking,deadline,grace
 const ready=()=>members.length===entries.length&&members.every(m=>m.ready())
 function abort(cancelled=false){
  if(finished)return
  finished=true
  clearTimeout(deadline)
  clearTimeout(grace)
  checking?.abort()
  for(const member of members)member.cancel(cancelled)
  for(const member of members)member.resume?.()
  done(false,cancelled)
 }
 function adopt(){
  if(finished)return
  if(!ready())return abort()
  finished=true
  clearTimeout(grace)
  for(const member of members)member.adopt()
  done(true)
  for(const member of members)member.release()
 }
 function finish(finalize){
  if(finished)return
  if(!ready()||options.when==='time'&&Date.now()<options.at)return abort()
  clearTimeout(deadline)
  for(const member of members)member.reserve?.()
  let result
  try{result=commit(finalize)}catch{return abort()}
  if(result?.then)result.then(adopt,()=>abort())
  else adopt()
 }
 const group={
  single:options.single,
  join(member){members.push(member)},
  switch(){
   if(finished||checking)return
   if(!ready()){
    if(options.when==='now'&&!members.every(m=>m.held()))return
    return abort()
   }
   if(!options.validate)return finish()
   checking=new AbortController()
   // Hold a clip seam briefly to avoid flashing the next clip on a fast
   // change. A slow transaction must instead keep the approved queue on
   // air. Timed changes can continue the old feed immediately.
   const boundary=options.when!=='now'
   if(boundary&&(!options.continuous||options.when==='end')){
    for(const member of members)member.pause()
    if(options.continuous)grace=setTimeout(()=>{
     for(const member of members)member.resume()
    },35)
   }
   const limit=boundary?1000:5000
   const until=performance.now()+limit
   deadline=setTimeout(()=>abort(),limit)
   Promise.resolve().then(()=>{
    if(!finished)return options.validate(checking.signal)
   }).then(finalize=>{
    if(performance.now()>until||typeof finalize!=='function')return abort()
    finish(finalize)
   },()=>abort())
  }
 }
 try{
  for(const {reader,path} of entries){
   reader.replace(path,()=>{},(ok,cancelled)=>{if(!ok)abort(cancelled)},{...options,group})
   if(finished)break
  }
 }catch(e){abort();throw e}
}

export function createRelay(dir,url,note,policy=[],fps=0,clips=[],rehearse=false,resume=null,trackPlaylist){
 const state={source:'waiting',live:url?'connecting':'inactive',backup:'warming',switches:0,changed:0}
 if(rehearse&&url)state.drill='waiting'
 const detector=url&&policy.length?guard(policy,state,note):null
 const clients=new Map(),children=new Set(),timers=new Set()
 let active,base=0,last=-1,offset=0,stopped=false
 let videoEnd=0,audioEnd=0,lastAudio=-1,pace=true
 const reserve={targetMs:normalReserve,aheadMs:0,bytes:0,slowReads:0,underruns:0}
 let decayAt=Infinity
 const frameMs=fps>0?1000/fps:40
 let vod={clips:clips.slice(),partial:resume?.frame?resume:null,
  start:resume?(resume.index+(resume.frame?1:0))%clips.length:0},pending
 const live={}
 // Warm an isolated reader. Only publish after both tracks and a compatible
 // keyframe arrive. The old reader remains the recovery path until commit.
 function replace(path,commit,done,options={}){
  const {when='now',at,clips=[],persistent=false,restore=false,group}=options
  if(!group){
   return replaceReaders([{reader:{replace},path}],commit,done,{...options,when,single:true})
  }
  if(stopped||pending||!restore&&state.backup!=='ready')throw Error('Wait for the current playlist to be ready.')
  if(when==='end'&&!state.clip)throw Error('The current clip length is unknown. Use Apply now.')
  const task=pending={candidate:{clips},done,when,path,at,group}
  const old=vod
  group.join({
   reserve:()=>{
    clearTimeout(task.deadline)
    task.candidate.reserved=true
   },
   cancel:cancelled=>reject(task.candidate,cancelled),
   held:()=>!!task.candidate.held,
   ready:()=>{
    const c=task.candidate
    return !stopped&&pending===task&&c.held?.length&&c.proc?.exitCode===null&&c.proc.signalCode==null&&
     !c.proc.killed&&old.proc?.exitCode===null&&!old.proc.killed&&old.proc.signalCode==null&&state.backup==='ready'&&vod===old&&matches(c)
   },
   pause:()=>{
    clearTimeout(old.wake);old.wake=null
    old.held=[]
    old.proc.stdout.pause()
   },
   resume:()=>{
    if(!old.held)return
    const held=old.held
    old.held=null
    if(stopped||old.retired||old.proc.exitCode!==null||old.proc.signalCode!=null)return
    release(old,held.concat(old.buffer||[]))
   },
   adopt:()=>adopt(task.candidate),
   release:()=>{
    const candidate=task.candidate
    candidate.v=candidate.a=performance.now()
    const held=candidate.held
    candidate.held=null
    release(candidate,held)
   }
  })
  state.pending={id:randomUUID(),when,persistent,at:when==='time'?at:null}
  state.update='scheduled'
  if(when==='time')arm(task)
  else if(when==='now'||state.clip.remainingMs<=4000)warm(task)
 }
 // Recheck wall time after sleep or a clock correction. Never play early.
 function arm(task){
  if(task!==pending)return
  const delay=task.at-Date.now()-4000
  if(delay>0)task.timer=setTimeout(()=>arm(task),Math.min(delay,10000))
  else warm(task)
 }
 function warm(task){
  if(task!==pending||task.started)return
  task.started=true
  if(task.when==='now')state.update='checking'
  task.deadline=setTimeout(()=>reject(task.candidate),15000)
  launch(task.candidate,0,task.path)
 }
 function clearPlan(task){
  clearTimeout(task.deadline);clearTimeout(task.timer)
  pending=null;delete state.pending
 }
 // Count actual H.264 access units, not dashboard polling intervals. Never
 // hold a replacement reader for the length of a recording.
 function advance(s,key){
  if(!s.clips.length||!(fps>0))return
  const boundary=(s.left===0||s.continuation)&&key
  const timed=pending?.when==='time'&&Date.now()>=pending.at
  if(timed||boundary&&pending?.when==='end'){
   const next=pending.candidate
   if(!pending.group.single||next.held?.length){
    pending.group.switch()
    if(s.retired||s.held)return
   }else if(!timed){
    // A late request can lose the race to the next keyframe. Keep playing
    // the current queue and warm once more near the next clip boundary.
    if(state.pending.deferred)reject(next)
    else{
     clearTimeout(pending.deadline)
     retire(next)
     pending.candidate={clips:next.clips}
     pending.started=false
     state.pending.deferred=true
     note('Next reader still warming. Retrying after this clip.','warning')
    }
   }
  }
  if(boundary){
   if(!s.continuation)s.index=(s.index+1)%s.clips.length
   s.continuation=false
   s.left=null
  }
  const clip=s.clips[s.index]
  const frames=clip.frames||Math.max(1,Math.round(clip.duration*fps))
  if(s.left==null)s.began=Date.now()
  s.left??=frames-(s.partial?.frame||0)
  if(key)s.keyframe=frames-s.left
  s.left=Math.max(0,s.left-1)
  state.clip={position:s.index+1,remainingMs:Math.ceil(s.left*frameMs),estimated:!clip.frames,keyframe:s.keyframe,began:s.began}
  if(pending?.when==='end'&&state.clip.remainingMs<=4000)warm(pending)
 }
 // Read the next clip before its packets are due. Only release on the
 // original DTS grid, so reading ahead cannot advance a clip or a cut.
 function release(s,packets){
  s.epoch=performance.now()-s.clock
  s.readAt=null
  s.buffer=packets
  s.queued=packets.reduce((n,t)=>n+t.length,0)
  drain(s)
 }
 function feed(s,tag){
  if(!s.buffer)return accept(s,tag)
  s.buffer.push(tag)
  s.queued+=tag.length
 }
 function due(s,tag,horizon){
  // Sequence headers can repeat with timestamp zero. Only media packets
  // have a playback deadline or can re-anchor a late clock.
  if(tag[12]!==1||!validCodec(tag))return null
  const raw=millis(tag)
  const time=unwrap(raw,s.clock,readerWrap(s,raw,horizon))
  return time<s.clock?null:s.epoch+time
 }
 // Measure waits only while actively reading. Deliberate pipe pauses and
 // waiting on a replacement's validation must not inflate the reserve.
 function received(s){
  if(!s.lookahead||s!==vod||s.held)return
  const now=performance.now()
  const elapsed=now-(s.readAt??now)
  s.readAt=now
  if(elapsed<125)return
  reserve.slowReads++
  reserve.targetMs=Math.min(maxReserve,Math.max(reserve.targetMs,normalReserve+Math.ceil(elapsed*2)))
  decayAt=now+30000
 }
 // The parser always finishes the current pipe chunk. Leave a reserve
 // while refilling, even on a high bitrate or an abnormal timestamp run.
 function refill(s){
  if(!s.buffer||s.held||s.retired||stopped)return
  const {stdout}=s.proc
  if(s.proc.killed||s.proc.exitCode!=null||s.proc.signalCode!=null)return
  const now=performance.now()
  // Previewing through a 31-bit rollover needs a longer horizon than
  // committing a packet. Never change the reader clock on a preview.
  const tail=s.buffer.length?due(s,s.buffer.at(-1),maxReserve+1000):null
  const ahead=Math.max(0,(tail??now)-now)
  if(now>=decayAt){
   reserve.targetMs=Math.max(normalReserve,reserve.targetMs-300)
   decayAt=reserve.targetMs>normalReserve?now+10000:Infinity
  }
  reserve.aheadMs=Math.round(ahead)
  reserve.bytes=s.queued
  state.buffer=reserve
  // Allow 60 fps + AAC at maximum reserve only when timestamps advance.
  // Leave 256 KiB between byte thresholds for high bitrate recordings.
  const span=tail==null?0:tail-(due(s,s.buffer[0])??tail)
  const tags=span<1000?256:768
  if(ahead>=reserve.targetMs||s.buffer.length>=tags||s.queued>=maxQueued){
   s.readAt=null
   stdout.pause()
  }else if(ahead<=reserve.targetMs-100&&s.buffer.length<=tags*0.75&&s.queued<=maxQueued-256*1024){
   s.readAt??=now
   stdout.resume()
  }
 }
 function drain(s){
  if(stopped||s.retired||s.held)return
  while(s.buffer.length){
   const tag=s.buffer[0]
   const deadline=due(s,tag)
   const wait=deadline==null?0:deadline-performance.now()
   if(wait>1){
    s.wake=setTimeout(()=>drain(s),Math.min(1000,wait))
    return refill(s)
   }
   // After sleep or prolonged starvation, don't dump a backlog into
   // every destination. Normal timer jitter never moves the clock.
   if(wait< -100){
    reserve.underruns++
    s.epoch-=wait
   }
   s.queued-=tag.length
   accept(s,s.buffer.shift())
   if(s.retired||s.held)return
  }
  s.wake=null
  refill(s)
 }
 function retire(s){
  clearTimeout(s.wake)
  s.retired=true
  s.proc?.kill('SIGKILL')
 }
 function reject(s,cancelled=false){
  if(pending?.candidate!==s)return
  const task=pending
  clearPlan(task);retire(s)
  state.update=cancelled?'cancelled':'rejected'
  task.done(false,cancelled)
 }
 function matches(s){
  const a=vod.video&&avc(vod.video),b=s.video&&avc(s.video)
  return a&&b&&a.equals(b)&&vod.audio&&s.audio&&config(vod.audio).equals(config(s.audio))
 }
 function adopt(s){
  const task=pending
  clearPlan(task)
  retire(vod)
  if(active===vod)active=null
  vod=s;state.update='applied';delete state.clip
  task.done(true)
 }

 function ready(s,now){
  return s.video&&s.audio&&s.v&&s.a&&now-s.v<freshnessMs&&now-s.a<freshnessMs
 }
 function compatible(){
  const a=avc(vod.video),b=avc(live.video)
  // Accept AAC-LC with explicit mono/stereo channel configuration.
  const ac=config(live.audio)
  return ac.length>=2&&(ac[0]>>3)===2&&[1,2].includes((ac[1]>>3)&15)&&a&&b&&a.equals(b)&&
   config(vod.audio).subarray(0,2).equals(config(live.audio).subarray(0,2))
 }
 function prime(s){
  Object.assign(s,{clock:0,wrap:2**32,a:0,v:0,audioDts:null,videoDts:null,prefix:[],ahead:null,bytes:0})
 }
 function recheck(){
  prime(live)
  state.live='checking'
  if(active===live){active=null;state.source='waiting'}
  detector?.disconnect()
 }
 function accept(s,t,queued=false){
  if(stopped||s.retired)return
  if(s.held){s.held.push(t);return}
  const video=t[0]===9,now=performance.now()
  // FLV packet type and composition fields alone contain no codec data.
  if(!validCodec(t))return
  if(t[12]===0){
   const field=video?'video':'audio'
   if(video?!avc(t):t.length<19)return
   if(s===live&&s[field]&&!config(s[field]).equals(config(t)))recheck()
   s[field]=Buffer.from(t)
   if(!video)s.audioMs=1024000/((((t[13]&7)<<1)|(t[14]>>7))===4?44100:48000)
   return
  }
  if(t[12]!==1||!s[video?'video':'audio'])return
  const key=video&&(t[11]>>4)===1&&entryPoint(t,s.video)
  if(key===null)return
  const raw=millis(t)
  const track=video?'videoDts':'audioDts'
  // Reacquire both tracks before a discontinuity reaches the publisher.
  // Unwrap first so a normal rollover stays uninterrupted. A dropped
  // pre-key AAC prefix may leave the first audio DTS unset.
  if(s===live&&(s.audioDts!=null||s.videoDts!=null)){
   const delta=unwrap(raw,s.clock,readerWrap(s,raw))-(s[track]??s.clock)
   if(delta< -1000||delta>freshnessMs)recheck()
  }
  if(s.prefix){
   // Either track can arrive first. Never hold an unbounded GOP or reuse
   // a stale keyframe after a stall. Copy views so tiny tags release their chunk.
   const stale=s.prefix.length&&(now-s.first>freshnessMs||Math.abs(prefixDelta(raw,millis(s.prefix[0])))>freshnessMs)
   if(stale||s.prefix.length>=512||s.bytes+t.length>4*1024*1024)prime(s)
   if(!s.prefix.length)s.first=now
   if(video&&!key&&!s.v)return
    if(t.length>4*1024*1024)return
   s[video?'v':'a']=now
   if(!s.v||!s.a){
    s.bytes+=t.length;s.prefix.push(Buffer.from(t))
    return
   }
   const prefix=s.prefix;s.prefix=null
   if(key){
    // Releasing future AAC immediately would push later video off its grid.
    s.ahead=prefix.filter(packet=>prefixDelta(millis(packet),raw)>=0)
    accept(s,t,true)
    while(s.ahead?.length&&millis(s.ahead[0])===raw)accept(s,s.ahead.shift(),true)
   }else{
    const at=prefix.findIndex(packet=>prefixDelta(millis(packet),raw)>0)
    if(at<0)prefix.push(t)
    else if(at>0)prefix.splice(at,0,t)
    for(const packet of prefix)feed(s,packet)
   }
   return
  }
  while(!queued&&s.ahead?.length&&prefixDelta(raw,millis(s.ahead[0]))>=0)accept(s,s.ahead.shift(),true)
  s[video?'v':'a']=now
  s.wrap=readerWrap(s,raw)
  const pts=unwrap(raw,s.clock,s.wrap)
  s[track]=pts
  s.clock=Math.max(s.clock,pts)
  if(s===pending?.candidate){
   if(!key||!ready(s,now))return
   s.held=[t]
   s.proc.stdout.pause()
   if(pending.when==='now')pending.group.switch()
   return
  }
  if(s===vod&&video){
   if(key&&s.lookahead&&!s.buffer){
    s.epoch=now-pts
    s.buffer=[]
    s.queued=0
   }
   // The first keyframe after a resumed segment is also its switch
   // boundary. The new concat reader was still warming until this packet.
   if(key&&ready(s,now))state.backup='ready'
   advance(s,key)
   if(s.retired)return
   if(s.held){s.held.push(t);return}
  }
  if(s===live&&detector&&s.video&&s.audio)
   detector.write((pts>>>0)===raw?t:stamp(t,pts),key?()=>[header,s.video,s.audio]:null)
  // FLV packet time is DTS. The decoder can still hold B-frames whose
  // presentation time leads the last DTS by several frame intervals.
  const composition=video&&t.length>=20?t.readIntBE(13,3):0
  if(key&&ready(s,now)){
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
    // At a playlist cut the final AAC sample can straddle the next
    // frame. Its duration must not push the picture a whole frame ahead.
    // Keep the last written DTS floor and correct audio separately below.
    const continuing=s===vod&&state.source==='playlist'
    const floor=Math.max(last+1,videoEnd-composition,continuing?0:audioEnd)
    offset=Math.round(Math.ceil((floor-0.5)/frameMs)*frameMs)
    active=s;base=pts
    state.source=s===live?'live':'playlist';state.changed=Date.now()
    if(state.drill){
     if(s===live&&state.drill==='waiting')state.drill='live'
     else if(s===vod&&state.drill==='live')state.drill='backup'
     else if(s===live&&state.drill==='backup')state.drill='returned'
    }
    note('Source • '+state.source)
   }
  }
  if(s!==active||pts<base||s===live&&state.live!=='healthy')return
  last=Math.max(last,offset+pts-base)
  if(video)videoEnd=Math.max(videoEnd,last+composition+frameMs)
  else{
   // Concatenated AAC packets can share a millisecond at a clip seam.
   // Keep both packets. Correct only the unwrapped audio timestamp so
   // the next regular sample and the video grid stay on the source clock.
   lastAudio=Math.max(last,lastAudio+1)
   audioEnd=lastAudio+(s.audioMs||22)
  }
  let packet,origin
  for(const [child,c] of clients){
   if(child.stdin.destroyed||c.blocked)continue
   if(c.start===null){
    if(!key)continue
    c.start=last
    child.stdin.write(header)
    child.stdin.write(stamp(s.video,0));child.stdin.write(stamp(s.audio,0))
   }
   // A single slow publisher must never pause the shared reader. Report
   // the local queue before killing it so the exit retains the real cause.
   const queued=child.stdin.writableLength
   c.blocked=queued>4*1024*1024
   c.onQueue?.(queued,now,c.blocked,video)
   if(c.blocked){child.kill('SIGKILL');continue}
   // Destinations that joined on the same keyframe share an immutable packet.
   if(origin!==c.start){
    origin=c.start
    const time=(video?last:lastAudio)-origin
    // Reuse the immutable input when its 32-bit FLV timestamp already fits.
    packet=(time>>>0)===raw?t:stamp(t,time)
   }
   child.stdin.write(packet)
  }
 }
 function failed(s,failures){
  if(pending?.candidate===s)return reject(s)
  s.a=s.v=0
  if(s===vod&&pending&&(pending.when!=='time'||pending.started))reject(pending.candidate)
  if(s===live){state.live='offline';detector?.disconnect()}
  else state.backup='offline'
  if(active===s){active=null;state.source='waiting'}
  const timer=setTimeout(()=>{timers.delete(timer);launch(s,failures+1)},Math.min(5000,retryDelay(failures+1)))
  timers.add(timer)
 }
 function launch(s,failures=0,path){
  if(stopped||s.retired)return
  prime(s)
  Object.assign(s,{index:s.partial?.index??s.start??0,left:null,keyframe:0,began:null,audio:null,video:null})
  // Seek only the first pass. Repeating a seeked concat list would truncate
  // every subsequent loop. Keep the publisher open across the two readers.
  const seek=s.partial?.frame?['-ss',String((s.partial.frame+0.25)/fps)]:[]
  s.lookahead=s!==live&&!s.partial&&s.clips.length>0
  const input=s.partial?['-re',...seek,'-i',dir+'/'+s.clips[s.index].id+'.mp4']:
   s!==live?playlist(dir,{path,realtime:!s.lookahead}):['-rw_timeout','5000000','-i',url]
  // Windows FFmpeg locks an open concat list against rename. Give each reader
  // a private list beside the clips so next-*.txt can still replace queue.txt
  // atomically while both readers are playing. Never copy the video files.
  let snapshot
  if(process.platform==='win32'&&s!==live&&!s.partial){
   snapshot=temporaryPlaylist(dir,path?'next-reader':'reader')
   try{copyFileSync(input.at(-1),snapshot,constants.COPYFILE_EXCL)}
   catch{return failed(s,failures)}
   trackPlaylist?.(snapshot,true)
   input[input.length-1]=snapshot
  }
  // Prevent repeated launches from accumulating accelerated catch-up.
  // Older builds predate the option and use their native -re pacing.
  const paced=s!==live&&!s.lookahead&&pace
  if(paced)input.unshift('-readrate_catchup','1')
  const p=spawn('ffmpeg',[...quiet,'-threads','1',...input,...copy,'-flush_packets','1','-flvflags','no_duration_filesize','-f','flv','pipe:1'],{windowsHide:true,stdio:['ignore','pipe',paced?'pipe':'ignore']})
  let diagnostic=''
  p.stderr?.on('data',b=>{if(diagnostic.length<2048)diagnostic+=b.toString().slice(0,2048)})
  s.proc=p;children.add(p)
  const started=performance.now()
  const watch=setInterval(()=>{
   if(s.reserved&&s.held)return
   if(performance.now()-(s.v||started)>8000||performance.now()-(s.a||started)>8000)p.kill('SIGKILL')
   if(s===vod&&state.backup==='ready'&&!ready(s,performance.now())){
    state.backup='stalled';note('Playlist feed stalled','warning')
   }
   if(s===live)detector?.tick()
   if(s===live&&state.live==='healthy'&&!ready(live,performance.now())){
    state.live='stalled';note('Shield detected missing audio or video','warning')
   }
  },500)
  p.on('error',()=>note('Source worker could not start','error'))
  const parse=parser(t=>feed(s,t))
  p.stdout.on('data',chunk=>{
   if(stopped||s.retired||p.killed)return
   received(s)
   // Coalesce the tags in each source read into a writev per publisher.
   for(const p of clients.keys())p.stdin.cork()
   try{
    parse(chunk)
    if(s.buffer&&!s.wake)drain(s)
    else refill(s)
   }finally{for(const p of clients.keys())p.stdin.uncork()}
  })
  p.once('close',code=>{
   if(snapshot){
    removePlaylist(snapshot,note)
    trackPlaylist?.(snapshot,false)
   }
   clearInterval(watch);children.delete(p);clearTimeout(s.wake);s.wake=null;s.buffer=null
   s.readAt=null
   if(s===vod)delete state.buffer
   if(stopped||s.retired)return
   if(paced&&!s.video&&diagnostic.includes('readrate_catchup')){
    pace=false
    return launch(s,failures,path)
   }
   if(s===vod&&s.partial){
    // Do not reopen queue.txt during a handoff, even when the resumed
    // tail ends cleanly. Revoke or reconcile the reservation first.
    if(pending?.candidate.reserved)reject(pending.candidate)
    if(active===s){active=null;state.source='waiting'}
    delete state.clip
    state.backup='warming'
    if(code!==0||!s.began||!s.a){
     // Do not keep seeking into an unreadable tail. Try the same recording
     // from its first frame once, then let the regular concat reader recover.
     if(s.partial.frame){
      note('Saved position unavailable. Restarting this recording.','warning')
      s.partial={index:s.partial.index,frame:0}
      return launch(s)
     }
     note('Could not play the interrupted recording. Continuing the queue.','warning')
    }
    s.partial=null;s.continuation=true
    return launch(s)
   }
   failed(s,performance.now()-started>30000&&s.video?0:failures)
  })
 }
 launch(vod);if(url)launch(live)
 return {state,replace,cancel(){if(pending)reject(pending.candidate,true)},subscribe(child,onQueue){
  child.stdin.on('error',()=>{})
  clients.set(child,{start:null,onQueue,blocked:false})
  return ()=>clients.delete(child)
 },stop(){
  stopped=true;detector?.stop()
  if(pending)reject(pending.candidate,true)
  for(const t of timers)clearTimeout(t)
  for(const p of children)p.kill('SIGKILL')
  clients.clear()
 }}
}
