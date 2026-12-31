import {execFile} from 'node:child_process'
import {existsSync} from 'node:fs'
import {promisify} from 'node:util'
import {unlink,link,stat} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {resolve} from 'node:path'
import {parseProfile,probeAny} from './conform.mjs'

const run=promisify(execFile)
let hasDrawtext=null

// Standalone Windows FFmpeg builds may ship drawtext without a Fontconfig
// installation. Give FreeType a system font directly, escaping the drive colon.
function drawtextFont(){
 if(process.platform!=='win32')return ''
 const fonts=resolve(process.env.SystemRoot||'C:/Windows','Fonts')
 const file=['segoeui.ttf','arial.ttf'].map(name=>resolve(fonts,name)).find(existsSync)
 return file?`fontfile='${file.replaceAll('\\','/').replace(':','\\:')}':`:''
}

async function checkDrawtext(){
 if(hasDrawtext!==null)return hasDrawtext
 try{
  const {stdout}=await run('ffmpeg',['-hide_banner','-filters'],{timeout:5000})
  hasDrawtext=/\bdrawtext\b/.test(stdout)
 }catch{hasDrawtext=false}
 return hasDrawtext
}

function escapeDrawtext(text=''){
 return String(text)
  .replace(/[\r\n\t]+/g,' ')
  .replace(/\\/g,'\\\\')
  .replace(/:/g,'\\:')
  .replace(/'/g,"\\'")
  .replace(/%/g,'\\%')
  .slice(0,90)
}

// Generate a Zero-GPU native H.264/AAC broadcast stinger ("Adult Swim" bumper)
// matching the channel's exact Clip 1 profile so relay.js splices it cleanly
// with zero re-encoding of the main show.
export async function generateStinger(output,{
 channelName='247ctrl',
 headline='UP NEXT',
 title='Next Episode',
 subtitle='[RERUN] Recorded earlier · Watch live on the main channel',
 duration=5,
 targetProfile=null
}={},signal){
 output=resolve(output)
 const dur=Math.min(15,Math.max(2,Number(duration)||5))
 const target=parseProfile(targetProfile)
 const width=target?target.width:1280
 const height=target?target.height:720
 const fpsExpr=target?target.fpsExpr:'30'
 const fpsNum=target?target.fps:30
 const gop=Math.max(12,Math.round(fpsNum*2))
 const timescale=target?target.timescale:Math.max(1000,Math.round(fpsNum*512))
 const sampleRate=target?target.sampleRate:48000
 const channels=target?target.channels:2

 const draw=await checkDrawtext()
 const padX=Math.round(width*0.07)
 const barH=Math.max(4,Math.round(height*0.008))
 const cardY=Math.round(height*0.18)
 const cardH=Math.round(height*0.64)

 const vfParts=[
  `drawbox=x=0:y=0:w=iw:h=${barH}:color=0xb398ff@0.95:t=fill`,
  `drawbox=x=${padX}:y=${cardY}:w=${width-padX*2}:h=${cardH}:color=0x161424@0.92:t=fill`,
  `drawbox=x=${padX}:y=${cardY}:w=6:h=${cardH}:color=0xb398ff@1.0:t=fill`,
  `drawbox=x=${padX}:y=${cardY+cardH-barH}:w='(iw-${padX*2})*min(1,t/${dur})':h=${barH}:color=0x53d6a2@0.95:t=fill`
 ]

 if(draw){
  const font=drawtextFont()
  const sTop=Math.max(16,Math.round(height*0.032))
  const sMain=Math.max(24,Math.round(height*0.068))
  const sSub=Math.max(14,Math.round(height*0.028))
  const tx=padX+Math.round(width*0.04)
  vfParts.push(
   `drawtext=${font}text='${escapeDrawtext(channelName+'  ·  '+headline)}':fontcolor=0xcab7ff:fontsize=${sTop}:x=${tx}:y=${cardY+Math.round(cardH*0.16)}`,
   `drawtext=${font}text='${escapeDrawtext(title)}':fontcolor=0xffffff:fontsize=${sMain}:x=${tx}:y=${cardY+Math.round(cardH*0.40)}`,
   `drawtext=${font}text='${escapeDrawtext(subtitle)}':fontcolor=0xb9b6c9:fontsize=${sSub}:x=${tx}:y=${cardY+Math.round(cardH*0.72)}`
  )
 }

 // Gentle pleasant two-note broadcast chime (fade-in + fade-out, low volume -22dB)
 const af=`aevalsrc='0.06*sin(2*PI*523.25*t)*exp(-2.2*t)+0.05*sin(2*PI*659.25*max(0,t-0.22))*exp(-2.0*max(0,t-0.22))':s=${sampleRate}:d=${dur},aformat=channel_layouts=${channels===1?'mono':'stereo'}`
 const tmp=output+'.'+randomUUID()+'.mp4'

 try{
  await run('ffmpeg',[
   '-nostdin','-n','-xerror','-threads','2',
   '-f','lavfi','-i',`color=c=0x0b0a12:s=${width}x${height}:r=${fpsExpr}:d=${dur}`,
   '-f','lavfi','-i',af,
   '-map','0:v:0','-map','1:a:0',
   '-vf',vfParts.join(','),'-r',fpsExpr,
   '-c:v','libx264','-threads','2','-preset','ultrafast','-crf','21','-pix_fmt','yuv420p',
   '-g',String(gop),'-keyint_min',String(gop),'-sc_threshold','0',
   '-video_track_timescale',String(timescale),
   '-c:a','aac','-profile:a','aac_low','-ac',String(channels),'-ar',String(sampleRate),'-b:a','160k',
   '-movflags','+faststart',tmp
  ],{signal,timeout:30000,killSignal:'SIGKILL'})
  const check=await probeAny(tmp)
  const size=(await stat(tmp)).size
  if(!check.compatible)throw Error('Generated bumper did not pass compatibility check.')
  await link(tmp,output)
  return {size,duration:check.duration,profile:check.profile,usedText:draw}
 }finally{await unlink(tmp).catch(()=>{})}
}
