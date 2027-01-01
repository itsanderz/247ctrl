// Optional local tools. Callers resolve archive IDs to files, never to URLs or
// arbitrary command lines. No media, model names or tool logs leave the host.
import childProcess from 'node:child_process'
import {lstat,mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {isAbsolute,resolve} from 'node:path'
import {parseCaptions,toWebVtt} from './captions.mjs'
import {createModelSetup,whisperModel} from './whisper-setup.mjs'

const maxSeconds=4*3600,cliSeconds=900,maxExcerpt=120
const maxText=2*1024*1024
const cancelled=()=>new DOMException('Media job cancelled.','AbortError')
const check=signal=>{if(signal?.aborted)throw cancelled()}
const local=async path=>{
 if(typeof path!=='string'||!isAbsolute(path)||/^[/\\]{2}/.test(path))return false
 try{const info=await lstat(path);return info.isFile()&&info.size>0}catch{return false}
}
function recording(path){
 if(typeof path!=='string'||!path||/^[/\\]{2}/.test(path)||!isAbsolute(path)&&/^[\w+.-]+:/.test(path))
  throw Error('Choose a local archive recording.')
 return resolve(path)
}

// execFile bounds both output streams. Wait for close on cancellation before
// the caller can release or replace the media. Never return stderr on failure.
function run(binary,args,{signal,timeout=10000,maxBuffer=maxText,input,cwd}={}){
 check(signal)
 return new Promise((resolve,reject)=>{
  const unavailable=()=>reject(Error('Local media processing failed. Check the recording and installed tools.'))
  let child
  const stop=()=>child.kill('SIGKILL')
  try{
   child=childProcess.execFile(binary,args,{cwd,encoding:'buffer',windowsHide:true,timeout,maxBuffer,killSignal:'SIGKILL'},(err,out,log)=>{
    signal?.removeEventListener('abort',stop)
    if(signal?.aborted)return reject(cancelled())
    if(err?.killed)return reject(Error('Local media processing timed out. Try a shorter recording.'))
    if(err)return unavailable()
    resolve({out,log:log.toString('utf8')})
   })
   signal?.addEventListener('abort',stop,{once:true})
   child.stdin?.on('error',stop)
   child.stdin?.end(input)
  }catch{unavailable()}
 })
}

async function probe(){
 try{
  const [{out}]=await Promise.all([run('ffmpeg',['-hide_banner','-filters']),run('ffprobe',['-version'])])
  const list=out.toString(),signature=/\s+signature\s+N->V/.test(list)
  if(/\s+whisper\s+A->A/.test(list))return {signature,engine:'ffmpeg'}
  try{
   await run('whisper-cli',['--help'],{timeout:5000})
   return {signature,engine:'whisper-cli'}
  }catch{return {signature,engine:null}}
 }catch{return {signature:false,engine:null}}
}

let filters,refreshAt=0
function tools(){
 if(!filters||performance.now()>=refreshAt){
  refreshAt=performance.now()+30000
  filters=probe()
 }
 return filters
}

export function createWhisperSetup({dir}){
 return createModelSetup({dir,probe:tools})
}

export async function mediaCapabilities({dir}={}){
 const [{signature,engine},model]=await Promise.all([tools(),whisperModel(dir)])
 return {signature,whisper:!!(engine&&model.path)}
}

const file=path=>['-protocol_whitelist','file','-f','mov','-i',path]
async function duration(path,signal){
 check(signal)
 if(!await local(path))throw Error('Choose a local archive recording.')
 const {out}=await run('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',...file(path)],{signal,maxBuffer:8192})
 const seconds=Number(out)
 if(!Number.isFinite(seconds)||seconds<=0)throw Error('Recording duration unavailable.')
 return seconds
}
const base=['-hide_banner','-nostdin','-nostats','-filter_threads','1','-filter_complex_threads','1']
const input=(path,seconds)=>['-threads','2','-t',String(seconds),...file(path)]

// There are two parsers here, the individual filter options and the graph.
// Model paths are server-controlled, including the verified local drop-in.
const escapeOption=value=>value.replace(/[\\':]/g,'\\$&').replace(/[\\'[\],;]/g,'\\$&')

