// The private index lives only in this worker. It can be rebuilt entirely
// from the authorized catalog and normalized sidecars, including after undo.
import fs from 'node:fs'
import path from 'node:path'
import {Worker,parentPort,workerData} from 'node:worker_threads'
import {parseCaptionReport,MAX_VTT_BYTES} from './captions.mjs'

const maxVideos=12000,maxBytes=32*1024*1024,maxCues=250000
const maxGap=5
const message='Archive search could not finish. Please try again.'
const fold=value=>value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const label=(value,size)=>{
 const text=String(value||'').trim()
 return (path.win32.isAbsolute(text)?path.win32.basename(text):text).slice(0,size)
}

let worker,idle,serial=0
const requests=new Map()
function shutdown(thread){
 if(thread!==worker)return
 clearTimeout(idle)
 worker=null
 void thread.terminate()
 for(const {reject,timer} of requests.values()){
  clearTimeout(timer)
  reject(Error(message))
 }
 requests.clear()
}

function launch(){
 const thread=new Worker(new URL(import.meta.url),{
  workerData:{archiveSearch:true},
  execArgv:process.execArgv.filter(a=>a==='--no-experimental-sqlite'||a==='--experimental-sqlite'),
  resourceLimits:{maxOldGenerationSizeMb:256}
 })
 thread.on('error',()=>shutdown(thread))
 thread.on('exit',()=>shutdown(thread))
 thread.on('message',({key,answer})=>{
  const task=requests.get(key)
  if(!task||worker!==thread)return
  requests.delete(key)
  clearTimeout(task.timer)
  if(answer)task.resolve(answer)
  else task.reject(Error(message))
  if(!requests.size){
   thread.unref()
   idle=setTimeout(()=>shutdown(thread),60000).unref()
  }
 })
 return thread
}

export async function searchArchive({dir,videos,query,limit=30,plain=false}){
 if(typeof query!=='string'||query.length>160||!fold(query))throw Error('Search for a word or phrase up to 160 characters.')
 if(requests.size>=4)throw Error('Archive search is busy. Please try again.')
 const catalog=[]
 const seen=new Set()
 for(const v of videos.slice(0,maxVideos)){
  if(typeof v.id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(v.id)||seen.has(v.id))continue
  seen.add(v.id)
  catalog.push({
   id:v.id,name:label(v.name||v.title,220),game:label(v.game||v.series,140),airDate:label(v.airDate,32),
   version:Number(v.captionVersion)||0,skipped:Number(v.captionSkipped)||0,count:Number(v.captionCount)||0
  })
 }
 clearTimeout(idle)
 let thread
 try{
  thread=worker??=launch()
  thread.ref()
  const key=++serial
  const options={dir,catalog,query:fold(query),limit:Math.min(50,Math.max(1,Math.trunc(limit)||30)),plain,total:videos.length}
  return await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>shutdown(thread),30000)
   requests.set(key,{resolve,reject,timer})
   thread.postMessage({key,options})
  })
 }catch{
  if(thread)shutdown(thread)
  throw Error(message)
 }
}

async function createIndex(){
 try{
  // SQLite and FTS5 are optional on early Node 22 builds. GLOB uses the
  // trigram index for substrings, retaining the same semantics as includes.
  const {DatabaseSync}=await import('node:sqlite')
  const db=new DatabaseSync(':memory:')
  db.exec("PRAGMA temp_store=MEMORY; PRAGMA page_size=4096; PRAGMA max_page_count=16384; CREATE VIRTUAL TABLE captions USING fts5(body,detail=none,tokenize='trigram case_sensitive 1')")
  const put=db.prepare('INSERT INTO captions(rowid,body) VALUES(?,?)')
  const drop=db.prepare('DELETE FROM captions WHERE rowid=?')
  const find=db.prepare('SELECT rowid FROM captions WHERE body GLOB ?')
  // The database is an accelerator. If a high-entropy index hits the 64 MiB
  // page budget, keep searching the same bounded documents in plain mode.
  let usable=true
  function run(action){
   if(!usable)return
   try{return action()}catch{
    usable=false
    db.close()
   }
  }
  return {
   add:row=>run(()=>put.run(row.key,row.body)),
   remove:row=>run(()=>drop.run(row.key)),
   candidates:q=>run(()=>new Set(find.all('*'+q+'*').map(row=>row.rowid)))
  }
 }catch{return null}
}

function stamp(stat){
 if(!stat?.isFile()||stat.nlink!==1n||stat.size>BigInt(MAX_VTT_BYTES))return ''
 return [stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':')
}

