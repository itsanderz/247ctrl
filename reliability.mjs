import fs from 'node:fs'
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
 return {
  view:()=>({saved,rows}),
  append(entry){
   rows=[...sample(entry),...rows].slice(0,500)
   try{
    fs.writeFileSync(file+'.tmp',JSON.stringify(rows),{mode:0o600})
    fs.renameSync(file+'.tmp',file)
    saved=true
   }catch{saved=false}
   return saved
  }
 }
}

export function identity(dir,v){
 if(!/^[\w-]+$/.test(v.id))throw Error('Invalid recording ID.')
 const path=dir+'/'+v.id+'.mp4'
 const s=fs.lstatSync(path,{bigint:true})
 if(!s.isFile()||(v.size!==undefined&&Number(s.size)!==v.size))throw Error('Recording missing or changed.')
 return {path,key:[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join('/'),bytes:Number(s.size)}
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
