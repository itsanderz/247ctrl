// The private index lives only in this worker. It can be rebuilt entirely
// from the authorized catalog and normalized sidecars, including after undo.
import fs from 'node:fs'
import path from 'node:path'
import {promisify} from 'node:util'
import {Worker,parentPort,workerData} from 'node:worker_threads'
import {parseCaptionReport,MAX_VTT_BYTES} from './captions.mjs'

const maxVideos=12000,maxBytes=32*1024*1024,maxCues=250000
const maxGap=5
const message='Archive search could not finish. Please try again.'
const fold=value=>value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const label=(value,size,previous)=>{
 if(!value)return ''
 if(value===previous)return previous
 const text=String(value).trim()
 return (path.win32.isAbsolute(text)?path.win32.basename(text):text).slice(0,size)
}

// Archive and playback use the same filesystem pool. Only the fresh
// pre-switch check gets priority, never staging or waiting for a keyframe.
const rechecks=workerData?.rechecks??new Int32Array(new SharedArrayBuffer(4))
// On the server thread never block playback callbacks. Callers check again
// after waking in case another switch began before they could resume.
export function playbackDelay(){
 const count=Atomics.load(rechecks,0)
 if(count)return Atomics.waitAsync(rechecks,0,count).value
}
export async function withPlaybackPriority(check){
 Atomics.add(rechecks,0,1)
 try{return await check()}
 finally{if(Atomics.sub(rechecks,0,1)===1)Atomics.notify(rechecks,0)}
}

let worker,idle,snapshot,serial=0,inFlight=0
const requests=new Map()
function shutdown(thread){
 if(thread!==worker)return
 clearTimeout(idle)
 worker=null
 snapshot=null
 inFlight=0
 void thread.terminate()
 for(const {reject,timer} of requests.values()){
  clearTimeout(timer)
  reject(Error(message))
 }
 requests.clear()
}

// Compare the complete, sanitized catalog at admission. Equal IDs alone do
// not imply equal titles, ordering, clipping warnings or coverage.
function sameCatalog(a,b){
 if(a.dir!==b.dir||a.total!==b.total||a.catalog.length!==b.catalog.length)return false
 if(a.catalog===b.catalog)return true
 return a.catalog.every((v,i)=>{
  const w=b.catalog[i]
  return v.id===w.id&&v.name===w.name&&v.game===w.game&&v.airDate===w.airDate&&
   v.version===w.version&&v.skipped===w.skipped&&v.count===w.count
 })
}

// Reuse only sanitized values. The caller may mutate any source row between
// searches, so check every field even when given the same array or object.
function project(v,previous){
 const id=v.id,name=label(v.name||v.title,220,previous?.name)
 const game=label(v.game||v.series,140,previous?.game),airDate=label(v.airDate,32,previous?.airDate)
 const version=Number(v.captionVersion)||0,skipped=Number(v.captionSkipped)||0,count=Number(v.captionCount)||0
 if(previous&&previous.id===id&&previous.name===name&&previous.game===game&&previous.airDate===airDate&&
    previous.version===version&&previous.skipped===skipped&&previous.count===count)return previous
 return {id,name,game,airDate,version,skipped,count}
}

function catalogFor(videos){
 const length=Math.min(videos.length,maxVideos)
 const previous=[...requests.values()].at(-1)?.options.catalog??snapshot?.catalog
 // Positional equality with a complete, previously validated projection
 // proves that the IDs are still valid and unique. No new set or rows.
 if(previous?.length===length&&previous.every((row,i)=>row.id===videos[i].id&&row===project(videos[i],row)))return previous
 const catalog=[],seen=new Set()
 for(let i=0;i<length;i++){
  const v=videos[i]
  if(typeof v.id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(v.id)||seen.has(v.id))continue
  seen.add(v.id)
  catalog.push(project(v,previous?.[i]))
 }
 return catalog
}

