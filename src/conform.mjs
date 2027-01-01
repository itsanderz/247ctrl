import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {stat,statfs,unlink,link} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {resolve,dirname} from 'node:path'

const run=promisify(execFile)
const PROBE_IN=['-v','error','-protocol_whitelist','file']

export function parseProfile(profile){
 const parts=String(profile||'').split('/')
 if(parts.length!==8)return null
 const [w,h,fpsNum,fpsDen,tbNum,tbDen,sr,ch]=parts.map(Number)
 if(![w,h,fpsNum,fpsDen,tbNum,tbDen,sr,ch].every(n=>Number.isFinite(n)&&n>0))return null
 return {
  width:w,height:h,fpsNum,fpsDen,fps:fpsNum/fpsDen,
  fpsExpr:fpsDen===1?String(fpsNum):fpsNum+'/'+fpsDen,
  timescale:tbDen,sampleRate:sr,channels:ch
 }
}

export function profileOf(v,a){
 return [v.width,v.height,v.avg_frame_rate,v.time_base,a.sample_rate,a.channels].join('/')
}

export async function probeAny(file){
 const {stdout}=await run('ffprobe',[...PROBE_IN,'-show_data_hash','sha256','-show_streams','-show_format','-of','json',file],{timeout:30000})
 const {streams,format}=JSON.parse(stdout)
 const v=streams.find(x=>x.codec_type==='video'&&!x.disposition?.attached_pic)
 const a=streams.find(x=>x.codec_type==='audio')
 if(!v||!Number.isFinite(+format.duration)||!(+format.duration>0))throw Error('Could not find a playable video track.')
 // The registration and cut readers explicitly select the MOV demuxer.
 // A staged .mp4 filename says nothing about the underlying container.
 const videoStart=+v.start_time||0
 const pictureSeconds=+v.duration>0&&Number.isFinite(+v.duration)?+v.duration:
  +format.duration-Math.max(0,videoStart-(+format.start_time||0))
 const offset=+((+a?.start_time||0)-videoStart).toFixed(6)
 const endMismatch=Number.isFinite(+a?.duration)&&Math.abs(offset+Number(a.duration)-pictureSeconds)>0.1
 const compatible=Boolean(
  format.format_name?.split(',').includes('mov')&&
  v.codec_name==='h264'&&
  ['yuv420p','yuvj420p'].includes(v.pix_fmt)&&
  a&&a.codec_name==='aac'&&a.profile==='LC'&&
  [1,2].includes(a.channels)&&['44100','48000'].includes(String(a.sample_rate))&&
  Math.abs(offset)<=0.1&&!endMismatch&&
  streams.length===2&&streams[0]===v
 )
 return {v,a,streams,duration:+format.duration,pictureSeconds,offset,compatible,profile:a?profileOf(v,a):null}
}

export function needsConform(info,targetProfile){
 if(!info.compatible)return true
 if(!targetProfile)return false
 return info.profile!==targetProfile
}

