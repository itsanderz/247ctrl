let stateRequest=0,library

// The displayed duration includes seconds even for loops under a minute.
function studioDuration(seconds){
 const total=Math.round(seconds)
 const time=[Math.floor(total/60)%60,total%60].map(n=>String(n).padStart(2,'0')).join(':')
 return total>=3600?Math.floor(total/3600)+':'+time:time
}

// Preserve absolute order and move boundaries when the list is filtered.
function studioPlaylist(videos,query){
 const term=query.trim().toLowerCase()
 if(!term)return {items:videos}
 const positions=new Map()
 const items=videos.filter((v,i)=>{
  if(!v.name.toLowerCase().includes(term))return false
  positions.set(v.id,i)
  return true
 })
 return {items,positions}
}

function studioLocks(s,uploading){
 const running=!!s.jobs.length,preparing=!!s.importing||uploading
 const locked=running||s.armed||preparing
 return {locked,queueLocked:preparing||!!s.relay?.pending,
  manual:!locked&&!!s.tools&&!!s.videos.length&&!playlistTotals(s.videos).blocked,
  reason:running?'Stop playback before making changes.':s.armed?'Pause Autopilot before making changes.':
   preparing?'Wait for media preparation to finish.':''}
}

// Never substitute the draft playlist for an unknown on-air position.
// Sender progress and a receiver confirmation are independent observations.
function channelProgram(s,online){
 const running=s.jobs.length>0,test=s.mode==='test'
 const degraded=s.jobs.some(j=>['retrying','failed'].includes(j.status)||j.degraded||j.congested||
  j.delivery==='unconfirmed'||j.needsCheck||j.awaitingReceiver||j.issues?.length)||s.relay?.live==='incompatible'||s.relay?.quality?.holding
 const fresh=j=>j.status==='running'&&j.updated>0&&s.serverTime>=j.updated&&s.serverTime-j.updated<5000
 const sending=online?s.jobs.filter(fresh).length:0
 const stalled=online&&s.jobs.some(j=>j.status==='running'&&!fresh(j))
 const progress=sending>0
 const source=progress&&s.audience?.liveSource
 const now=progress&&!source?s.audience?.nowPlaying:null
 const file=running?now:s.videos[0]
 const phase=!online?'Disconnected':!running?s.armed?'Scheduled':'Off air':
  degraded||stalled?'Needs attention':!progress?'Waiting for signal':test?'Private test':
  sending<s.jobs.length?'Starting outputs':'Sending'
 return {running,test,degraded,progress,source,now,file,phase,sending,stalled}
}

function studioStatus(s,program=channelProgram(s,true)){
 const {running,test,sending,degraded,stalled}=program
 const failed=running&&s.jobs.every(j=>j.status==='failed')
 const warning=!s.tools||stalled||degraded||s.relay?.quality?.status==='unavailable'
 const label=!s.tools?'FFmpeg missing':!running?(s.armed?'Autopilot armed':'Channel offline'):
  failed?'Playout failed':stalled&&!sending?'Waiting for signal':
  warning?(test?'Check playback':'Check outputs'):
  sending<s.jobs.length?(!test?'Starting outputs':s.standby?'Preparing standby':'Starting private test'):
  !test?'Sending · '+sending+' of '+s.outputs.length:
  s.standby?(s.standby.ready?'Standby ready':'Checking standby'):'Local rehearsal'
 return {label,tone:warning?'warn':running&&sending===s.jobs.length?'active':'idle'}
}

// A slow response already consumed part of the refresh interval. Leave
// a minimum quiet period so an overloaded dashboard never polls nonstop.
function statePollDelay(active,elapsed){
 return active?Math.max(350,1500-elapsed):15000
}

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