// At most four callers. Seal each group before its first file check. New
// arrivals wait for a fresh pass, even if they ask the exact same question.
function dispatch(thread){
 if(inFlight)return
 inFlight=1
 const options=requests.values().next().value.options
 const send=()=>{
  if(worker!==thread)return
  const items=[]
  for(const [key,task] of requests){
   if(task.options!==options&&!sameCatalog(options,task.options))continue
   const {query,limit,plain}=task.options
   items.push({key,query,limit,plain})
  }
  inFlight=items.length
  // One group at a time, so the last catalog sent to this worker is
  // still installed. Retain only that bounded projection, never queries.
  const {dir,catalog,total}=options
  const update=!snapshot||!sameCatalog(snapshot,options)
  if(update)snapshot={dir,catalog,total}
  try{thread.postMessage({options:update?snapshot:undefined,items})}catch{shutdown(thread)}
 }
 // HTTP bodies from concurrent tabs can finish on separate event-loop
 // turns. Wait briefly only where another full catalog scan is expensive.
 if(options.catalog.length>=1000&&requests.size<4)setTimeout(send,6)
 else setImmediate(send)
}

function launch(){
 const thread=new Worker(new URL(import.meta.url),{
  workerData:{archiveSearch:true,rechecks},
  execArgv:process.execArgv.filter(a=>a==='--no-experimental-sqlite'||a==='--experimental-sqlite'),
  // Fresh file stats are short-lived. Keep the worker's nursery small
  // without reducing the budget for the persistent catalog and cue index.
  resourceLimits:{maxOldGenerationSizeMb:256,maxYoungGenerationSizeMb:16}
 })
 thread.on('error',()=>shutdown(thread))
 thread.on('exit',()=>shutdown(thread))
 thread.on('message',({key,answer})=>{
  const task=requests.get(key)
  if(!task||worker!==thread)return
  requests.delete(key)
  clearTimeout(task.timer)
  if(answer)task.resolve(answer)
  else{
   // A failed preparation may not have installed the sent catalog.
   snapshot=null
   task.reject(Error(message))
  }
  if(--inFlight)return
  if(!requests.size){
   thread.unref()
   idle=setTimeout(()=>shutdown(thread),60000).unref()
  }else dispatch(thread)
 })
 return thread
}

export async function searchArchive({dir,videos,query,limit=30,plain=false}){
 if(typeof query!=='string'||query.length>160||!fold(query))throw Error('Search for a word or phrase up to 160 characters.')
 if(requests.size>=4)throw Error('Archive search is busy. Please try again.')
 const catalog=catalogFor(videos)
 clearTimeout(idle)
 let thread
 try{
  thread=worker??=launch()
  thread.ref()
  const key=++serial
  const options={dir,catalog,query:fold(query),limit:Math.min(50,Math.max(1,Math.trunc(limit)||30)),plain,total:videos.length}
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>shutdown(thread),30000)
   requests.set(key,{resolve,reject,timer,options})
   dispatch(thread)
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
  // Common terms can match the entire archive. Stop materializing SQLite
  // rows once a direct search of the cached text is cheaper. A truncated
  // candidate set cannot be used for filtering (row IDs change on edits).
  const maxCandidates=256
  const find=db.prepare('SELECT rowid FROM captions WHERE body GLOB ? LIMIT '+(maxCandidates+1))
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
   begin:()=>run(()=>db.exec('BEGIN')),
   finish:()=>run(()=>db.exec('COMMIT')),
   add:row=>run(()=>put.run(row.key,row.body)),
   remove:row=>run(()=>drop.run(row.key)),
   candidates:q=>run(()=>{
    const rows=find.all('*'+q+'*')
    return rows.length>maxCandidates?null:new Set(rows.map(row=>row.rowid))
   })
  }
 }catch{return null}
}

// Compare fresh bigint metadata directly. Retain only the identity fields,
// never thousands of Stats objects or a stringified copy on each scan.
function stamp(stat,previous){
 if(!stat?.isFile()||stat.nlink!==1n||stat.size>BigInt(MAX_VTT_BYTES))return null
 const {dev,ino,size,mtimeNs,ctimeNs}=stat
 if(previous&&dev===previous.dev&&ino===previous.ino&&size===previous.size&&
    mtimeNs===previous.mtimeNs&&ctimeNs===previous.ctimeNs)return previous
 return {dev,ino,size,mtimeNs,ctimeNs}
}

