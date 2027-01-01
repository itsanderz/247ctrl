// Loaded only by the disposable stress host and its search workers. Never
// modify the actual service's worker setup or require an operator data path.
import fs from 'node:fs'
import processes from 'node:child_process'
import {Transform} from 'node:stream'
import {syncBuiltinESMExports} from 'node:module'
import {setTimeout as wait} from 'node:timers/promises'
import threads,{isMainThread,workerData} from 'node:worker_threads'

// Delay only the disposable playlist pipe, never the event loop or the
// downstream receivers. Keep the gate from becoming another read-ahead buffer.
export function stallReader(){
 let stalls=0
 const {spawn}=processes
 processes.spawn=function(file,args,...options){
  const child=spawn(file,args,...options)
  if(file==='ffmpeg'&&args.includes('concat')&&args.at(-1)==='pipe:1'){
   let due=performance.now()+3000
   child.stdout=child.stdout.pipe(new Transform({highWaterMark:1,transform(chunk,encoding,done){
    if(performance.now()<due)return done(null,chunk)
    setTimeout(()=>{
     stalls++
     due=performance.now()+3000
     done(null,chunk)
    },195)
   }}))
  }
  return child
 }
 syncBuiltinESMExports()
 return ()=>stalls
}

export function installDelays(){
 const counters=new Int32Array(new SharedArrayBuffer(3*Int32Array.BYTES_PER_ELEMENT))
 // Preload this module before the archive captures its filesystem functions.
 // Count completed injections across retirement so a bypass cannot pass.
 const {Worker}=threads
 threads.Worker=class extends Worker {
  constructor(script,options){
   if(!options?.workerData?.archiveSearch){super(script,options);return}
   super(script,{...options,execArgv:[...(options.execArgv||[]),'--import',import.meta.url],
    workerData:{...options.workerData,delays:counters}})
  }
 }
 syncBuiltinESMExports()
 const open=fs.promises.open
 fs.promises.open=async function(file,...args){
  const handle=await open.call(this,file,...args)
  const kind=String(file).match(/\.json\.(history|activity)-/)?.[1]
  if(kind){
   const sync=handle.sync.bind(handle)
   handle.sync=async()=>{
    await wait(800)
    Atomics.add(counters,kind==='history'?1:2,1)
    return sync()
   }
  }
  return handle
 }
 return ()=>({opens:Atomics.load(counters,0),history:Atomics.load(counters,1),activity:Atomics.load(counters,2)})
}

if(!isMainThread&&workerData?.archiveSearch&&workerData.delays){
 const open=fs.open
 fs.open=function(file,...args){
  const match=String(file).match(/clip(\d+)\.vtt$/)
  if(!match||Number(match[1])%100>=8)return open.call(this,file,...args)
  setTimeout(()=>{
   Atomics.add(workerData.delays,0,1)
   open.call(this,file,...args)
  },9)
 }
}

import {subscribe} from 'node:diagnostics_channel'
import {parentPort} from 'node:worker_threads'
import {parser} from '../src/relay.js'

// Only the disposable host installs this preload. Observe the actual engine
// thread so a blocked dashboard cannot create a fictitious publisher stall.
export function observeEngine(slowReader,attach){
 const {Worker}=threads
 threads.Worker=class extends Worker {
  constructor(script,options){
   if(!options?.workerData?.playoutEngine){super(script,options);return}
   super(script,{...options,execArgv:['--import',import.meta.url],
    workerData:{...options.workerData,measure:true,slowReader}})
   attach(this)
  }
 }
 syncBuiltinESMExports()
}

if(!isMainThread&&workerData?.playoutEngine&&workerData.measure){
 const stalls=workerData.slowReader?stallReader():()=>0
 const now=()=>performance.now()
 // Measure the blocking part of spawn, before the child's asynchronous
 // 'spawn' event. Never forward arguments, file names or destination URLs.
 if(workerData.traceReaderLaunches){
  const spawn=processes.spawn
  processes.spawn=function(file,args,...options){
   if(file!=='ffmpeg'||!args.includes('concat'))return spawn.call(this,file,args,...options)
   const start=now()
   try{return spawn.call(this,file,args,...options)}
   finally{parentPort.postMessage({readerLaunch:{at:Math.round(performance.timeOrigin+start),ms:now()-start}})}
  }
  syncBuiltinESMExports()
 }
 let media={}
 function record(peaks,key,t,ms,detail){
  if(!peaks[key]||ms>peaks[key].ms)peaks[key]={at:Math.round(performance.timeOrigin+t),ms,...detail}
 }
 // Observe completed input tags and writes to each publisher independently.
 // A shared receiver delay alone cannot distinguish these two stages.
 function track(stage){
  const last={}
  return tag=>{
   if(tag.length<=13||tag[12]!==1||(tag[0]!==8&&tag[0]!==9))return
   const key=stage+(tag[0]===8?'Audio':'Video'),t=now()
   const dts=tag.readUIntBE(4,3)+tag[7]*2**24
   const prev=last[key]
   if(prev)record(media,key,prev.t,t-prev.t,{dts,step:(dts-prev.dts)>>>0})
   last[key]={t,dts}
  }
 }
 subscribe('child_process',({process:child})=>{
  child.once('spawn',()=>{
   if(child.spawnargs.at(-1)==='pipe:1'&&child.spawnargs.includes('concat'))
    child.stdout.prependListener('data',parser(track('reader')))
   if(child.spawnargs.includes('pipe:0')&&child.stdin){
    const observe=track('publisher'),write=child.stdin.write
    child.stdin.write=function(tag,...args){
     observe(tag)
     return write.call(this,tag,...args)
    }
   }
  })
 })
 setInterval(()=>{
  parentPort.postMessage({measurement:{peaks:media,stalls:stalls()}})
  media={}
 },200).unref()
}
