import fs from 'node:fs'
import path from 'node:path'
import {pipeline} from 'node:stream/promises'
import {Transform} from 'node:stream'
import {createHash,randomUUID} from 'node:crypto'
import {probeAny,needsConform} from './conform.mjs'

const VIDEO_EXT=/\.(mp4|m4v|mov|mkv|webm)$/i

// Only the authenticated dashboard and remote opt into per-record updates.
// Never keep full libraries or cue payloads per revision. Re-read the latest
// rating and cue list for each touched ID when a client catches up.
export function libraryChanges(state){
 const history=new Map(),limit=128
 let revision=randomUUID(),cost=0
 const videoView=({digest,...video})=>video
 function reset(){
  history.clear()
  cost=0
  revision=randomUUID()
 }
 function record(change){
  if(!change)return
  const size=1+(change.videos?.length||0)
  if(size>limit)return reset()
  while(cost+size>limit){
   const oldest=history.keys().next().value
   cost-=history.get(oldest).size
   history.delete(oldest)
  }
  const base=revision
  revision=randomUUID()
  history.set(base,{next:revision,size,change})
  cost+=size
 }
 function snapshot(base){
  if(base===revision)return {}
  if(!history.has(base))return {videos:state.videos.map(videoView),ratings:state.ratings,cues:state.cues}
  const videos=new Map(),order=[],ratings=Object.create(null),cues=Object.create(null)
  let cursor=base
  while(cursor!==revision){
   const {next,change}=history.get(cursor)
   if(change.rating)ratings[change.rating]=state.ratings[change.rating]
   if(change.cues)cues[change.cues]=state.cues[change.cues]
   for(const video of change.videos||[])videos.set(video.id,video)
   if(change.order){
    order.push(change.order)
    if(change.order.index===-1)videos.delete(change.order.id)
   }
   cursor=next
  }
  return {libraryDelta:{base,order,videos:Array.from(videos.values(),videoView),ratings,cues}}
 }
 return {get revision(){return revision},record,reset,snapshot}
}

export function allowedRoots(env=process.env.MEDIA_LIBRARY_DIRS){
 if(!env||typeof env!=='string')return []
 return env.split(path.delimiter)
  .map(s=>s.trim()).filter(Boolean)
  .map(p=>{try{return fs.realpathSync(p)}catch{return null}})
  .filter(p=>p&&fs.statSync(p).isDirectory())
}

function checkLibraryPath(root,real){
 if(real!==root&&!real.startsWith(root+path.sep))throw Error('Path escapes configured library root.')
 if(!VIDEO_EXT.test(real))throw Error('Unsupported media file extension.')
}

export function resolveSafeLibraryFile(rootDir,relPath){
 const root=fs.realpathSync(rootDir)
 const candidate=path.resolve(root,String(relPath||''))
 const real=fs.realpathSync(candidate)
 checkLibraryPath(root,real)
 if(!fs.statSync(real).isFile())throw Error('Selected item is not a file.')
 return real
}

// All concurrent archive scans share three slots. Hand a released slot directly
// to the oldest waiter so repeated refreshes cannot multiply FFprobe workers.
let available=3
const waiting=[]
function releaseProbe(){
 if(waiting.length)waiting.shift()()
 else available++
}

async function describeClip(probe,real,name,size,targetProfile){
 const file={name,relPath:name,size}
 try{
  const info=await probe(real)
  return {...file,duration:Math.round(info.duration),profile:info.profile,compatible:!needsConform(info,targetProfile)}
 }catch{
  return {...file,duration:0,profile:null,compatible:false,unreadable:true}
 }finally{releaseProbe()}
}

// Validate each path after acquiring a slot. Promise.all preserves directory
// order even when probes finish out of order. No writes to the source archive.
export async function scanLibraryRoot(rootDir,targetProfile=null,maxFiles=120,probe=probeAny,offset=0){
 const root=await fs.promises.realpath(rootDir)
 const entries=await fs.promises.readdir(root,{withFileTypes:true})
 const probes=[]
 let skipped=0,more=false
 for(const entry of entries){
  if((!entry.isFile()&&!entry.isSymbolicLink())||!VIDEO_EXT.test(entry.name))continue
  if(available)available--
  else await new Promise(resolve=>waiting.push(resolve))
  let real,st
  try{
   real=await fs.promises.realpath(path.join(root,entry.name))
   checkLibraryPath(root,real)
   st=await fs.promises.stat(real)
  }catch{releaseProbe();continue}
  if(!st.isFile()||st.size<=0||st.size>100e9){releaseProbe();continue}
  if(skipped<offset){skipped++;releaseProbe();continue}
  if(probes.length>=maxFiles){more=true;releaseProbe();break}
  probes.push(describeClip(probe,real,entry.name,st.size,targetProfile))
 }
 const files=await Promise.all(probes)
 return {root:path.basename(root),count:files.length,files,...(more?{next:offset+files.length}:{})}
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
