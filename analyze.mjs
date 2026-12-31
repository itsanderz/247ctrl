import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

const run=promisify(execFile)

// Keep the original audio-only report intact. A still picture can be an
// intentional slide, so combined suggestions are for manual review only.
function intervals(metadata,kind,minSec,total){
 const gaps=[]
 let start=null
 function finish(end){
  if(start===null)return
  if(total>0)end=Math.min(total,end)
  if(end-start>=minSec-0.01)gaps.push({start:+start.toFixed(2),end:+end.toFixed(2),duration:+(end-start).toFixed(2)})
  start=null
 }
 for(const line of metadata.split(/\r?\n/)){
  const event=line.match(/^lavfi\.(?:freezedetect\.)?(silence|freeze)_(start|end)=([-+\d.eE]+)$/)
  if(!event||event[1]!==kind||!Number.isFinite(+event[3]))continue
  if(event[2]==='start')start=Math.max(0,+event[3])
  else finish(+event[3])
 }
 if(total>0)finish(total)
 return gaps
}

function complements(gaps,total){
 const keeps=[]
 let cursor=0
 function keep(end){
  if(end>cursor+0.5)keeps.push({start:cursor,end:+end.toFixed(2),duration:+(end-cursor).toFixed(2)})
 }
 for(const gap of gaps){
  keep(gap.start)
  cursor=Math.max(cursor,gap.end)
 }
 keep(total)
 return keeps
}

export function reviewRanges(silences,freezes,totalDuration){
 const suggestions=[]
 const ranges=[...silences.map(r=>({...r,reason:'silence'})),...freezes.map(r=>({...r,reason:'freeze'}))]
 for(const {start,end,reason} of ranges.sort((a,b)=>a.start-b.start)){
  let gap=suggestions.at(-1)
  if(!gap||start>gap.end){
   gap={start,end,reasons:[]}
   suggestions.push(gap)
  }
  gap.end=Math.max(gap.end,end)
  gap.duration=+(gap.end-gap.start).toFixed(2)
  if(!gap.reasons.includes(reason))gap.reasons.push(reason)
 }
 return {suggestions,suggestedKeeps:complements(suggestions,totalDuration)}
}

export async function detectDeadAir(file,{noiseDb=-42,minDuration=15,totalDuration=0}={},signal){
 const minSec=Number.isFinite(+minDuration)?Math.max(0.5,+minDuration||15):15
 const db=Math.min(-10,Math.max(-80,Number(noiseDb)||-42))
 // At 1 fps a final 15 s slate has only 14 s between its first and last
 // samples. Open a candidate one frame early and check its full span above.
 const freezeThreshold=Math.max(0.5,minSec-1)
 // Human-readable diagnostics can interleave with the muxer's header on
 // stderr. Print only the four filter keys as structured records on stdout.
 const markers=(filter,key)=>['start','end'].map(edge=>
  `${filter}=mode=print:key=lavfi.${key}_${edge}:file='pipe\\:1':direct=1`).join(',')
 const {stdout}=await run('ffmpeg',[
  '-nostdin','-v','error','-nostats','-protocol_whitelist','file','-threads','2','-filter_threads','1',
  ...totalDuration>0?[]:['-progress','pipe:1'],
  '-i',file,'-map','0:v:0?','-map','0:a:0?',
  '-vf',`fps=1,scale=160:90:flags=fast_bilinear,format=gray,freezedetect=n=-55dB:d=${freezeThreshold},${markers('metadata','freezedetect.freeze')}`,
  '-af',`silencedetect=noise=${db}dB:d=${minSec},${markers('ametadata','silence')}`,
  '-f','null','-'
 ],{signal,timeout:10*60*1000,maxBuffer:8*1024*1024,killSignal:'SIGKILL'})

 // An interval that reaches EOF has no following frame to carry an end key.
 const end=totalDuration>0?totalDuration:Number([...stdout.matchAll(/^out_time_us=(\d+)/gm)].at(-1)?.[1]||0)/1e6
 const silences=intervals(stdout,'silence',minSec,end)
 const freezes=intervals(stdout,'freeze',minSec,end)
 const totalSilenceSeconds=+silences.reduce((s,x)=>s+x.duration,0).toFixed(2)
 const keptRanges=complements(silences,totalDuration)
 const bestSegment=keptRanges.slice().sort((a,b)=>b.duration-a.duration)[0]||null
 return {silences,totalSilenceSeconds,keptRanges,bestSegment,freezes,...reviewRanges(silences,freezes,totalDuration)}
}
