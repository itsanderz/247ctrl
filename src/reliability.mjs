import fs from 'node:fs'
import {createCheckpoint} from './vault.mjs'
import {createHash} from 'node:crypto'

// Retain only explicit, non-identifying fields, even after reloading a local file.
function sample({at,slot,confirmed,issues,elapsedMs}){
 if(!Number.isSafeInteger(at)||at<0||at>8640000000000000||!Number.isInteger(slot)||slot<1||slot>5||
    typeof confirmed!=='boolean'||!Number.isSafeInteger(elapsedMs)||elapsedMs<0||!Array.isArray(issues))return []
 return [{at,slot,confirmed,elapsedMs,issues:['freeze','silence','drift'].filter(x=>issues.includes(x))}]
}
export function journal(dir){
 const file=dir+'/receivers.json'
 let rows=[],saved=true
 try{
  if(fs.existsSync(file))rows=JSON.parse(fs.readFileSync(file)).slice(0,500).flatMap(sample)
 }catch{saved=false}
 const disk=createCheckpoint(file,'receivers',saved)
 return {
  get pending(){return disk.pending},
  view:()=>({saved:disk.saved,pending:disk.pending,rows}),
  append(entry){
   rows=[...sample(entry),...rows].slice(0,500)
   return disk.write(JSON.stringify(rows))
  }
 }
}