export async function transcribe(path,{signal,original=false,dir}={}){
 check(signal)
 path=recording(path)
 const [{engine},{path:model}]=await Promise.all([tools(),whisperModel(dir)])
 check(signal)
 if(!engine||!model)throw Error('Configure a local Whisper model and install FFmpeg with whisper or whisper-cli.')
 const seconds=await duration(path,signal)
 const cli=engine==='whisper-cli',limit=cli?cliSeconds:maxSeconds
 if(seconds>limit)throw Error(cli?'Choose up to 15 minutes for whisper-cli.':'Choose up to four hours for transcription.')
 const args=[...base,'-loglevel','error',...input(path,limit),'-map','0:a:0','-vn']
 let raw
 if(cli){
  // The CLI buffers its input. Cap the 16 kHz mono PCM before handing off.
  const {out:wav}=await run('ffmpeg',[...args,'-ac','1','-ar','16000','-c:a','pcm_s16le','-f','wav','pipe:1'],
   {signal,timeout:120000,maxBuffer:32000*limit+65536})
  // Recent whisper-cli suppresses terminal output when the input is '-'.
  // Ask for SRT explicitly. Older builds may write '-.srt' instead of stdout.
  const cwd=await mkdtemp(resolve(tmpdir(),'247-whisper-'))
  try{
   const {out}=await run('whisper-cli',['-m',model,'-l','auto','-ng','-t','2','-np','-f','-','-osrt','-of','-'],{signal,input:wav,cwd,timeout:1800000})
   check(signal)
   const sidecar=resolve(cwd,'-.srt')
   if(await local(sidecar)){
    if((await lstat(sidecar)).size>maxText)throw Error('Transcript exceeds 2 MiB.')
    raw=await readFile(sidecar,'utf8')
   }else raw=out.toString()
  }finally{await rm(cwd,{recursive:true,force:true,maxRetries:3})}
 }else{
  const filter="whisper=model="+escapeOption(model)+":queue=10:use_gpu=0:format=srt:destination='pipe\\:1'"
  const {out}=await run('ffmpeg',[...args,'-af',filter,'-f','null','-'],{signal,timeout:3600000})
  raw=out.toString()
 }
 check(signal)
 // Editorial needs the actual timed text so the operator can inspect skipped
 // blocks before publishing. Standalone callers receive canonical WebVTT.
 return original?raw:toWebVtt(parseCaptions(raw))
}

const unknown=()=>({status:'unknown',offsetSec:null,frames:0})
export async function matchExcerpt(pathShort,pathLong,{signal}={}){
 check(signal)
 pathShort=recording(pathShort)
 pathLong=recording(pathLong)
 if(!(await tools()).signature)throw Error('Install an FFmpeg build with the signature filter.')
 const short=await duration(pathShort,signal),long=await duration(pathLong,signal)
 if(short>maxExcerpt||long>maxSeconds)throw Error('Compare an excerpt up to two minutes with a recording up to four hours.')
 if(short>long||short<3)return unknown()
 // Feed the shorter stream first. Some FFmpeg versions finish without any
 // comparison when the final input ends first. Match reports name a pair of
 // corresponding frames, not necessarily the beginning of the excerpt.
 const normalize='setpts=PTS-STARTPTS,fps=12,scale=160:96:flags=bicubic,format=yuv420p'
 const graph='[0:v:0]'+normalize+'[a];[1:v:0]'+normalize+'[b];[a][b]signature=nb_inputs=2:detectmode=full'
 const {log}=await run('ffmpeg',[...base,'-loglevel','info',...input(pathShort,maxExcerpt),...input(pathLong,maxSeconds),
  '-filter_complex',graph,'-an','-f','null','-'],{signal,timeout:120000,maxBuffer:256*1024})
 const match=log.match(/^\[Parsed_signature_\d+ @ [^\]\r\n]+\] matching of video 0 at ([\d.]+) and 1 at ([\d.]+), (\d+) frames matching\r?$/m)
 if(!match){
  if(/^\[Parsed_signature_\d+ @ [^\]\r\n]+\] no matching of video 0 and 1\r?$/m.test(log))return {...unknown(),status:'different'}
  return unknown()
 }
 const offset=Number(match[2])-Number(match[1]),frames=Number(match[3])
 if(!Number.isFinite(offset)||offset<-.1||offset+short>long+.25||frames<Math.max(30,short*12*.8))return unknown()
 return {status:'match',offsetSec:Math.max(0,Math.round(offset*1000)/1000),frames}
}
