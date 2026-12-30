import fs from 'node:fs'
import path from 'node:path'
import {pipeline} from 'node:stream/promises'
import {Transform} from 'node:stream'
import {createHash,randomUUID} from 'node:crypto'
import {probeAny,needsConform} from './conform.mjs'

const VIDEO_EXT=/\.(mp4|m4v|mov|mkv|webm)$/i

export function allowedRoots(env=process.env.MEDIA_LIBRARY_DIRS){
 if(!env||typeof env!=='string')return []
 return env.split(path.delimiter)
  .map(s=>s.trim()).filter(Boolean)
  .map(p=>{try{return fs.realpathSync(p)}catch{return null}})
  .filter(p=>p&&fs.statSync(p).isDirectory())
}

export function resolveSafeLibraryFile(rootDir,relPath){
 const root=fs.realpathSync(rootDir)
 const candidate=path.resolve(root,String(relPath||''))
 const real=fs.realpathSync(candidate)
 if(real!==root&&!real.startsWith(root+path.sep))throw Error('Path escapes configured library root.')
 if(!fs.statSync(real).isFile())throw Error('Selected item is not a file.')
 if(!VIDEO_EXT.test(real))throw Error('Unsupported media file extension.')
 return real
}

// Read-only scan of an existing local archive / NAS / Storage Box directory.
// Never mutates or deletes original recordings.
export async function scanLibraryRoot(rootDir,targetProfile=null,maxFiles=120){
 const root=fs.realpathSync(rootDir)
 const entries=fs.readdirSync(root,{withFileTypes:true})
 const results=[]
 for(const entry of entries){
  if(results.length>=maxFiles)break
  if(!entry.isFile()&&!entry.isSymbolicLink())continue
  if(!VIDEO_EXT.test(entry.name))continue
  let real
  try{real=resolveSafeLibraryFile(root,entry.name)}catch{continue}
  const st=fs.statSync(real)
  if(st.size<=0||st.size>100e9)continue
  try{
   const info=await probeAny(real)
   results.push({
    name:entry.name,
    relPath:entry.name,
    size:st.size,
    duration:Math.round(info.duration),
    profile:info.profile,
    compatible:!needsConform(info,targetProfile)
   })
  }catch{
   results.push({name:entry.name,relPath:entry.name,size:st.size,duration:0,profile:null,compatible:false,unreadable:true})
  }
 }
 return {root:path.basename(root),count:results.length,files:results}
}

// Zero-Storage Rolling LRU Edge Cache for remote HTTPS / S3 / R2 object URLs.
// Keeps only a bounded working set on local SSD so large archives run on small VPS disks.
export function createEdgeCache(cacheDir,{maxBytes=20e9,fetchImpl=fetch}={}){
 fs.mkdirSync(cacheDir,{recursive:true})
 const metaFile=path.join(cacheDir,'index.json')
 let entries=[]
 try{
  const raw=JSON.parse(fs.readFileSync(metaFile,'utf8'))
  if(Array.isArray(raw))entries=raw.filter(e=>e&&typeof e.key==='string'&&fs.existsSync(path.join(cacheDir,e.file)))
 }catch{}

 function save(){
  fs.writeFileSync(metaFile+'.tmp',JSON.stringify(entries),{mode:0o600,flush:true})
  fs.renameSync(metaFile+'.tmp',metaFile)
 }

 function totalBytes(){return entries.reduce((s,e)=>s+(e.size||0),0)}

 function evict(needed=0,keepKey=''){
  entries.sort((a,b)=>a.lastUsed-b.lastUsed)
  while(entries.length&&totalBytes()+needed>maxBytes){
   const idx=entries.findIndex(e=>e.key!==keepKey)
   if(idx<0)break
   const [removed]=entries.splice(idx,1)
   fs.rmSync(path.join(cacheDir,removed.file),{force:true})
  }
  save()
 }

 function validateRemoteUrl(urlStr){
  const u=new URL(urlStr)
  if(u.protocol!=='https:'&&u.protocol!=='http:')throw Error('Use an HTTPS media URL.')
  if(u.username||u.password)throw Error('Credentials in URL are not allowed.')
  return u
 }

 async function getOrFetch(key,urlStr,signal){
  const existing=entries.find(e=>e.key===key&&fs.existsSync(path.join(cacheDir,e.file)))
  if(existing){
   existing.lastUsed=Date.now();save()
   return {path:path.join(cacheDir,existing.file),hit:true,size:existing.size,digest:existing.digest}
  }
  const url=validateRemoteUrl(urlStr)
  const res=await fetchImpl(url,{redirect:'error',signal})
  if(!res.ok||!res.body)throw Error('Remote media fetch failed ('+res.status+').')
  const file=randomUUID()+'.mp4'
  const tmp=path.join(cacheDir,file+'.part')
  const finalPath=path.join(cacheDir,file)
  let bytes=0
  const hash=createHash('sha256')
  const guard=new Transform({
   transform(chunk,_,next){
    bytes+=chunk.length
    if(bytes>maxBytes){next(Error('Remote file exceeds edge cache capacity.'));return}
    hash.update(chunk);next(null,chunk)
   }
  })
  try{
   await pipeline(res.body,guard,fs.createWriteStream(tmp,{flags:'wx'}))
   evict(bytes,key)
   fs.renameSync(tmp,finalPath)
   const digest=hash.digest('hex')
   entries.push({key,file,size:bytes,digest,lastUsed:Date.now()})
   save()
   return {path:finalPath,hit:false,size:bytes,digest}
  }catch(e){
   fs.rmSync(tmp,{force:true})
   throw e
  }
 }

 return {
  getOrFetch,evict,
  stats(){return {count:entries.length,bytes:totalBytes(),maxBytes,keys:entries.map(e=>e.key)}}
 }
}