// Keep small lists in normal page flow. Long lists mount the current block
// plus one on either side. Only offscreen blocks use estimated heights, so
// a wrapped title or an extra line of buttons never overlaps another row.
function playlistRows(list){
 const size=16,estimate=size*80,blocks=new Map()
 let videos=[],draw,top,bottom,frame
 const row=i=>{
  const node=draw(videos[i],i)
  if(top){
   node.setAttribute('role','listitem')
   node.setAttribute('aria-posinset',i+1)
   node.setAttribute('aria-setsize',videos.length)
  }
  return node
 }
 function paint(){
  frame=null
  if(!top)return
  const count=Math.ceil(videos.length/size)
  const scroll=list.scrollTop
  const end=scroll>0&&scroll+list.clientHeight>=list.scrollHeight-1
  // Find the block covering the viewport using actual mounted heights.
  let index=0,y=0,visible
  for(const [i,block] of [...blocks].sort(([a],[b])=>a-b)){
   y+=(i-index)*estimate
   index=i
   if(scroll<y)break
   const height=block.offsetHeight||estimate
   if(scroll<y+height){visible=i;break}
   y+=height
   index++
  }
  const at=end?count-1:visible??Math.max(0,Math.min(count-1,index+Math.floor((scroll-y)/estimate)))
  const first=Math.max(0,at-1),last=Math.min(count,at+2)
  if(blocks.size===last-first&&blocks.has(first)&&blocks.has(last-1))return
  const anchor=blocks.get(at)
  const oldY=anchor?.getBoundingClientRect().top
  for(const [i,block] of blocks)if(i<first||i>=last){
   block.remove()
   blocks.delete(i)
  }
  top.style.height=first*estimate+'px'
  bottom.style.height=(count-last)*estimate+'px'
  for(let i=last-1;i>=first;i--){
   if(blocks.has(i))continue
   const block=document.createElement('div')
   block.setAttribute('role','presentation')
   block.style.display='grid'
   block.style.gap='8px'
   block.style.paddingBottom='8px'
   for(let j=i*size;j<Math.min(videos.length,(i+1)*size);j++)block.append(row(j))
   list.insertBefore(block,blocks.get(i+1)||bottom)
   blocks.set(i,block)
  }
  // Preserve the same visible item when earlier blocks mount or unmount.
  if(end)list.scrollTop=list.scrollHeight
  else if(anchor)list.scrollTop+=anchor.getBoundingClientRect().top-oldY
  else if(scroll){
   // A scrollbar jump can skip the mounted range entirely. Convert the
   // estimated fraction of the target block to its measured height.
   const fraction=(scroll-y)/estimate-(at-index)
   const before=at===first?0:blocks.get(first).offsetHeight||estimate
   list.scrollTop=first*estimate+before+Math.max(0,Math.min(1,fraction))*(blocks.get(at).offsetHeight||estimate)
  }
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(paint)}
 return function update(items,make,delta){
  videos=items
  draw=make
  if(delta){
   const changed=new Set([...delta.videos.map(v=>v.id),...Object.keys(delta.ratings),...Object.keys(delta.cues)])
   function patch(parent,start){
    for(let i=0;i<parent.children.length;i++){
     const j=start+i
     if(changed.has(videos[j].id))parent.children[i].replaceWith(row(j))
    }
   }
   if(top)for(const [i,block] of blocks)patch(block,i*size)
   else if(videos.length)patch(list,0)
   return
  }
  const scroll=list.scrollTop
  list.replaceChildren()
  blocks.clear()
  if(videos.length<=80){
   if(top){
    list.removeEventListener('scroll',schedule)
    list.removeAttribute('role')
    list.style.maxHeight=list.style.overflowY=list.style.overflowAnchor=list.style.display=''
    top=bottom=null
   }
   videos.forEach((v,i)=>list.append(row(i)))
   return
  }
  list.style.maxHeight='min(60vh, 680px)'
  list.style.overflowY='auto'
  list.style.overflowAnchor='none'
  list.style.display='block'
  list.setAttribute('role','list')
  list.addEventListener('scroll',schedule,{passive:true})
  top=document.createElement('div')
  bottom=document.createElement('div')
  bottom.style.height=Math.ceil(videos.length/size)*estimate+'px'
  list.append(top,bottom)
  list.scrollTop=scroll
  paint()
 }
}

// Share playlist totals between Studio and Channel mode. Unchanged polls,
// settings saves, ratings and cue edits reuse the same videos array.
let totals
function playlistTotals(videos){
 if(totals?.videos===videos)return totals
 let bytes=0,seconds=0,unplayed=0,blocked=false
 for(const v of videos){
  bytes+=v.size||0
  seconds+=v.duration||0
  if(!v.lastAiredAt)unplayed++
  if(v.quarantined)blocked=true
 }
 return totals={videos,bytes,seconds,unplayed,blocked}
}

// Keep only the versioned fields. Never merge old jobs, review tokens or clocks.
const configKeys=['settings','epg','rotator','outputs','qualityPolicy','amazonStorefronts']
async function readState(request,cached=library){
 const headers={'X-247-Library':cached?.libraryRevision||'initial','X-247-Delta':'1'}
 if(cached?.config)headers['X-247-State']=cached.stateRevision
 const response=await fetch('/api/state',{headers,
  signal:globalThis.AbortSignal?.timeout?.(15000)})
 if(request!==stateRequest)return
 if(!response.ok)throw Error('State unavailable')
 const snapshot=await response.json()
 if(request!==stateRequest)return
 const {libraryRevision,libraryDelta,videos,ratings,cues,stateRevision}=snapshot
 let config
 if(typeof stateRevision==='string'&&stateRevision){
  if(configKeys.every(key=>Object.hasOwn(snapshot,key))){
   config=Object.fromEntries(configKeys.map(key=>[key,snapshot[key]]))
  }else if(cached?.config&&stateRevision===cached.stateRevision&&configKeys.every(key=>!Object.hasOwn(snapshot,key))){
   config=cached.config
   Object.assign(snapshot,config)
  }else{
   if(cached)return readState(request,null)
   throw Error('Incomplete settings')
  }
 }
 let fields
 if(libraryDelta!==undefined){
  fields=typeof libraryRevision==='string'&&libraryRevision&&libraryRevision!==cached?.libraryRevision&&
   applyLibraryDelta(cached,libraryDelta)
  if(!fields){
   if(cached)return readState(request,null)
   throw Error('Invalid library update')
  }
 }else if(cached&&libraryRevision===cached.libraryRevision&&videos===undefined&&ratings===undefined&&cues===undefined){
  fields={videos:cached.videos,ratings:cached.ratings,cues:cached.cues}
 }else if(!Array.isArray(videos)||libraryRevision&&(!ratings||!cues)){
  if(cached)return readState(request,null)
  throw Error('Incomplete library')
 }else fields={videos,ratings,cues}
 library=typeof libraryRevision==='string'&&libraryRevision?{libraryRevision,...fields,stateRevision,config}:null
 return videos===undefined?Object.assign(snapshot,fields):snapshot
}