// Silently conform any video (MP4/MKV/MOV/WebM, mismatched FPS, audio, timescale,
// or missing audio track) into the exact H.264/AAC profile required by Clip 1 so
// stream-copy playout works seamlessly without rejecting the creator's library.
export async function conform(source,output,targetProfile=null,signal,keeps=null,kbps=0,frames=null){
 source=resolve(source);output=resolve(output)
 const info=await probeAny(source)
 const target=parseProfile(targetProfile)
 const width=target?target.width:Math.min(1920,info.v.width-(info.v.width%2))
 const height=target?target.height:Math.min(1080,info.v.height-(info.v.height%2))
 const fpsExpr=target?target.fpsExpr:(info.v.avg_frame_rate&&info.v.avg_frame_rate!=='0/0'?info.v.avg_frame_rate:'30')
 const fpsNum=target?target.fps:(() => {const [n,d]=fpsExpr.split('/').map(Number);return d?n/d:n||30})()
 const gop=Math.max(12,Math.round(fpsNum*2))
 const timescale=target?target.timescale:Math.max(1000,Math.round(fpsNum*512))
 const sampleRate=target?target.sampleRate:48000
 const channels=target?target.channels:2

 const disk=await statfs(dirname(output))
 const limit=Math.min(1e11,Math.floor(disk.bavail*disk.bsize-1e9))
 if(limit<1e6)throw Error('Keep at least 1 GB free before conforming media.')

 const tmp=output+'.'+randomUUID()+'.mp4'
 const {pictureSeconds,offset}=info
 if(!(pictureSeconds>0))throw Error('Could not determine picture length.')
 if(info.a&&(offset>=pictureSeconds||offset+Number(info.a.duration)<=0))
  throw Error('The audio and picture do not overlap. Check the source recording.')
 // One filter graph keeps both decoders moving when a delayed track needs
 // silence before its first packet. Use the actual picture, not cover art.
 const vf=`setpts=PTS-STARTPTS,scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=${fpsExpr}`
 let af
 if(info.a){
  const filters=['asetpts=PTS-STARTPTS']
  if(offset<0)filters.push('atrim=start='+(-offset).toFixed(6),'asetpts=PTS-STARTPTS')
  if(offset>0)filters.push('adelay='+Math.round(offset*1000)+':all=1')
  filters.push('apad=whole_dur='+pictureSeconds,'atrim=duration='+pictureSeconds)
  af='[0:'+info.a.index+']'+filters.join(',')
 }else af=`anullsrc=r=${sampleRate}:cl=${channels===1?'mono':'stereo'}:d=${pictureSeconds}`
 // Apply the same reviewed timeline to both normalized tracks. Selection
 // runs after frame-rate conversion so dropped intervals leave no time gaps.
 const ranges=keeps?.map(({start,end})=>'gte(t,'+start+')*lt(t,'+end+')').join('+')
 const videoEdit=ranges?",select='"+ranges+"',setpts=N/FRAME_RATE/TB":''
 const trim=({start,end})=>'atrim=start='+start+':end='+end+',asetpts=PTS-STARTPTS'
 let sound=af
 if(keeps?.length===1)sound+=','+trim(keeps[0])
 if(keeps?.length>1){
  const pins=prefix=>keeps.map((_,i)=>'['+prefix+i+']').join('')
  sound+=',asplit='+keeps.length+pins('a')+';'
  sound+=keeps.map((range,i)=>'[a'+i+']'+trim(range)+'[t'+i+'];').join('')
  sound+=pins('t')+'concat=n='+keeps.length+':v=0:a=1'
 }
 const frameLimit=frames?',trim=end_frame='+frames:''
 const graph='[0:'+info.v.index+']'+vf+videoEdit+frameLimit+'[picture];'+sound+'[sound]'

 try{
  const before=(await stat(source)).size
  await run('ffmpeg',[
   '-nostdin','-n','-xerror',...PROBE_IN,'-threads','2','-i',source,
   '-filter_complex_threads','2','-filter_complex',graph,'-map','[picture]','-map','[sound]',
   '-map_metadata','-1','-map_chapters','-1',
   '-r',fpsExpr,
   '-c:v','libx264','-threads','2','-preset','veryfast',...(kbps?['-b:v',kbps+'k','-maxrate',kbps+'k','-bufsize',kbps*2+'k']:['-crf','20']),'-pix_fmt','yuv420p',
   '-g',String(gop),'-keyint_min',String(gop),'-sc_threshold','0',
   '-video_track_timescale',String(timescale),
   '-c:a','aac','-profile:a','aac_low','-ac',String(channels),'-ar',String(sampleRate),'-b:a','160k',
   '-movflags','+faststart','-fs',String(limit),tmp
  ],{signal,timeout:24*3600000,killSignal:'SIGKILL'})
  const after=(await stat(tmp)).size
  const check=await probeAny(tmp)
  if(after>=limit||!check.compatible)throw Error('Conformed clip failed verification.')
  if(targetProfile&&check.profile!==targetProfile){
   throw Error('Conformed clip profile ('+check.profile+') did not match channel profile ('+targetProfile+').')
  }
  await link(tmp,output)
  return {before,after,width:check.v.width,height:check.v.height,profile:check.profile}
 }finally{await unlink(tmp).catch(()=>{})}
}
