// Local only. Never persist an exception message, raw stack, arguments, path,
// machine identifier or service response. Apply the same schema on read.
const fs=require('node:fs')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const components=['server','desktop','renderer','service','playback']
const reasons=['exception','rejection','error','exit','watchdog','abnormal-exit','crashed','killed','oom','launch-failed','integrity-failure']
const codes=['Error','TypeError','RangeError','SyntaxError','ReferenceError','URIError','EADDRINUSE','EACCES','EPERM','EBUSY','ENOENT','ENOSPC','EIO','EMFILE','ENOMEM','ERR_OUT_OF_MEMORY','ERR_WORKER_OUT_OF_MEMORY','ERR_MODULE_NOT_FOUND','ERR_ASSERTION']
const files=['server.js','main.cjs','engine.cjs','updates.cjs','recovery.cjs','engine.mjs','relay.js','supervisor.js','scheduling.mjs','archive-search.mjs','archive.mjs','editorial.mjs','whisper-setup.mjs','program.mjs','library.mjs','operations.mjs','reliability.mjs','playout.mjs','maintenance.mjs','prepare.mjs']
const modes=['startup','idle','test','broadcast','unknown']
const ageLimit=14*86400000
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647?n:0
const pick=(v,allowed,fallback='unknown')=>allowed.includes(v)?v:fallback
const filename=(dir,component)=>path.join(dir,'crash-'+component+'.json')
function location(error){
 if(!error)return
 // Only V8 frame lines for known program modules. Never copy any free text.
 for(const line of String(error.stack||'').slice(0,16384).split('\n').slice(1,16)){
  const match=/^\s+at .*[\\/](\w[\w.-]*):(\d{1,6}):(\d{1,6})\)?$/.exec(line)
  if(match&&files.includes(match[1]))return {file:match[1],line:Number(match[2]),column:Number(match[3])}
 }
}
function clean(component,record){
 const {version,reason,code,frame,mode,at,repeats,uptimeSec,rssMiB,exitCode}=record
 if(!components.includes(component)||!Number.isSafeInteger(at)||at<=0)return null
 const build=typeof version==='string'&&/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(version)?version:'unknown'
 const source=files.includes(frame?.file)?{file:frame.file,line:count(frame.line),column:count(frame.column)}:null
 const group=[build,component,pick(reason,reasons),pick(code,codes),source?.file,source?.line].filter(Boolean).join('/')
 return {component,version:build,at,reason:pick(reason,reasons),code:pick(code,codes),frame:source,
  mode:pick(mode,modes),exitCode:Number.isSafeInteger(exitCode)&&Math.abs(exitCode)<=4294967295?exitCode:null,
  uptimeSec:count(uptimeSec),rssMiB:count(rssMiB),repeats:count(repeats)||1,group}
}
function read(dir,component){
 try{
  const file=filename(dir,component),stat=fs.lstatSync(file)
  if(!stat.isFile()||stat.size>2048)return
  const record=clean(component,JSON.parse(fs.readFileSync(file,'utf8')))
  if(!record||record.at>Date.now()+60000||Date.now()-record.at>ageLimit){
   fs.unlinkSync(file)
   return
  }
  return record
 }catch{}
}
function history(dir){
 return components.map(component=>read(dir,component)).filter(Boolean).sort((a,b)=>b.at-a.at)
}
function capture(dir,version,component,reason,{error,exitCode,mode}={}){
 if(!components.includes(component))return
 let tmp
 try{
  const code=codes.includes(error?.code)?error.code:error?.name
  const record=clean(component,{version,at:Date.now(),reason,mode,code,frame:location(error),
   exitCode,uptimeSec:Math.round(process.uptime()),rssMiB:Math.round(process.memoryUsage.rss()/1048576)})
  const previous=read(dir,component)
  if(previous?.group===record.group)record.repeats=Math.min(previous.repeats+1,99999)
  const file=filename(dir,component)
  tmp=file+'.'+randomUUID()+'.tmp'
  fs.writeFileSync(tmp,JSON.stringify(record),{mode:0o600,flag:'wx'})
  fs.renameSync(tmp,file)
 }catch{
  // Storage failures must never mask a crash or prevent recovery.
  if(tmp)try{fs.unlinkSync(tmp)}catch{}
 }
}
function monitor(dir,version,component,mode){
 const fatal=(error,origin)=>{
  try{
   capture(dir(),version,component,origin==='unhandledRejection'?'rejection':'exception',{error,mode:mode()})
  }catch{}
 }
 process.on('uncaughtExceptionMonitor',fatal)
 return ()=>process.off('uncaughtExceptionMonitor',fatal)
}
module.exports={capture,history,monitor,components,reasons,codes,modes,files}
