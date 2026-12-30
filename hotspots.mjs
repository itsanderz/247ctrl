import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const run=promisify(execFile)

const clamp01=n=>Math.min(1,Math.max(0,Number.isFinite(Number(n))?Number(n):0.5))

export function validateHotspot(raw){
 if(!raw||typeof raw!=='object')return null
 const list=Array.isArray(raw.keyframes)?raw.keyframes:(raw.x!=null&&raw.y!=null?[{t:0,x:raw.x,y:raw.y,w:raw.w??0.18,h:raw.h??0.22,polygon:raw.polygon}]:[])
 if(!list.length)return null
 const keyframes=list.slice(0,120).map(k=>{
  const t=Math.max(0,Number(k.t)||0)
  const x=clamp01(k.x),y=clamp01(k.y)
  const w=Math.min(1,Math.max(0.04,Number(k.w)||0.18))
  const h=Math.min(1,Math.max(0.04,Number(k.h)||0.22))
  const polygon=Array.isArray(k.polygon)
   ?k.polygon.slice(0,32).filter(pt=>Array.isArray(pt)&&pt.length===2).map(([px,py])=>[+clamp01(px).toFixed(4),+clamp01(py).toFixed(4)])
   :undefined
  return {t:+t.toFixed(2),x:+x.toFixed(4),y:+y.toFixed(4),w:+w.toFixed(4),h:+h.toFixed(4),...(polygon?.length>=3?{polygon}:{})}
 }).sort((a,b)=>a.t-b.t)
 return {
  tracker:String(raw.tracker||'keyframes').slice(0,24),
  concept:String(raw.concept||'').trim().slice(0,60),
  keyframes
 }
}

// Smooth 60fps-ready linear interpolation of normalized hotspot coordinates & polygon masks.
export function interpolateHotspot(hotspot,relSec=0){
 const kf=hotspot?.keyframes
 if(!kf?.length)return null
 if(kf.length===1||relSec<=kf[0].t)return kf[0]
 const last=kf[kf.length-1]
 if(relSec>=last.t)return last
 for(let i=0;i<kf.length-1;i++){
  const a=kf[i],b=kf[i+1]
  if(relSec>=a.t&&relSec<=b.t){
   const span=b.t-a.t
   const p=span>0?(relSec-a.t)/span:0
   const lerp=(u,v)=>+(u+(v-u)*p).toFixed(4)
   let polygon=a.polygon
   if(a.polygon&&b.polygon&&a.polygon.length===b.polygon.length){
    polygon=a.polygon.map(([ax,ay],j)=>[lerp(ax,b.polygon[j][0]),lerp(ay,b.polygon[j][1])])
   }
   return {t:+relSec.toFixed(2),x:lerp(a.x,b.x),y:lerp(a.y,b.y),w:lerp(a.w,b.w),h:lerp(a.h,b.h),...(polygon?{polygon}:{})}
  }
 }
 return kf[0]
}

// Extract tiny low-fps grayscale/JPEG samples for offline-once SAM 3.1 or local tracking.
async function sampleFrames(videoPath,atSec,durationSec,fps=1,maxFrames=12,signal){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'247-track-'))
 const windowSec=Math.min(maxFrames/fps,Math.max(1,Number(durationSec)||6))
 try{
  await run('ffmpeg',[
   '-nostdin','-v','error','-protocol_whitelist','file',
   '-ss',String(Math.max(0,atSec)),'-t',String(windowSec),'-i',videoPath,
   '-vf',`fps=${fps},scale=320:-2:flags=fast_bilinear`,
   '-frames:v',String(maxFrames),'-q:v','7',
   path.join(tmp,'f-%03d.jpg')
  ],{signal,timeout:25000,killSignal:'SIGKILL'})
  const files=fs.readdirSync(tmp).filter(f=>f.endsWith('.jpg')).sort()
  return files.map((f,i)=>({
   t:+(i/fps).toFixed(2),
   jpegBase64:fs.readFileSync(path.join(tmp,f)).toString('base64')
  }))
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}

// Offline-Once Video Object Hotspot Tracker:
// 1. When SAM3_API_URL is configured, sends concept text prompt + optional point prompt
//    + sampled frames to Meta SAM 3.1 (Object Multiplex) and normalizes masks/boxes into
//    a <2 KB vector track that plays back forever at 0% GPU.
// 2. When no GPU/SAM3 endpoint is configured, generates a clean local keyframe track
//    anchored to the user's clicked point/box so hotspots work out of the box on any $5 VPS.
export async function trackHotspot(videoPath,{
 concept='',
 point=null,
 atSec=0,
 durationSec=10,
 apiUrl=process.env.SAM3_API_URL||'',
 apiKey=process.env.SAM3_API_KEY||'',
 fetchImpl=fetch
}={},signal){
 const cleanConcept=String(concept||'').trim().slice(0,60)
 const pt=point&&point.x!=null&&point.y!=null?{x:clamp01(point.x),y:clamp01(point.y)}:null
 if(!cleanConcept&&!pt)throw Error('Click an item on the video or enter a SAM 3.1 object prompt (e.g. "black hoodie").')

 if(apiUrl){
  const endpoint=new URL(apiUrl)
  if(!['http:','https:'].includes(endpoint.protocol))throw Error('SAM3_API_URL must be HTTP or HTTPS.')
  const frames=await sampleFrames(videoPath,atSec,durationSec,1,12,signal)
  const headers={'Content-Type':'application/json',...(apiKey?{Authorization:'Bearer '+apiKey}:{})}
  const res=await fetchImpl(endpoint,{
   method:'POST',redirect:'error',headers,signal:AbortSignal.timeout(45000),
   body:JSON.stringify({
    model:'facebook/sam3.1',
    mode:'object_multiplex',
    prompt:cleanConcept||undefined,
    point:pt||undefined,
    frames
   })
  })
  if(!res.ok)throw Error('SAM 3.1 endpoint returned HTTP '+res.status+'.')
  const data=await res.json()
  const rawKf=Array.isArray(data.keyframes)?data.keyframes:Array.isArray(data.tracks?.[0]?.keyframes)?data.tracks[0].keyframes:[]
  const validated=validateHotspot({tracker:'sam3.1',concept:cleanConcept,keyframes:rawKf})
  if(!validated)throw Error('SAM 3.1 did not detect a matching object in those frames.')
  return validated
 }

 // Zero-GPU Local Fallback: create a clean anchored spatial highlight polygon + keyframes
 // around the clicked item (or centered focal region) ready for immediate zero-GPU playback.
 const cx=pt?pt.x:0.5,cy=pt?pt.y:0.5
 const w=0.22,h=0.28
 const poly=(x,y)=>[
  [+(x-w/2).toFixed(4),+(y-h/2).toFixed(4)],
  [+(x+w/2).toFixed(4),+(y-h/2).toFixed(4)],
  [+(x+w/2).toFixed(4),+(y+h/2).toFixed(4)],
  [+(x-w/2).toFixed(4),+(y+h/2).toFixed(4)]
 ]
 const dur=Math.max(2,Math.min(120,Number(durationSec)||15))
 return validateHotspot({
  tracker:'local-anchor',
  concept:cleanConcept,
  keyframes:[
   {t:0,x:cx,y:cy,w,h,polygon:poly(cx,cy)},
   {t:dur,x:cx,y:cy,w,h,polygon:poly(cx,cy)}
  ]
 })
}