function recordingPath(dir,id){
 if(typeof id!=='string'||!/^[\w-]+$/.test(id))throw Error('Invalid recording ID.')
 return dir+'/'+id+'.mp4'
}
function stamp(v,s){
 if(!s.isFile()||(v.size!==undefined&&Number(s.size)!==v.size))throw Error('Recording missing or changed.')
 return [s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join('/')
}
export function identity(dir,v){
 const path=recordingPath(dir,v.id)
 const s=fs.lstatSync(path,{bigint:true})
 return {path,key:stamp(v,s),bytes:Number(s.size)}
}
export async function identityKey(dir,v){
 const path=recordingPath(dir,v.id)
 return stamp(v,await fs.promises.lstat(path,{bigint:true}))
}

// Overlap metadata reads without opening the entire library at once. Preserve
// playlist order and recheck every occurrence, including repeats and hard links.
export async function prepareQueue(dir,list,signal){
 return (await inspectQueue(dir,list,signal)).text
}
// The staging pass and the adoption pass can share a lookup plan, never
// filesystem results. Only identical path names share a lookup. Hard links
// with different names can be independently replaced.
export async function inspectQueue(dir,list,signal,coalesce=false){
 signal.throwIfAborted()
 const ids=list.map(v=>v.id),sizes=list.map(v=>v.size),keys=new Array(list.length)
 const last=coalesce?new Map():null
 for(let i=0;i<list.length;i++){
  if(list[i].quarantined)throw Error('A recording failed verification. Remove or restore it and check the library.')
  last?.set(ids[i],i)
 }
 // Visit a repeated path at its last occurrence. Keep every playlist line.
 const positions=last&&last.size<ids.length?[...last.values()].sort((a,b)=>a-b):null
 // Build the paths and retain the exact fields behind the bookmark stamps
 // while staging. The deadline pass needs neither path parsing nor formatting.
 const probes=new Array(positions?.length??ids.length)
 try{
  for(let j=0;j<probes.length;j++){
   const i=positions?positions[j]:j
   probes[j]={i,path:recordingPath(dir,ids[i]),size:sizes[i]}
  }
 }catch{throw missingRecording()}
 const bytes=positions?new Array(list.length):null
 await scanQueue(probes,signal,(p,s)=>{
  keys[p.i]=stamp(p,s)
  if(bytes)bytes[p.i]=Number(s.size)
  p.dev=s.dev
  p.ino=s.ino
  p.bytes=s.size
  p.mtimeNs=s.mtimeNs
  p.ctimeNs=s.ctimeNs
 })
 if(list.length!==ids.length)throw Error('Queue changed during preparation.')
 const lines=ids.map((id,i)=>{
  if(list[i].quarantined||list[i].id!==id||list[i].size!==sizes[i])throw Error('Queue changed during preparation.')
  if(positions){
   const index=last.get(id)
   if(sizes[i]!==undefined&&sizes[i]!==bytes[index])throw Error('A recording is missing or has changed. Check the library.')
   keys[i]=keys[index]
  }
  return "file '"+id+".mp4'\n"
 })
 return {ids,sizes,keys,probes,text:lines.join('')}
}

function missingRecording(){
 return Error('A recording is missing or has changed. Check the library.')
}
function scanQueue(probes,signal,accept){
 const n=probes.length
 const width=n>=1000&&Number(process.env.UV_THREADPOOL_SIZE)>=8?48:16
 const workers=Math.min(width,n),options={bigint:true}
 return new Promise((resolve,reject)=>{
  signal.throwIfAborted()
  if(!n)return resolve()
  // Deal one lookup from each range in turn. Adjacent names may be hard
  // links. A slow lookup must not strand the rest of its range behind it.
  const span=Math.floor(n/workers),extra=n%workers
  let cursor=0,remaining=n,finished=false
  function finish(error){
   finished=true
   signal.removeEventListener('abort',abort)
   if(arguments.length)reject(error)
   else resolve()
  }
  function abort(){finish(signal.reason)}
  function fail(){finish(missingRecording())}
  signal.addEventListener('abort',abort,{once:true})
  for(let k=0;k<workers&&!finished;k++){
   let probe
   function next(){
    const range=cursor%workers,row=Math.floor(cursor/workers)
    cursor++
    probe=probes[range*span+Math.min(range,extra)+row]
    try{fs.lstat(probe.path,options,checked)}catch{fail()}
   }
   function checked(error,stat){
    if(finished)return
    if(error)return fail()
    try{accept(probe,stat)}catch{return fail()}
    if(!--remaining)finish()
    else if(cursor<n)next()
   }
   next()
  }
 })
}

export function recheckQueue(probes,signal){
 return scanQueue(probes,signal,(p,s)=>{
  if(!s.isFile()||s.dev!==p.dev||s.ino!==p.ino||s.size!==p.bytes||
     s.mtimeNs!==p.mtimeNs||s.ctimeNs!==p.ctimeNs)throw Error('Recording changed.')
 })
}

// Without a fresh pass this is the full synchronous fallback. After one,
// recheck the edges and the in-memory state of every occurrence at adoption.
export function verifyQueue(dir,list,{keys,ids,sizes},fresh=false){
 if(list.length!==keys.length)throw Error('Queue changed during preparation.')
 for(let i=0;i<list.length;i++){
  const v=list[i]
  if(v.quarantined||v.id!==ids[i]||v.size!==sizes[i]||
     (!fresh||i===0||i===list.length-1)&&identity(dir,v).key!==keys[i]){
   throw Error('A recording changed during preparation.')
  }
 }
}

export async function verifyMedia(dir,v,seen=new Map()){
 const {path,key,bytes}=identity(dir,v)
 if(!v.digest)return {status:'unknown',bytes}
 if(!seen.has(key)){
  const sha=createHash('sha256')
  for await(const chunk of fs.createReadStream(path,{flags:fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW,highWaterMark:512*1024}))sha.update(chunk)
  if(identity(dir,v).key!==key)throw Error('Recording changed during verification.')
  seen.set(key,sha.digest('hex'))
 }
 return {status:seen.get(key)===v.digest?'verified':'changed',bytes}
}

export async function audit(dir,videos){
 const seen=new Map(),files=new Set()
 const result={checked:0,verified:0,unknown:0,failed:[],uniqueBytes:0,sharedBytes:0}
 for(const [i,v] of videos.entries()){
  result.checked++
  try{
   const {key,bytes}=identity(dir,v)
   if(files.has(key))result.sharedBytes+=bytes
   else{files.add(key);result.uniqueBytes+=bytes}
   const {status}=await verifyMedia(dir,v,seen)
   if(status==='changed')result.failed.push(i+1)
   else result[status]++
  }catch{result.failed.push(i+1)}
 }
 return result
}