const openFile=promisify(fs.open),readFilePart=promisify(fs.read)
const descriptorStat=promisify(fs.fstat),closeFile=promisify(fs.close)
async function readSidecar(file,revision,yieldToPlayback){
 yieldToPlayback()
 const fd=await openFile(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0))
 try{
  yieldToPlayback()
  const stat=await descriptorStat(fd,{bigint:true})
  if(stamp(stat,revision)!==revision)return
  const bytes=Buffer.alloc(Number(stat.size))
  let offset=0
  while(offset<bytes.length){
   yieldToPlayback()
   const {bytesRead}=await readFilePart(fd,bytes,offset,bytes.length-offset,null)
   if(!bytesRead)return
   offset+=bytesRead
  }
  yieldToPlayback()
  if(stamp(await descriptorStat(fd,{bigint:true}),revision)!==revision)return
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
 }finally{await closeFile(fd)}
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

// A fresh, complete listing can save thousands of missing-file lookups. Never
// trust listing metadata or read any ID outside the authorized catalog.
function inventory(dir,catalog){
 if(catalog.length<1000||catalog.filter(v=>v.count).length>=catalog.length/2)return
 try{
  const found=new Set()
  const folder=fs.opendirSync(dir,{bufferSize:512})
  try{
   let entry,remaining=catalog.length*5+1000
   while((entry=folder.readSync())){
    if(--remaining<0)return
    if(/\.vtt$/i.test(entry.name))found.add(entry.name.toLowerCase())
   }
   return found
  }finally{folder.closeSync()}
 }catch{} // Incomplete or unreadable listing. Check every requested ID.
}

// Bound work in the shared filesystem pool. Reads, coverage limits and search
// results still follow catalog order, regardless of completion order.
async function inspect(dir,catalog,cache){
 // Only this worker waits. Leave pending stats alone and stop scheduling
 // new ones until the last recheck releases the pool. Bound the total wait
 // per pass even if the main loop stalls or several switches overlap.
 let budget=1000
 function yieldToPlayback(){
  let count
  while(budget>0&&(count=Atomics.load(rechecks,0))>0){
   const start=performance.now()
   Atomics.wait(rechecks,0,count,budget)
   budget-=performance.now()-start
  }
 }
 yieldToPlayback()
 const files=inventory(dir,catalog)
 const stats=new Array(catalog.length),options={bigint:true}
 let next=0
 // Reuse one callback per lane. Keep only the compact revision, in
 // catalog order, while the rest of the filesystem work completes.
 function scan(){
  return new Promise((resolve,reject)=>{
   let i
   function advance(){
    while(next<catalog.length){
     i=next++
     const v=catalog[i]
     if(files&&!files.has(v.filename.toLowerCase()))continue
     yieldToPlayback()
     try{fs.lstat(v.path,options,checked)}catch(error){reject(error)}
     return
    }
    resolve()
   }
   function checked(error,stat){
    stats[i]=error?null:stamp(stat,cache.get(catalog[i].id)?.revision)
    advance()
   }
   advance()
  })
 }
 const width=!files&&catalog.length>=1000?12:6
 await Promise.all(Array.from({length:Math.min(catalog.length,width)},scan))
 return {stats,yieldToPlayback}
}