function readSidecar(file,revision){
 const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0))
 try{
  const stat=fs.fstatSync(fd,{bigint:true})
  if(stamp(stat)!==revision)return
  const bytes=Buffer.alloc(Number(stat.size))
  let offset=0
  while(offset<bytes.length){
   const n=fs.readSync(fd,bytes,offset,bytes.length-offset)
   if(!n)return
   offset+=n
  }
  if(stamp(fs.fstatSync(fd,{bigint:true}))!==revision)return
  const {cues,skipped}=parseCaptionReport(bytes.toString('utf8'),{stored:true})
  const parts=[]
  let length=0,previous
  for(const cue of cues){
   if(previous){
    // A newline cannot occur inside a folded query. It stops a phrase
    // bridging a long silence, while adjacent cues share a normal space.
    parts.push(cue.startSec-previous.endSec>maxGap?'\n':' ')
    length++
   }
   cue.offset=length
   const text=fold(cue.text)
   parts.push(text)
   length+=text.length
   previous=cue
  }
  return {cues,skipped,revision,body:parts.join('')}
 }finally{fs.closeSync(fd)}
}

function cueAt(cues,offset){
 let low=0,high=cues.length
 while(low+1<high){
  const i=(low+high)>>1
  if(cues[i].offset<=offset)low=i
  else high=i
 }
 return low
}

function context(cues,first,last,offset,query){
 const start=cues[first],end=cues[last]
 const before=cues[first-1],after=cues[last+1]
 const left=before&&start.startSec-before.endSec<=maxGap?before.text.slice(-70)+' ':''
 const right=after&&after.startSec-end.endSec<=maxGap?' '+after.text.slice(0,70):''
 const matched=cues.slice(first,last+1).map(c=>c.text).join(' ')
 if(matched.length<=300)return left+matched+right
 // Even a single imported cue may be several pages long. Return a short
 // window around the hit, keeping the normalized phrase visible if multiple
 // spaces or markup changed the character positions.
 const from=Math.max(0,offset-start.offset-75)
 const endAt=from+query.length+150
 let snippet=matched.slice(from,endAt)
 if(!fold(snippet).includes(query))snippet=fold(matched).slice(from,endAt)
 return (from?'…':'')+snippet+(endAt<matched.length?'…':'')
}

function createSearch(index){
 const cache=new Map()
 let directory,sequence=0
 function discard(id){
  const row=cache.get(id)
  if(row)index?.remove(row)
  cache.delete(id)
 }
 return function search({dir,catalog,query,limit,plain,total}){
  const coverage={videos:total,captioned:0,cues:0,missing:0,uncertain:0,skipped:0,limited:total-catalog.length}
  const allowed=new Set(catalog.map(v=>v.id))
  for(const id of cache.keys())if(directory!==dir||!allowed.has(id))discard(id)
  directory=dir
  let bytes=0,full=false
  for(const v of catalog){
   const file=path.join(dir,v.id+'.vtt')
   let row=cache.get(v.id),info
   try{info=fs.lstatSync(file,{bigint:true,throwIfNoEntry:false})}catch{}
   const revision=stamp(info)
   if(row&&revision!==row.revision){discard(v.id);row=null}
   if(!revision){coverage.missing++;continue}
   // Charge even unreadable/malformed input against the work budget. Do not
   // decode repeated oversized files when only a few index slots remain.
   if(full||bytes+Number(info.size)>maxBytes||coverage.cues>=maxCues){
    discard(v.id)
    coverage.limited++
    continue
   }
   bytes+=Number(info.size)
   if(!row){
    try{row=readSidecar(file,revision)}catch{}
    if(!row){coverage.missing++;continue}
   }
   if(coverage.cues+row.cues.length>maxCues){
    full=true
    discard(v.id)
    coverage.limited++
    continue
   }
   if(!row.key){
    row.key=++sequence
    index?.add(row)
    cache.set(v.id,row)
   }
   coverage.cues+=row.cues.length
   coverage.captioned++
   coverage.skipped+=row.skipped+v.skipped
   if((v.count&&v.count!==row.cues.length)||(v.version<2&&(row.cues.length===5000||row.cues.some(c=>c.text.length===260))))coverage.uncertain++
  }
  const candidates=plain?null:index?.candidates(query)
  const results=[]
  for(const {id,name,game,airDate} of catalog){
   const metadata=[name,game,airDate].filter(Boolean).join(' · ')
   if(fold(metadata).includes(query))results.push({id,name,text:metadata,kind:'metadata',startSec:0,endSec:0})
   if(results.length>limit)break
   const row=cache.get(id)
   if(!row||candidates&&!candidates.has(row.key))continue
   const {body,cues}=row
   let offset=body.indexOf(query)
   while(offset>=0&&results.length<=limit){
    const first=cueAt(cues,offset),last=cueAt(cues,offset+query.length-1)
    results.push({id,name,kind:'caption',startSec:cues[first].startSec,endSec:cues[last].endSec,
     text:context(cues,first,last,offset,query)})
    if(first+1===cues.length)break
    offset=body.indexOf(query,cues[first+1].offset)
   }
   if(results.length>limit)break
  }
  const {missing,uncertain,skipped,limited}=coverage
  return {engine:candidates?'fts5':'plain',results:results.slice(0,limit),more:results.length>limit,
   partial:Boolean(missing||uncertain||skipped||limited),coverage}
 }
}

if(workerData?.archiveSearch&&parentPort){
 const search=createSearch(await createIndex())
 parentPort.on('message',({key,options})=>{
  try{parentPort.postMessage({key,answer:search(options)})}
  catch{parentPort.postMessage({key})}
 })
}
