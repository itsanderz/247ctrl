import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {stat,statfs,unlink,link} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {resolve,dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
const run=promisify(execFile)
const input=['-v','error','-protocol_whitelist','file','-f','mov']
export async function inspect(path){
 const {stdout}=await run('ffprobe',[...input,'-show_streams','-show_format','-of','json',path],{timeout:30000})
 const {streams,format}=JSON.parse(stdout)
 const v=streams.find(x=>x.codec_type==='video'),a=streams.find(x=>x.codec_type==='audio')
 if(!v||v.disposition.attached_pic||!a||streams.length!==2||!(+format.duration>0))throw Error('Choose one video and one audio track.')
 return {v,a,duration:+format.duration}
}

// Never overwrite the input or an existing destination. Stage on the target filesystem.
export async function prepare(source,output,preset,signal){
 if(!['1080','720'].includes(preset))throw Error('Choose 1080 or 720.')
 source=resolve(source);output=resolve(output)
 const {v,a,duration}=await inspect(source)
 if(['smpte2084','arib-std-b67'].includes(v.color_transfer)||v.color_primaries==='bt2020'||v.side_data_list?.some(s=>s.rotation))
  throw Error('Convert HDR or rotated material to SDR landscape before optimization.')
 if(v.width<v.height||v.sample_aspect_ratio&&!['1:1','N/A'].includes(v.sample_aspect_ratio))throw Error('Use landscape video with square pixels.')
 const height=Number(preset),width=height===720?1280:1920
 const before=(await stat(source)).size
 const disk=await statfs(dirname(output))
 const limit=Math.min(1e11,Math.floor(disk.bavail*disk.bsize-1e9))
 if(limit<1e6)throw Error('Keep at least 1 GB free for staging.')
 const tmp=output+'.'+randomUUID()+'.mp4'
 const audio=a.codec_name==='aac'&&a.profile==='LC'&&[1,2].includes(a.channels)&&['44100','48000'].includes(a.sample_rate)?['-c:a','copy']:['-c:a','aac','-ac','2','-ar','48000','-b:a','160k']
 try{
  await run('ffmpeg',['-nostdin','-n','-xerror',...input,'-threads','2','-i',source,
   '-map','0:v:0','-map','0:a:0','-map_metadata','-1','-map_chapters','-1',
   '-vf',`scale=${Math.min(width,v.width)}:${Math.min(height,v.height)}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,setsar=1`,
   '-c:v','libx264','-threads','2','-preset','fast','-crf','19','-pix_fmt','yuv420p',
   '-force_key_frames','expr:gte(t,n_forced*2)','-fps_mode','passthrough',...audio,'-fs',String(limit),tmp],
   {signal,timeout:24*3600000,killSignal:'SIGKILL'})
  const after=(await stat(tmp)).size,check=await inspect(tmp)
  if(after>=limit||Math.abs(check.duration-duration)>0.2||check.v.width>width||check.v.height>height)
   throw Error('Incomplete conversion or size limit reached.')
  if(after>=before&&v.width<=width&&v.height<=height)throw Error('No storage savings. Use the original.')
  await link(tmp,output)
  return {before,after,width:check.v.width,height:check.v.height}
 }finally{await unlink(tmp).catch(()=>{})}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{console.log(await prepare(...process.argv.slice(2,5)))}
 catch(e){console.error(e.code?'Conversion failed. Check FFmpeg, disk and output filename.':e.message);process.exitCode=1}
}
