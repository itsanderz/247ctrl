let stateRequest=0,library
// Keep only the versioned fields. Never merge old jobs, review tokens or clocks.
async function readState(request,cached=library){
 const response=await fetch('/api/state',{headers:{'X-247-Library':cached?.libraryRevision||'initial'}})
 if(request!==stateRequest)return
 if(!response.ok)throw Error('State unavailable')
 const snapshot=await response.json()
 if(request!==stateRequest)return
 const {libraryRevision,videos,ratings,cues}=snapshot
 if(cached&&libraryRevision===cached.libraryRevision&&videos===undefined&&ratings===undefined&&cues===undefined)
  return Object.assign(snapshot,cached)
 if(!Array.isArray(videos)||libraryRevision&&(!ratings||!cues)){
  if(cached)return readState(request,null)
  throw Error('Incomplete library')
 }
 library=typeof libraryRevision==='string'&&libraryRevision?{libraryRevision,videos,ratings,cues}:null
 return snapshot
}
