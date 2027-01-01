import {recordingKey} from './playout.mjs'
import {createHmac,randomBytes,randomUUID} from 'node:crypto'
import {buildEpg,DEFAULT_BLOCKS} from './epg.mjs'
import {attachQr,activeCueAt} from './cues.mjs'
import {validAirDate} from './platforms.mjs'

// Only the public channel link supplied by the operator may appear in the guide.
// Do not derive it from a workflow login, ingest address or temporary link token.
function channelLink(value){
 if(!value)return ''
 try{
  const url=new URL(value)
  if(url.protocol!=='https:'||url.username||url.password)return ''
  const video=url.searchParams.get('v')
  url.search='';url.hash=''
  if(/^(www\.|m\.)?youtube\.com$/.test(url.hostname)&&url.pathname==='/watch'&&/^[\w-]{11}$/.test(video||''))url.searchParams.set('v',video)
  return url.href
 }catch{return ''}
}

// Keep the first five in rating order. Exact ties retain playlist order.
function topFive(videos,ratings){
 const best=[]
 if(!ratings)return best
 for(const video of videos){
  const rating=ratings[video.id]
  if(!(rating?.count>0))continue
  const avg=rating.avg||0,count=rating.count
  let i=best.length
  while(i>0&&(avg>best[i-1].avg||avg===best[i-1].avg&&count>best[i-1].count))i--
  if(i===5)continue
  if(best.length===5)best.pop()
  best.splice(i,0,{id:video.id,name:video.name,avg,count})
 }
 return best
}

// During playback only the committed queue matches the playhead. An empty
// committed queue means the source or position is unavailable.
const playbackList=s=>s.source==='live'?[]:s.playout??s.videos??[]

// Library-wide results don't depend on clock ticks, reactions or pinned cues.
function summarize(s){
 const topRated=topFive(s.videos||[],s.ratings)
 let amazon=Boolean(s.settings?.amazonTag)||Object.keys(s.settings?.amazonGeoTags||{}).length>0
 let affiliate=false
 if(!amazon){
  const groups=Object.values(s.cues||{})
  if(s.rotatorSlots)groups.push(s.rotatorSlots)
  outer:for(const group of groups)for(const c of Array.isArray(group)?group:[group]){
   if(c?.affiliate?.network==='amazon'){amazon=true;break outer}
   if(c?.affiliate?.isAffiliate)affiliate=true
  }
 }
 return {revision:s.libraryRevision,topRated,amazon,affiliate}
}

// Keep a keyed 128-bit tag instead of retaining IPs or chat names. Each page
// stores 4096 tags, choices and links to older entries in the same bucket.
// Both histories together use at most 27.5 MiB of backing arrays. Never evict
// an earlier choice: a returning viewer must still edit it, even when full.
function choiceHistory(limit,fullMessage){
 const secret=randomBytes(32),pages=[],pageSize=4096
 let heads,size=0
 function key(viewer,episode){
  const identity=JSON.stringify([episode,String(viewer||'anon').slice(0,80)])
  return createHmac('sha256',secret).update(identity).digest()
 }
 function lookup(tag){
  heads??=new Uint32Array(limit/4)
  const bucket=tag.readUInt32LE(0)%heads.length
  // One-based links reserve zero for the end of a chain.
  for(let link=heads[bucket];link;){
   const page=pages[Math.floor((link-1)/pageSize)],i=(link-1)%pageSize
   if(tag.compare(page.tags,i*16,i*16+16,0,16)===0)
    return {previous:page.values[i],save(value){page.values[i]=value}}
   link=page.next[i]
  }
  if(size>=limit)throw Error(fullMessage)
  // Ratings are serialized. Only consume a slot when the write succeeds.
  return {save(value){
   const i=size%pageSize
   const page=pages[Math.floor(size/pageSize)]??={
    tags:Buffer.alloc(pageSize*16),values:new Uint8Array(pageSize),next:new Uint32Array(pageSize)
   }
   tag.copy(page.tags,i*16,0,16)
   page.values[i]=value
   page.next[i]=heads[bucket]
   heads[bucket]=++size
  }}
 }
 return {key,lookup}
}

