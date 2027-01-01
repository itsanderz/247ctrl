// Decode a disposable copy. No raw frames, stream URLs or FFmpeg log text enter diagnostics.
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'

export const symptoms=['freeze','silence','drift']
const sampleVideo='isnan(prev_selected_t)+gte(t-prev_selected_t,0.19)'
// Check the previous decoded frame before sampling can drop a backwards jump
// and framecrc can rewrite it. Only the reset frame goes through showinfo.
const receiverVideo="select=n=2:e='if(gte(prev_t-t,2.5),2,"+sampleVideo+")'[sample][reset];"+
 "[reset]showinfo@rewind=checksum=0,nullsink;[sample]"
export const decodeArgs=(seconds,{receiver=false}={})=>[
 '-map','0:v:0','-map','0:a:0','-filter_threads','1',
 '-vf',(receiver?receiverVideo:"select='"+sampleVideo+"',")+'scale=96:54:flags=fast_bilinear,format=gray,freezedetect=n=-55dB:d='+seconds,
 '-af','silencedetect=n=-50dB:d='+seconds,'-fps_mode','passthrough',
 '-threads','1','-f','framecrc','pipe:1'
]

// Compare audio timestamps against actual decoded PCM duration. This measures
// accumulated clock slip, not a constant offset between a speaker's lips and voice.
export function meter(){
 const tracks=[{},{}],active=new Set(),seen=new Set()
 let high,low,driftMs=0,peakMs=0
 function set(key,value){
  if(value){active.add(key);seen.add(key)}else active.delete(key)
 }
 function log(line){
  if(/^\[showinfo@rewind[^\]]*\]\s+n:\s*\d+\s+pts:/.test(line))tracks[0].gap=true
  const event=line.match(/^\[(?:Parsed_)?(?:freezedetect|silencedetect)[^\]]*\]\s+(?:lavfi\.freezedetect\.)?(freeze|silence)_(start|end):/)
  if(event)set(event[1],event[2]==='start')
 }
 function frame(line,now=performance.now()){
  const base=line.match(/^#tb ([01]): (\d+)\/(\d+)/)
  if(base){tracks[base[1]].unit=+base[2]/+base[3];return}
  if(!/^[01],/.test(line))return
  const fields=line.split(',',4),id=+fields[0],pts=+fields[2],duration=+fields[3],t=tracks[id]
  if(!(t.unit>0)||!Number.isFinite(pts)||!(duration>0))return
  // A backwards timestamp reset can hide behind matching first and last frames.
  if(t.end!=null&&((pts-t.end)*t.unit>=2.5||(t.last-pts)*t.unit>=2.5))t.gap=true
  // framecrc can clamp a run of backwards audio timestamps to a single PTS.
  // Count the decoded PCM duration on that timestamp, ignoring brief repeats.
  if(id===1&&pts===t.last){
   t.repeated=(t.repeated||0)+duration
   if(t.repeated*t.unit>=2.5)t.gap=true
  }else if(t.repeated)t.repeated=0
  t.first??=pts;t.last=pts;t.end=pts+duration;t.updated=now
  if(id!==1)return
  t.samples??=0
  driftMs=Math.round(1000*(pts-t.first-t.samples)*t.unit)
  t.samples+=duration
  peakMs=Math.max(peakMs,Math.abs(driftMs))
  const elapsed=t.samples*t.unit
  if(Math.abs(driftMs)>=250){
   high??=elapsed;low=undefined
   if(elapsed-high>=1)set('drift',true)
  }else{
   high=undefined
   if(Math.abs(driftMs)<100){
    low??=elapsed
    if(elapsed-low>=2)set('drift',false)
   }else low=undefined
  }
 }
 // A successful FFmpeg exit can hide a track that starts late, drops out or ends early.
 // Use media time for a completed sample, since buffered frames arrive in bursts.
 function incompleteTrack(){
  const [video,audio]=tracks
  if(video.last==null)return audio.last==null?null:'video'
  if(audio.last==null)return 'audio'
  const start=video.first*video.unit-audio.first*audio.unit
  const end=video.end*video.unit-audio.end*audio.unit
  if(video.gap||start>=2.5||end<=-2.5)return 'video'
  if(audio.gap||start<=-2.5||end>=2.5)return 'audio'
  return null
 }
 return {frame,log,active,seen,incompleteTrack,get driftMs(){return driftMs},get peakMs(){return peakMs},
  advanced:seconds=>tracks.every(t=>(t.last-t.first)*t.unit>=seconds),
  fresh:now=>tracks.every(t=>now-t.updated<2500)}
}
export function observe(child,m){
 createInterface({input:child.stdout}).on('line',line=>m.frame(line))
 createInterface({input:child.stderr}).on('line',m.log)
}

// Evaluate the live feed even while the playlist is selected. A failed detector
// never vetoes a healthy stream. An existing hold requires fresh healthy evidence.
export function guard(policy,state,note){
 let goodSince,worker,m,started=0,next=0,stopped=false
 state.quality={status:'warming',issues:[],holding:false,driftMs:null}
 const q=state.quality
 function status(value){
  if(q.status===value)return
  if(value==='unavailable')note('Shield analyzer unavailable. Retrying locally.','warning')
  if(q.status==='unavailable'&&value==='watching')note('Shield analyzer recovered.')
  q.status=value
 }
 function reset(){
  const old=worker
  worker=null;goodSince=undefined
  old?.kill('SIGKILL')
  q.driftMs=null
 }
 function fail(){
  reset();next=performance.now()+10000;status('unavailable')
 }
 function write(packet,bootstrap){
  if(stopped)return
  if(!worker){
   if(!bootstrap||performance.now()<next)return
   started=performance.now()
   const p=worker=spawn('ffmpeg',['-hide_banner','-nostats','-nostdin','-threads','2',
    '-skip_frame','noref','-analyzeduration','500000','-f','flv','-i','pipe:0',...decodeArgs(8)],{windowsHide:true,stdio:['pipe','pipe','pipe']})
   m=meter();observe(p,m)
   const error=()=>{if(worker===p)fail()}
   p.stdin.on('error',error);p.on('error',error);p.once('close',error)
   for(const buf of bootstrap())p.stdin.write(buf)
  }
  if(worker.stdin.writableLength>4*1024*1024){fail();return}
  worker.stdin.write(packet)
 }
 function tick(now=performance.now()){
  if(!worker)return
  if(!m.fresh(now)){
   goodSince=undefined
   if(now-started>8000)fail()
   return
  }
  q.driftMs=m.driftMs
  const issues=symptoms.filter(k=>m.active.has(k))
  if(issues.join()!==q.issues.join()){
   q.issues=issues
   if(issues.length)note('Shield detected '+issues.join(', ')+'.','warning')
   else note('Live quality recovered. Checking stability.')
  }
  status('watching')
  if(issues.some(k=>policy.includes(k))){
   goodSince=undefined
   if(!q.holding)note('Shield requested playlist backup.','warning')
   q.holding=true
  }else if(q.holding){
   goodSince??=now
   if(now-goodSince>=5000&&m.advanced(9)){
    q.holding=false;note('Shield cleared the hold. Waiting for the next live keyframe.')
   }
  }
 }
 return {write,tick,disconnect(){reset();status('warming')},stop(){stopped=true;reset()}}
}
