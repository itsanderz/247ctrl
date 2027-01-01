// One opt-in model download per private station. All network destinations,
// filenames and expected bytes are fixed here, never supplied by a client.
import {createHash,randomUUID} from 'node:crypto'
import {access,link,lstat,open,rm,statfs} from 'node:fs/promises'
import {constants} from 'node:fs'
import {isAbsolute,resolve} from 'node:path'

// https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-tiny.en.bin
const filename='ggml-tiny.en.bin'
const url='https://huggingface.co/ggerganov/whisper.cpp/resolve/main/'+filename
const tiny={size:77704715,sha256:'921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f'}
const invalidOverride='Check WHISPER_MODEL. Choose a readable local model file using its absolute path, or unset it and restart.'
const badDownload='The Whisper model failed verification. Retry or place the official ggml-tiny.en.bin in the data directory.'
const badModel='Check ggml-tiny.en.bin in the data directory. Choose the official Tiny English model or move the existing file before installing.'
const badEngine='Install FFmpeg with the whisper filter or put whisper-cli on PATH. Check that FFmpeg and ffprobe are available.'
const cannotSave='Could not save the Whisper model. Check disk space, write permissions and hard link support, or place ggml-tiny.en.bin in the data directory.'
const unavailable='Could not download the Whisper model. Check network access to Hugging Face or place ggml-tiny.en.bin in the data directory.'
const verifiedMessage='Local transcription ready with Whisper Tiny English.'
class SetupError extends Error {}
const identity=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join('/')

// Verify the official drop-in once per file revision. Re-check the identity
// after reading to avoid trusting a replacement made during verification.
let cached
async function verify(path,file,key,artifact){
 try{
  if(identity(await file.stat({bigint:true}))!==key)return false
  const hash=createHash('sha256')
  for await(const chunk of file.createReadStream({autoClose:false,end:artifact.size-1}))hash.update(chunk)
  return hash.digest('hex')===artifact.sha256&&identity(await lstat(path,{bigint:true}))===key
 }finally{await file.close()}
}
export async function whisperModel(dir,artifact=tiny){
 const custom=process.env.WHISPER_MODEL
 if(!custom&&!dir)return {model:'missing'}
 const path=custom||resolve(dir,filename)
 try{
  if(!isAbsolute(path)||/^[/\\]{2}/.test(path))return {model:'invalid'}
  const info=await lstat(path,{bigint:true})
  if(!info.isFile()||!info.size)return {model:'invalid'}
  await access(path,constants.R_OK)
  if(custom)return {model:'custom',path}
  if(info.size!==BigInt(artifact.size))return {model:'invalid'}
  const key=identity(info)
  if(cached?.key!==key||cached.path!==path||cached.artifact!==artifact){
   const result=open(path,'r').then(file=>verify(path,file,key,artifact))
   cached={key,path,artifact,result}
   result.catch(()=>{if(cached?.result===result)cached=null})
  }
  if(await cached.result)return {model:'verified',path}
 }catch(error){if(!custom&&error.code==='ENOENT')return {model:'missing'}}
 return {model:'invalid'}
}

function trusted(target){
 const host=target.hostname
 return target.protocol==='https:'&&!target.port&&!target.username&&!target.password&&
  (host==='huggingface.co'||host==='cas-bridge.xethub.hf.co'||host.endsWith('.cdn.hf.co')||
   /^cdn-lfs(?:-[a-z]+-\d+)?\.hf\.co$/.test(host))
}
async function modelStream(fetchImpl,signal,size){
 let target=new URL(url)
 for(let hops=0;hops<=4&&trusted(target);hops++){
  signal.throwIfAborted()
  const res=await fetchImpl(target.href,{redirect:'manual',credentials:'omit',referrerPolicy:'no-referrer',signal})
  if(res.status===200&&res.body){
   const length=res.headers.get('content-length')
   if(length===null||Number(length)===size)return res.body
   await res.body.cancel()
   throw new SetupError(badDownload)
  }
  await res.body?.cancel()
  if(![301,302,303,307,308].includes(res.status)||!res.headers.get('location'))break
  target=new URL(res.headers.get('location'),target)
 }
 throw new SetupError(unavailable)
}