function createSearch(index){
 const cache=new Map()
 let snapshot,sequence=0
 function discard(id){
  const row=cache.get(id)
  if(row)index?.remove(row)
  cache.delete(id)
 }
 return async function prepare(options){
  if(options){
   const allowed=new Set(options.catalog.map(v=>v.id))
   for(const id of cache.keys())if(snapshot?.dir!==options.dir||!allowed.has(id))discard(id)
   for(const v of options.catalog){
    v.filename=v.id+'.vtt'
    v.path=path.join(options.dir,v.filename)
   }
   snapshot=options
  }
  // Only the approved catalog and its folded labels can be reused without
  // a fresh check. Always inspect sidecars, even on an identical query.
  const {dir,catalog,total}=snapshot
  const coverage={videos:total,captioned:0,cues:0,missing:0,uncertain:0,skipped:0,limited:total-catalog.length}
  const {stats,yieldToPlayback}=await inspect(dir,catalog,cache)
  // Group changes in one in-memory FTS transaction. A full or failed index
  // disables itself and the same verified rows remain searchable in JS.
  index?.begin()
  try{await populate(catalog,coverage,stats,yieldToPlayback)}
  finally{index?.finish()}
  return request=>match(request,dir,catalog,coverage)
 }
 async function populate(catalog,coverage,stats,yieldToPlayback){
  const pending=new Map()
  let bytes=0,full=false
  function prefetch(i){
   // Overlap small cold reads without bypassing catalog-order admission.
   // Each cue requires at least one source byte. Reserve that pessimistic
   // bound even for cached rows and read a large current file on its own.
   let room=Math.min(128*1024,maxBytes-bytes,maxCues-coverage.cues)
   for(let j=i;j<Math.min(i+12,catalog.length);j++){
    const v=catalog[j],revision=stats[j]
    if(!revision)continue
    room-=Number(revision.size)
    if(room<0&&j!==i)break
    if(!pending.has(j)&&cache.get(v.id)?.revision!==revision){
     pending.set(j,readSidecar(v.path,revision,yieldToPlayback).catch(()=>undefined))
    }
   }
  }
  for(const [i,v] of catalog.entries()){
   let row=cache.get(v.id)
   const revision=stats[i]
   if(row&&revision!==row.revision){discard(v.id);row=null}
   if(!revision){coverage.missing++;continue}
   // Charge even unreadable/malformed input against the work budget. Do not
   // decode repeated oversized files when only a few index slots remain.
   if(full||bytes+Number(revision.size)>maxBytes||coverage.cues>=maxCues){
    discard(v.id)
    coverage.limited++
    continue
   }
   if(!row)prefetch(i)
   bytes+=Number(revision.size)
   if(!row){
    row=await pending.get(i)
    pending.delete(i)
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
 }
 function match({query,limit,plain},dir,catalog,coverage){
  const candidates=plain?null:index?.candidates(query)
  const results=[]
  for(const v of catalog){
   const {id,name,game,airDate}=v
   v.metadata??=[name,game,airDate].filter(Boolean).join(' · ')
   v.folded??=fold(v.metadata)
   if(v.folded.includes(query))results.push({id,name,text:v.metadata,kind:'metadata',startSec:0,endSec:0})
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
  // A sidecar can be replaced while other entries are checked. Revalidate
  // only returned hits (plus one for "more"). Retry once if the files moved.
  for(const id of new Set(results.filter(r=>r.kind==='caption').map(r=>r.id))){
   let current
   try{current=fs.lstatSync(path.join(dir,id+'.vtt'),{bigint:true})}catch{}
   const revision=cache.get(id).revision
   if(stamp(current,revision)!==revision)return
  }
  const {missing,uncertain,skipped,limited}=coverage
  return {engine:candidates?'fts5':'plain',results:results.slice(0,limit),more:results.length>limit,
   partial:Boolean(missing||uncertain||skipped||limited),coverage}
 }
}

if(workerData?.archiveSearch&&parentPort){
 const prepare=createSearch(await createIndex())
 // Requests share the worker's single mutable index and cache.
 let queue=Promise.resolve()
 parentPort.on('message',({key,options,items=[{...options,key}]})=>{
  queue=queue.then(async()=>{
   // Retry only the requests whose hits moved. A second change fails those
   // requests without disrupting other callers or returning stale captions.
   for(let attempt=0;items.length&&attempt<2;attempt++){
    let match
    try{match=await prepare(options)}catch{
     for(const {key} of items)parentPort.postMessage({key})
     return
    }
    const retry=[]
    for(const item of items){
     const {key}=item
     try{
      const answer=match(item)
      if(!answer&&!attempt)retry.push(item)
      else parentPort.postMessage({key,answer})
     }catch{parentPort.postMessage({key})}
    }
    items=retry
   }
  })
 })
}
