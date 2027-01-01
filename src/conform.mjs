import {execFile,spawn} from 'node:child_process'
import {promisify} from 'node:util'
import {stat,statfs,unlink,link,open} from 'node:fs/promises'
import {randomUUID,createHash} from 'node:crypto'
import {resolve,dirname} from 'node:path'

const execute=promisify(execFile)
async function run(command,args,options){
 options.signal?.throwIfAborted()
 const job=execute(command,args,{windowsHide:true,...options})
 // Abort can reject execFile before a Windows child releases its file handles.
 const closed=new Promise(resolve=>job.child.once('close',resolve))
 try{return await job}finally{await closed}
}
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

export async function probeAny(file,signal){
 const {stdout}=await run('ffprobe',[...PROBE_IN,'-show_data_hash','sha256','-show_streams','-show_format','-of','json',file],{timeout:30000,signal})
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
 const matchingTracks=Boolean(
  format.format_name?.split(',').includes('mov')&&
  v.codec_name==='h264'&&
  ['yuv420p','yuvj420p'].includes(v.pix_fmt)&&
  a&&a.codec_name==='aac'&&a.profile==='LC'&&
  [1,2].includes(a.channels)&&['44100','48000'].includes(String(a.sample_rate))&&
  Math.abs(offset)<=0.1&&!endMismatch&&
  streams.length===2
 )
 return {v,a,streams,duration:+format.duration,pictureSeconds,offset,compatible:matchingTracks&&streams[0]===v,
  audioFirst:matchingTracks&&streams[0]===a,profile:a?profileOf(v,a):null}
}

export function needsConform(info,targetProfile){
 if(!info.compatible)return true
 if(!targetProfile)return false
 return info.profile!==targetProfile
}

// A container key flag alone does not establish that a splice can start here.
// Accept a length-prefixed H.264 IDR after a short run of optional headers.
async function startsWithIdr(handle,position,size){
 if(!Number.isSafeInteger(position)||position<0)return false
 const buf=Buffer.alloc(Math.min(4096,size))
 const {bytesRead}=await handle.read(buf,0,buf.length,position)
 for(let i=0;i+5<=bytesRead;){
  const length=buf.readUInt32BE(i),type=buf[i+4]&31
  if(!length||i+4+length>size||buf[i+4]&128)return false
  if(type===5)return true
  if(![6,7,8,9].includes(type))return false
  i+=4+length
 }
 return false
}

// Compare ordered packets per track. File offsets and interleaving may change,
// but the payload, timestamps, flags and all side data (including priming) may not.
async function packetDigest(file,{v,a,profile},signal){
 const {fpsNum,fpsDen,timescale}=parseProfile(profile)
 const ticks=timescale*fpsDen/fpsNum,gop=Math.floor(2*fpsNum/fpsDen)
 const reject=()=>{throw Error('Recording requires encoding.')}
 if(!Number.isSafeInteger(ticks)||ticks<=0||gop<1||v.duration_ts!==ticks*Number(v.nb_frames))reject()
 const video=createHash('sha256'),audio=createHash('sha256'),pending=new Set()
 let frames=0,samples=0,packets=0,next=0,dts,lastKey=-1
 const handle=await open(file,'r')
 try{
  for await(const block of packetBlocks(file,signal)){
   const p=Object.fromEntries(block.split('\n').map(line=>line.split('=')))
   const pts=Number(p.pts),duration=Number(p.duration),size=Number(p.size)
   if(!/^SHA256:[0-9a-f]{64}$/.test(p.data_hash)||!Number.isSafeInteger(size)||size<=0||
      ![pts,Number(p.dts),duration].every(Number.isSafeInteger)||duration<=0)reject()
   const record=block.replace(/^pos=\d+\n/m,'')
   if(p.codec_type==='video'){
    // DTS must advance uniformly. Permit B-frame reordering but never a
    // duplicate, missing or off-grid presentation time.
    const index=pts/ticks
    if(!Number.isSafeInteger(index)||index<next||index>next+16||pending.has(index)||
       duration!==ticks||frames&&+p.dts!==dts||!/^[K_]_+$/.test(p.flags)||p.side_data_type)reject()
    if(p.flags.startsWith('K')){
     if(index!==frames||lastKey>=0&&frames-lastKey>gop||!await startsWithIdr(handle,Number(p.pos),size))reject()
     lastKey=frames
    }
    if(lastKey<0||frames-lastKey>=gop)reject()
    pending.add(index)
    while(pending.delete(next))next++
    dts=+p.dts+ticks
    frames++
    video.update(record)
   }else if(p.codec_type==='audio'){
    if(!packets&&pts===-1024&&p.side_data_type==='Skip Samples'&&+p.skip_samples===1024&&+p.discard_padding===0){
     if(duration!==1024)reject()
    }else{
     if(!/^K_+$/.test(p.flags)||p.side_data_type||pts!==samples||duration!==Math.min(1024,a.duration_ts-samples))reject()
     samples+=duration
    }
    if(+p.dts!==pts||!/^K[D_]*$/.test(p.flags))reject()
    packets++
    audio.update(record)
   }else reject()
  }
 }finally{await handle.close()}
 if(next!==frames||frames!==+v.nb_frames||packets!==+a.nb_frames||samples!==a.duration_ts)reject()
 return video.digest('hex')+audio.digest('hex')
}

