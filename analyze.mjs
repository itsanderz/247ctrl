import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

const run=promisify(execFile)

// Local FFmpeg audio-energy analyzer that finds long AFK / BRB dead-air pauses
// so creators can cleanly cut boring stretches with lossless keyframe trims.
export async function detectDeadAir(file,{noiseDb=-42,minDuration=15,totalDuration=0}={},signal){
 const minSec=Math.max(0.5,Number(minDuration)||15)
 const db=Math.min(-10,Math.max(-80,Number(noiseDb)||-42))
 const {stderr}=await run('ffmpeg',[
  '-nostdin','-hide_banner','-protocol_whitelist','file',
  '-i',file,'-vn','-af',`silencedetect=noise=${db}dB:d=${minSec}`,
  '-f','null','-'
 ],{signal,timeout:10*60*1000,maxBuffer:8*1024*1024,killSignal:'SIGKILL'})

 const silences=[]
 let openStart=null
 for(const line of stderr.split('\n')){
  const s=line.match(/silence_start:\s*([\d.]+)/)
  if(s){openStart=Number(s[1]);continue}
  const e=line.match(/silence_end:\s*([\d.]+)\s*\|\s*silence_duration:\s*([\d.]+)/)
  if(e&&openStart!==null){
   silences.push({start:+openStart.toFixed(2),end:+Number(e[1]).toFixed(2),duration:+Number(e[2]).toFixed(2)})
   openStart=null
  }
 }
 if(openStart!==null&&totalDuration>openStart){
  const dur=totalDuration-openStart
  if(dur>=minSec)silences.push({start:+openStart.toFixed(2),end:+totalDuration.toFixed(2),duration:+dur.toFixed(2)})
 }

 const totalSilenceSeconds=+silences.reduce((s,x)=>s+x.duration,0).toFixed(2)
 const keptRanges=[]
 let cursor=0
 for(const gap of silences){
  if(gap.start>cursor+0.5)keptRanges.push({start:+cursor.toFixed(2),end:gap.start,duration:+(gap.start-cursor).toFixed(2)})
  cursor=Math.max(cursor,gap.end)
 }
 if(totalDuration>cursor+0.5)keptRanges.push({start:+cursor.toFixed(2),end:+totalDuration.toFixed(2),duration:+(totalDuration-cursor).toFixed(2)})

 // Suggest the longest continuous active segment for one-click lossless trim
 const bestSegment=keptRanges.slice().sort((a,b)=>b.duration-a.duration)[0]||null
 return {silences,totalSilenceSeconds,keptRanges,bestSegment}
}
