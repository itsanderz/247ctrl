let stateRequest=0,library

// Share one follow-up read among callers arriving during a refresh. A caller
// that just changed the queue must never receive the pre-change review token.
function coalesceRefresh(run){
 let active,queued
 function start(){
  queued=null
  active=run().finally(()=>{if(!queued)active=null})
  return active
 }
 return function refresh(){
  if(!active)return start()
  return queued??=active.then(start,start)
 }
}

// Replay ordering by occurrence ID, then replace entire records so cleared
// metadata cannot linger. Publish only after the complete patch validates.
function applyLibraryDelta(cached,delta){
 if(!cached||delta?.base!==cached.libraryRevision)return
 const {order,videos:changed,ratings,cues}=delta
 if(!Array.isArray(order)||!Array.isArray(changed)||!ratings||!cues||
    typeof ratings!=='object'||typeof cues!=='object'||Array.isArray(ratings)||Array.isArray(cues))return
 if(Object.values(cues).some(list=>!Array.isArray(list)||list.some(c=>typeof c?.id!=='string'))||
    Object.values(ratings).some(r=>!Number.isFinite(r?.avg)))return
 let videos=cached.videos
 if(order.length||changed.length){
  const updates=new Map()
  for(const v of changed){
   if(!v||typeof v.id!=='string'||updates.has(v.id)||'digest' in v)return
   updates.set(v.id,v)
  }
  if(order.length){
   const byId=new Map(videos.map(v=>[v.id,v]))
   const ids=videos.map(v=>v.id)
   for(const step of order){
    if(!step||typeof step.id!=='string'||!Number.isInteger(step.index))return
    const {id,index}=step,prior=ids.indexOf(id)
    if(prior!==-1)ids.splice(prior,1)
    if(index===-1&&prior!==-1)continue
    if(index<0||index>ids.length)return
    ids.splice(index,0,id)
   }
   videos=ids.map(id=>{
    const video=updates.get(id)||byId.get(id)
    updates.delete(id)
    return video
   })
   if(updates.size||videos.some(v=>!v))return
  }else{
   videos=videos.map(v=>{
    const replacement=updates.get(v.id)
    updates.delete(v.id)
    return replacement||v
   })
   if(updates.size)return
  }
 }
 return {videos,
  ratings:Object.keys(ratings).length?{...cached.ratings,...ratings}:cached.ratings,
  cues:Object.keys(cues).length?{...cached.cues,...cues}:cached.cues}
}

// Keep only the versioned fields. Never merge old jobs, review tokens or clocks.
async function readState(request,cached=library){
 const response=await fetch('/api/state',{headers:{'X-247-Library':cached?.libraryRevision||'initial','X-247-Delta':'1'},
  signal:globalThis.AbortSignal?.timeout?.(15000)})
 if(request!==stateRequest)return
 if(!response.ok)throw Error('State unavailable')
 const snapshot=await response.json()
 if(request!==stateRequest)return
 const {libraryRevision,libraryDelta,videos,ratings,cues}=snapshot
 if(libraryDelta!==undefined){
  const merged=typeof libraryRevision==='string'&&libraryRevision&&libraryRevision!==cached?.libraryRevision&&
   applyLibraryDelta(cached,libraryDelta)
  if(!merged){
   if(cached)return readState(request,null)
   throw Error('Invalid library update')
  }
  library={libraryRevision,...merged}
  return Object.assign(snapshot,merged)
 }
 if(cached&&libraryRevision===cached.libraryRevision&&videos===undefined&&ratings===undefined&&cues===undefined)
  return Object.assign(snapshot,cached)
 if(!Array.isArray(videos)||libraryRevision&&(!ratings||!cues)){
  if(cached)return readState(request,null)
  throw Error('Incomplete library')
 }
 library=typeof libraryRevision==='string'&&libraryRevision?{libraryRevision,videos,ratings,cues}:null
 return snapshot
}