// Stream the probe output so an hours-long import cannot fill execFile's buffer.
async function* packetBlocks(file,signal){
 signal?.throwIfAborted()
 const child=spawn('ffprobe',[...PROBE_IN,'-f','mov','-show_packets','-show_entries',
  'packet=codec_type,pts,dts,duration,size,pos,flags,data_hash:packet_side_data',
  '-show_data_hash','sha256','-of','default',file],
  {windowsHide:true,stdio:['ignore','pipe','pipe'],signal,timeout:24*3600000,killSignal:'SIGKILL'})
 let failed=false,tail=''
 child.once('error',()=>{failed=true})
 child.stderr.on('data',()=>{failed=true})
 const closed=new Promise(resolve=>child.once('close',resolve))
 try{
  for await(const chunk of child.stdout){
   signal?.throwIfAborted()
   const blocks=(tail+chunk.toString()).split('[/PACKET]')
   tail=blocks.pop()
   if(tail.length>8192)throw Error('Unexpected packet metadata.')
   for(const block of blocks)yield block.trim().replaceAll('\r','')
  }
  if(await closed!==0||failed||tail.trim())throw Error('Packet verification failed.')
 }finally{
  if(child.exitCode===null)child.kill('SIGKILL')
  await closed
 }
}

async function reorder(source,tmp,info,timescale,limit,signal){
 const {v,a}=info
 if(v.pix_fmt!=='yuv420p'||v.sample_aspect_ratio!=='1:1'||v.field_order!=='progressive'||
    v.time_base!=='1/'+timescale||+v.nal_length_size!==4||v.r_frame_rate!==v.avg_frame_rate||
    a.time_base!=='1/'+a.sample_rate||v.start_pts!==0||a.start_pts!==0||v.side_data_list||a.side_data_list||
    !a.extradata_hash||!v.extradata_hash||a.duration_ts*timescale!==v.duration_ts*Number(a.sample_rate))return false
 const original=await packetDigest(source,info,signal)
 await run('ffmpeg',['-nostdin','-n','-xerror',...PROBE_IN,'-f','mov','-i',source,
  '-map','0:v:0','-map','0:a:0','-map_metadata','-1','-map_chapters','-1','-c','copy',
  '-video_track_timescale',String(timescale),'-movflags','+faststart','-fs',String(limit),tmp],
  {signal,timeout:24*3600000,killSignal:'SIGKILL'})
 const check=await probeAny(tmp,signal)
 const keys=['extradata_hash','start_pts','duration_ts','time_base','nb_frames','initial_padding',
  'channel_layout','sample_aspect_ratio','field_order','color_range','color_space','color_transfer','color_primaries']
 return check.compatible&&check.profile===info.profile&&check.duration===info.duration&&
  keys.every(k=>v[k]===check.v[k]&&a[k]===check.a[k])&&
  original===await packetDigest(tmp,check,signal)&&check
}

// Silently conform any video (MP4/MKV/MOV/WebM, mismatched FPS, audio, timescale,
// or missing audio track) into the exact H.264/AAC profile required by Clip 1 so
// stream-copy playout works seamlessly without rejecting the creator's library.
export async function conform(source,output,targetProfile=null,signal,keeps=null,kbps=0,frames=null){
 source=resolve(source);output=resolve(output)
 const info=await probeAny(source,signal)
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
  const expected=targetProfile||[width,height,fpsExpr,'1',timescale,sampleRate,channels].join('/')
  let reordered
  if(!keeps&&!kbps&&!frames&&before<limit&&info.audioFirst&&info.profile===expected){
   try{reordered=await reorder(source,tmp,info,timescale,limit,signal)}
   catch{signal?.throwIfAborted()}
   if(!reordered)await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e})
  }
  if(!reordered)await run('ffmpeg',[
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
  const check=reordered||await probeAny(tmp,signal)
  if(after>=limit||!check.compatible)throw Error('Conformed clip failed verification.')
  if(targetProfile&&check.profile!==targetProfile){
   throw Error('Conformed clip profile ('+check.profile+') did not match channel profile ('+targetProfile+').')
  }
  signal?.throwIfAborted()
  await link(tmp,output)
  return {before,after,width:check.v.width,height:check.v.height,profile:check.profile,reordered:Boolean(reordered)}
 }finally{await unlink(tmp).catch(()=>{})}
}