// Public /watch TV Guide + Interactive Viewer Poll (!vote 1/2) + Live Content Ratings (!rate 1-5)
// + Timed Live Shopping / Callout Cues (with QR) + 24-Hour EPG Projection.
// Exposes zero stream keys, file paths, or admin controls.
export function createAudience({getState,getRotatorCue,onChange,onRateSave,onRateSaved,commitRating}){
 let summary
 let poll=null
 let pinnedCue=null
 let pinnedUntil=0
 let voters
 const raters=choiceHistory(1_048_576,'The rating limit has been reached. You can still edit earlier ratings.')
 let ratingTail=Promise.resolve(),pendingRatings=0
 const reactions={fire:0,hype:0,love:0,laugh:0}

 function eligible(state){
  const list=state.playout??state.videos
  const current=state.playout?.[state.clipPosition-1]
  return list.filter(v=>!v.quarantined&&(!current||recordingKey(v)!==recordingKey(current)&&(!v.encoder||!current.encoder||v.encoder===current.encoder)))
 }
 function startPoll(optionIds,question='Vote for what plays next',games=false,extra=null){
  const state=getState()
  const available=eligible(state)
  if(extra&&!extra.quarantined&&recordingKey(extra)!==recordingKey(state.playout[state.clipPosition-1]))available.push(extra)
  const chosen=optionIds.slice(0,2)
   .map(id=>available.find(v=>v.id===id))
   .filter(Boolean)
   .slice(0,2)
  if(chosen.length<2)throw Error('Choose two distinct videos from your playlist to open a vote.')
  if(recordingKey(chosen[0])===recordingKey(chosen[1]))throw Error('Choose two different videos for the poll.')
  voters=choiceHistory(262_144,'This poll is full. You can still change an existing vote.')
  poll={
   id:randomUUID(),
   question:String(question||'Vote for what plays next').slice(0,80),
   startedAt:Date.now(),
   options:chosen.map((v,i)=>({slot:i+1,id:v.id,name:games?v.game:v.name,duration:Math.round(v.duration||0),votes:0}))
  }
  onChange?.(guide())
  return poll
 }

 function autoPoll({games=false,since=Infinity}={}){
  const state=getState(),list=eligible(state)
  const current=state.playout?.[state.clipPosition-1]
  const unique=[],seen=new Set()
  for(const v of list){
   const key=games?v.game?.trim().toLowerCase():v.name
   if(!key||seen.has(key)||seen.has(recordingKey(v))||v.lastAiredAt>=since||games&&key===current?.game?.trim().toLowerCase())continue
   seen.add(key);seen.add(recordingKey(v));unique.push(v.id)
   if(unique.length===2)break
  }
  if(unique.length<2)throw Error('Need two eligible recordings other than the current show.')
  return startPoll(unique,games?'Vote for the next game':undefined,games)
 }

 function vote(choiceSlot,voterKey){
  if(!poll)throw Error('No active viewer poll right now.')
  if(poll.closes&&Date.now()>=poll.closes)throw Error('Voting has closed.')
  const idx=Number(choiceSlot)-1
  if(idx!==0&&idx!==1)throw Error('Vote 1 or 2.')
  const {previous:prev,save}=voters.lookup(voters.key(voterKey))
  if(prev===idx)return pollView()
  if(prev!==undefined&&poll.options[prev])poll.options[prev].votes=Math.max(0,poll.options[prev].votes-1)
  save(idx)
  poll.options[idx].votes++
  onChange?.(guide())
  return pollView()
 }

 function rate(stars,voterKey,videoId){
  const s=getState()
  const list=playbackList(s)
  const pos=Math.max(0,(s.clipPosition||1)-1)
  const target=videoId?s.videos?.find(v=>v.id===videoId):list[pos]
  if(!target)throw Error('No episode available to rate right now.')
  const val=Number(stars)
  if(!Number.isInteger(val)||val<1||val>5)throw Error('Rate between 1 and 5 stars.')
  const id=target.id,rKey=raters.key(voterKey,id)
  if(!commitRating)return recordRating(s.ratings||{},id,val,rKey)
  // Capture the episode now, but read counts and voter history only after
  // earlier ratings have settled. Never let a slow drive build an unbounded queue.
  if(pendingRatings>=32)throw Error('Ratings are busy. Please try again.')
  pendingRatings++
  const result=ratingTail.then(()=>{
   const current=getState()
   if(!current.videos?.some(v=>v.id===id)&&!current.playout?.some(v=>v.id===id))
    throw Error('That episode is no longer available.')
   return recordRating(current.ratings||{},id,val,rKey)
  })
  const settled=()=>{pendingRatings--}
  ratingTail=result.then(settled,settled)
  return result
 }

 function recordRating(ratings,id,val,rKey){
  const previous=ratings[id]
  const {previous:prev,save}=raters.lookup(rKey)
  if(prev===val)return {videoId:id,...previous}
  // Stage a detached record, including its histogram, until persistence succeeds.
  const rec=previous?structuredClone(previous):{sum:0,count:0,avg:0,dist:[0,0,0,0,0]}
  if(prev){
   rec.sum=Math.max(0,rec.sum-prev)
   rec.count=Math.max(0,rec.count-1)
   if(Array.isArray(rec.dist))rec.dist[prev-1]=Math.max(0,(rec.dist[prev-1]||0)-1)
  }
  rec.sum+=val
  rec.count+=1
  if(!Array.isArray(rec.dist)||rec.dist.length!==5)rec.dist=[0,0,0,0,0]
  rec.dist[val-1]=(rec.dist[val-1]||0)+1
  rec.avg=+(rec.sum/rec.count).toFixed(2)
  function publish(){
   save(val)
   summary=undefined
   return onRateSaved?onRateSaved(id):onChange?.(guide())
  }
  async function commit(){
   let open=true,notice
   // Notify synchronously after publication. Capture errors right away,
   // even if the writer still has cleanup to do before returning.
   async function notify(){
    try{await publish()}catch(error){return {error}}
   }
   try{
    await commitRating(id,rec,()=>{
     if(!open)throw Error('This rating is no longer pending.')
     open=false
     ratings[id]=rec
     notice=notify()
    })
   }finally{open=false}
   if(!notice)throw Error('The rating could not be saved.')
   const failure=await notice
   if(failure)throw failure.error
   return {videoId:id,...rec}
  }
  if(commitRating)return commit()
  ratings[id]=rec
  try{onRateSave?.(id,rec)}catch(e){
   if(previous===undefined)delete ratings[id]
   else ratings[id]=previous
   throw e
  }
  // A notification error after commit must never roll back a durable vote.
  publish()
  return {videoId:id,...rec}
 }

 function react(kind){
  if(!Object.hasOwn(reactions,kind))throw Error('Unsupported reaction.')
  reactions[kind]++
  onChange?.(guide())
  return {...reactions}
 }

 function pinCue(cue,seconds=90){
  if(!cue){pinnedCue=null;pinnedUntil=0;onChange?.(guide());return null}
  const s=getState()
  pinnedCue=attachQr(cue,s.settings||{},{shortBase:s.shortBase||''})
  pinnedUntil=Date.now()+Math.min(600,Math.max(10,Number(seconds)||90))*1000
  onChange?.(guide())
  return pinnedCue
 }

 function getPinnedCue(){
  if(pinnedCue&&Date.now()>pinnedUntil){pinnedCue=null;pinnedUntil=0}
  return pinnedCue
 }

 function closePoll(){
  const result=winner()
  poll=null
  voters=null
  onChange?.(guide())
  return result
 }

 function winner(){
  if(!poll)return null
  const [a,b]=poll.options
  if(a.votes===b.votes)return null
  return b.votes>a.votes?b:a
 }

 function pollView(){
  if(!poll)return null
  const total=poll.options.reduce((s,o)=>s+o.votes,0)
  return {
   id:poll.id,
   question:poll.question,closes:poll.closes,
   totalVotes:total,
   options:poll.options.map(o=>({...o,pct:total?Math.round((o.votes/total)*100):0}))
  }
 }

 function epg(expanded=false){
  const s=getState()
  return buildEpg({
   channelName:s.channelName||'247ctrl Channel',
   channelId:s.epgId,expanded,
   videos:playbackList(s),
   committed:s.playout!=null,
   onAir:s.mode==='broadcast',
   blocks:s.epgBlocks||DEFAULT_BLOCKS,
   ratings:s.ratings||{},
   cuesByVideo:s.cues||{},
   clipPosition:s.clipPosition||1,
   remainingMs:s.remainingMs??null
  })
 }

 function guide(){
  const s=getState()
  const pos=Math.max(0,(s.clipPosition||1)-1)
  const list=playbackList(s)
  const nowClip=list[pos]||null
  const upNext=[]
  if(list.length>1){
   for(let i=1;i<=Math.min(5,list.length-1);i++){
    const clip=list[(pos+i)%list.length]
    const cr=s.ratings?.[clip.id]
    upNext.push({
     id:clip.id,name:clip.name,duration:Math.round(clip.duration||0),
     ...(validAirDate(clip.airDate)?{airDate:clip.airDate}:{}),
     rating:cr?{avg:cr.avg,count:cr.count}:null,
     productCount:(s.cues?.[clip.id]||[]).filter(c=>c.type==='product').length
    })
   }
  }
  if(pinnedCue&&Date.now()>pinnedUntil){pinnedCue=null;pinnedUntil=0}
  let activeCue=pinnedCue
  const settings=s.settings||{}
  const qrOpts={shortBase:s.shortBase||''}
  if(!activeCue&&getRotatorCue)activeCue=getRotatorCue()
  if(!activeCue&&nowClip){
   const clipCues=s.cues?.[nowClip.id]||[]
   const durSec=Number(nowClip.duration||0)
   const elapsedSec=s.remainingMs!=null&&durSec>0?Math.max(0,durSec-(s.remainingMs/1000)):0
   activeCue=activeCueAt(clipCues,elapsedSec,settings,qrOpts)
  }
  if(!s.libraryRevision||s.libraryRevision!==summary?.revision)summary=summarize(s)
  const hasAmazonAffiliate=summary.amazon||activeCue?.affiliate?.network==='amazon'
  const hasAffiliate=summary.affiliate||hasAmazonAffiliate||Boolean(activeCue?.affiliate?.isAffiliate)
  const affiliateDisclosure=hasAmazonAffiliate
   ?'As an Amazon Associate I earn from qualifying purchases.'
   :(hasAffiliate?'Some featured links are paid affiliate links; this channel may earn a commission on qualifying purchases.':'')
  const nowRating=nowClip&&s.ratings?.[nowClip.id]?{avg:s.ratings[nowClip.id].avg,count:s.ratings[nowClip.id].count}:null

  return {
   channelName:s.channelName||'247ctrl Channel',
   mainChannelUrl:channelLink(s.mainChannelUrl),
   disclosure:s.disclosure||'[Rerun] Recorded earlier',
   affiliateDisclosure,
   hasAmazonAffiliate,
   hasAffiliate,
   mode:s.mode||'idle',
   encoreLive:Boolean(s.encoreLive),
   liveSource:s.source==='live',
   nowPlaying:nowClip?{
    id:nowClip.id,name:nowClip.name,duration:Math.round(nowClip.duration||0),
    ...(validAirDate(nowClip.airDate)?{airDate:nowClip.airDate}:{}),
    estimated:Boolean(s.estimated),
    remainingMs:s.remainingMs??null,
    elapsedSec:s.remainingMs!=null&&Number(nowClip.duration||0)>0?+Math.max(0,Number(nowClip.duration)-(s.remainingMs/1000)).toFixed(1):0,
    hasCaptions:Boolean(nowClip.hasCaptions),
    captionCount:Number(nowClip.captionCount||0),
    ...(nowClip.hasCaptions&&nowClip.captionRevision?{captionRevision:nowClip.captionRevision}:{}),
    rating:nowRating,
    chapters:(s.cues?.[nowClip.id]||[]).filter(c=>c.type==='chapter')
   }:null,
   upNext,
   poll:pollView(),
   activeCue,
   reactions:{...reactions},
   topRated:summary.topRated,
   chatVoting:Boolean(s.chatVoting),
   chatPlatforms:Array.isArray(s.chatPlatforms)?s.chatPlatforms:[],
   updatedAt:Date.now()
  }
 }

 function deadline(at){if(poll){poll.closes=at;onChange?.(guide())}}
 return {startPoll,autoPoll,deadline,vote,rate,react,pinCue,getPinnedCue,closePoll,winner,pollView,epg,guide,get active(){return Boolean(poll)}}
}