async function install(dir,job,fetchImpl,artifact,signal){
 const dst=resolve(dir,filename),temp=resolve(dir,'.whisper-'+randomUUID()+'.part')
 const disk=await statfs(dir)
 if(disk.bavail*disk.bsize<artifact.size)throw new SetupError(cannotSave)
 signal.throwIfAborted()
 const file=await open(temp,'wx',0o600)
 try{
  const body=await modelStream(fetchImpl,signal,artifact.size)
  for await(const chunk of body){
   signal.throwIfAborted()
   if(job.bytes+chunk.length>artifact.size)throw new SetupError(badDownload)
   await file.writeFile(chunk,{signal})
   job.bytes+=chunk.length
  }
  if(job.bytes!==artifact.size)throw new SetupError(badDownload)
  job.phase='verifying'
  await file.sync()
  // Re-read the actual saved bytes before exposing the final filename.
  const key=identity(await file.stat({bigint:true}))
  if(!await verify(temp,await open(temp,'r'),key,artifact))throw new SetupError(badDownload)
  signal.throwIfAborted()
  // Unlike rename, link atomically refuses to replace a concurrent drop-in.
  await link(temp,dst)
 }finally{
  await file.close().finally(()=>rm(temp,{force:true,maxRetries:3}))
 }
}

// probe only checks local binaries. Dependency injection is for offline tests.
export function createModelSetup({dir,probe,fetchImpl=fetch,artifact=tiny,timeout=600000}){
 let active,error='',generation=0
 async function status(){
  const {signature,engine}=await probe()
  // Removing the temporary hard link changes the published file's ctime.
  // Never verify that intermediate identity or carry it into a ready result.
  const revision=generation
  const record=active?{model:'missing'}:await whisperModel(dir,artifact)
  if(revision!==generation)return status()
  const {model}=record
  const whisper=!!(engine&&record.path)
  const canInstall=!!engine&&!active&&model==='missing'
  const phase=active?.phase||(whisper?'ready':error&&canInstall?'failed':'idle')
  const message=phase==='verifying'?'Verifying Whisper model…':
   phase==='downloading'?'Downloading Whisper Tiny English…':
   model==='invalid'?(process.env.WHISPER_MODEL?invalidOverride:badModel):
   !engine?badEngine:whisper?(model==='verified'?verifiedMessage:'Local transcription ready with WHISPER_MODEL.'):
   error||'Install Whisper Tiny English or place ggml-tiny.en.bin in the data directory.'
  const bytes=active?.bytes??(model==='verified'?artifact.size:0)
  return {signature,whisper,setup:{engine,model,phase,canInstall,bytes,total:artifact.size,message}}
 }
 async function start(confirm){
  if(confirm!==true)throw Error('Confirm the Whisper Tiny English download first.')
  const revision=generation
  const info=await status()
  if(active||revision!==generation)throw Error('Whisper setup changed. Refresh the status.')
  if(!info.setup.canInstall)throw Error(info.setup.message)
  generation++
  error=''
  const job=active={phase:'downloading',bytes:0,controller:new AbortController()}
  const signal=AbortSignal.any([job.controller.signal,AbortSignal.timeout(timeout)])
  job.done=install(dir,job,fetchImpl,artifact,signal).catch(e=>{
   if(job.controller.signal.aborted)return
   if(signal.aborted)error='The Whisper download timed out. Retry or place ggml-tiny.en.bin in the data directory.'
   else if(e instanceof SetupError)error=e.message
   else error=e.code?cannotSave:unavailable
  }).finally(()=>{active=null})
  return status()
 }
 async function shutdown(){
  generation++
  active?.controller.abort()
  await active?.done
 }
 async function cancel(){
  await shutdown()
  error=''
  return status()
 }
 return {status,start,cancel,shutdown,get active(){return !!active}}
}
