import {randomUUID} from 'node:crypto'
import {advancing} from './playout.mjs'

const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const part='id,snippet,status,contentDetails'
const day=86400000
const upcoming=status=>['created','ready'].includes(status)
const ended=status=>['complete','revoked'].includes(status)
const validId=id=>typeof id==='string'&&/^[\w-]{1,160}$/.test(id)
export const youtubeOutput=o=>/^rtmps?:\/\/(?:[\w-]+\.)*youtube\.com(?::\d+)?\/live2\/[^/?#]+$/i.test(o?.url||'')

function details(d,now){
 const start=Date.parse(d.start),end=Date.parse(d.end)
 check(Number.isFinite(start)&&start>now&&end>start,'Choose a future start and a later end.')
 check([0,1,7].includes(d.repeat)&&(!d.repeat||end-start<d.repeat*day),'Choose a non-overlapping schedule.')
 check(['private','unlisted','public'].includes(d.privacy)&&typeof d.kids==='boolean','Choose visibility and audience.')
 const title=String(d.title||'').trim(),description=String(d.description||'').trim()
 check(title&&title.length<=100&&description.length<=2000&&!/[<>]/.test(title+description),'Use a title up to 100 characters and description up to 2,000 without angle brackets.')
 return {title,description,start,end,repeat:d.repeat,privacy:d.privacy,kids:d.kids}
}
const snippet=e=>({title:e.title,description:e.description,scheduledStartTime:new Date(e.start).toISOString(),scheduledEndTime:new Date(e.end).toISOString()})

// Only a stream belonging to the OAuth account and matching the private
// destination key may be bound. Never save or return a YouTube ingest key.
export function createEvents({state,save,services,note,clock=Date.now,runtime}){
 state.youtubeEvents??={}
 const pending=new Set(),next=new Map(),problems=new Map()
 const api=services.google
 const event=id=>state.youtubeEvents[id]
 const output=id=>state.outputs.find(o=>o.id===id)
 const running=id=>runtime().jobs.find(j=>j.outputId===id)
 function store(id,value){
  if(value)state.youtubeEvents[id]={...value,revision:randomUUID()}
  else delete state.youtubeEvents[id]
  save()
  return event(id)
 }
 async function stream(o,streamId){
  let pageToken
  do{
   const filter=streamId?{id:streamId}:{mine:'true',maxResults:50,...(pageToken?{pageToken}:{})}
   const data=await api('liveStreams',{part:'id,cdn,status,contentDetails',...filter})
   const match=data.items?.find(item=>item.cdn?.ingestionInfo?.streamName===o.url.split('/').at(-1))
   if(match&&validId(match.id)&&match.contentDetails?.isReusable!==false)return match
   pageToken=data.nextPageToken
  }while(pageToken&&!streamId)
  throw Error('No matching reusable YouTube stream. Check the destination and OAuth account.')
 }
 async function snapshot(e){
  const data=await api('liveBroadcasts',{id:e.video,part})
  const item=data.items?.find(x=>x.id===e.video)
  check(item?.status?.lifeCycleStatus,'YouTube event unavailable. Verify it in Studio.')
  return item
 }
 function reconcile(id,e,item){
  const bound=item.contentDetails?.boundStreamId
  check(!bound||bound===e.stream,'Event binding changed in Studio. Review the event before continuing.')
  const status=item.status.lifeCycleStatus
  const changed=item.status.privacyStatus!==e.privacy||Date.parse(item.snippet?.scheduledStartTime)!==e.start||
   Date.parse(item.snippet?.scheduledEndTime)!==e.end||item.snippet?.title!==e.title||
   item.contentDetails?.enableAutoStart===true
  const paused=!!(e.paused||changed&&!ended(status))
  // On a late poll use YouTube's actual finish time. Keep the observation
  // through a restart, even if the next response omits that field.
  const actualEnd=Date.parse(item.snippet?.actualEndTime)
  const endedEarly=status==='complete'&&!e.operatorEnded&&(!!e.endedEarly||
   (Number.isFinite(actualEnd)?actualEnd:clock())<e.end)
  if(e.status===status&&e.bound===!!bound&&!!e.paused===paused&&!!e.endedEarly===endedEarly)return e
  const updated=store(id,{...e,status,bound:!!bound,paused,endedEarly})
  if(endedEarly&&!e.endedEarly)note('YouTube event ended early. Check the event in Delivery.','warning')
  else if(status==='complete'&&e.status!==status&&e.repeat&&running(id))
   note('YouTube event ended. Stop sending to this destination before the next repeat can be scheduled.','warning')
  return updated
 }
 async function bind(id,e){
  const item=await api('liveBroadcasts/bind',{part,id:e.video,streamId:e.stream},'POST',undefined,()=>!running(id)&&event(id)===e)
  check(item.id===e.video&&item.contentDetails?.boundStreamId===e.stream,'Binding unconfirmed. Refresh before retrying.')
  return store(id,{...e,bound:true,status:item.status?.lifeCycleStatus||'ready'})
 }
 async function schedule(o,plan,previous){
  const id=o.id
  const source=await stream(o)
  if(previous&&(running(id)||source.status?.streamStatus==='active')){
   if(!previous.waitingForIdle)store(id,{...previous,waitingForIdle:true})
   return
  }
  check(!running(id)&&source.status?.streamStatus!=='active','Stop sending to this stream before scheduling.')
  const e=store(id,{...plan,stream:source.id,status:'creating',bound:false,video:null})
  // A lost response can still mean the event exists. Never repeat an insert
  // after an ambiguous result, even after a process restart.
  const item=await api('liveBroadcasts',{part},'POST',{
   snippet:snippet(e),status:{privacyStatus:e.privacy,selfDeclaredMadeForKids:e.kids},
   contentDetails:{enableAutoStart:false,enableAutoStop:true,monitorStream:{enableMonitorStream:false}}
  },()=>!running(id)&&event(id)===e)
  check(validId(item.id),'Creation unconfirmed. Check YouTube Studio before retrying.')
  const created=store(id,{...e,video:item.id,status:'created'})
  return bind(id,created)
 }
 async function refresh(id,automatic=false){
  let e=event(id)
  if(!e?.video)return
  const item=await snapshot(e)
  e=reconcile(id,e,item)
  if(!automatic||e.paused)return
  const now=clock()
  if(e.status==='complete'&&e.repeat&&!running(id)){
   const step=e.repeat*day
   const advance=Math.max(1,Math.floor((now-e.start)/step)+1)*step
   const {title,description,start,end,repeat,privacy,kids}=e
   return schedule(output(id),{title,description,repeat,privacy,kids,start:start+advance,end:end+advance},e)
  }
  if(!e.bound)return
  const transition=(broadcastStatus,guard)=>api('liveBroadcasts/transition',{id:e.video,part,broadcastStatus},'POST',undefined,guard)
  if(e.status==='live'&&now>=e.end){
   await transition('complete',()=>event(id)===e)
   store(id,{...e,status:'ending'})
  }else if(e.status==='ready'&&now>=e.start&&now<e.end){
   const job=running(id)
   const active=()=>event(id)===e&&!runtime().testing&&job&&running(id)===job&&advancing(job,clock())&&clock()<e.end
   if(!active())return
   const source=await stream(output(id),e.stream)
   if(source.status?.streamStatus!=='active'||!active())return
   await transition('live',active)
   store(id,{...e,status:'starting'})
  }
 }
 async function execute(id,fn){
  check(!pending.has(id),'An event request is still running.')
  pending.add(id)
  try{await fn();problems.delete(id)}
  catch(e){problems.set(id,'Check YouTube Studio and refresh the event.');throw e}
  finally{
   pending.delete(id)
   const e=event(id),now=clock()
   const due=e?.status==='live'?e.end:e?.start
   const delay=problems.has(id)?60000:due>now?Math.min(60000,due-now):e&&now<e.end?15000:60000
   next.set(id,now+delay)
  }
 }
 async function command(d){
  const o=output(d.id),id=d.id
  check(youtubeOutput(o),'Choose a YouTube RTMP destination.')
  const prior=event(id)
  check((prior?.revision||null)===(d.revision||null),'Event changed. Refresh Delivery.')
  check(d.action==='refresh'||d.confirm===true,'Confirm the change to YouTube.')
  await execute(id,async()=>{
   if(d.action==='detach'){check(prior,'No event to detach.');store(id,null);return}
   check(services.youtube,'Configure YouTube OAuth on this host.')
   if(d.action==='schedule'){
    check(!prior,'Review the current event before creating another.')
    return schedule(o,details(d,clock()))
   }
   check(prior?.video,'Check YouTube Studio for an unconfirmed event. Detach it before creating another.')
   if(d.action==='refresh')return refresh(id)
   const item=await snapshot(prior)
   const e=reconcile(id,prior,item)
   if(d.action==='end'){
    check(e.status==='live','Only a live event can be ended.')
    await api('liveBroadcasts/transition',{part,id:e.video,broadcastStatus:'complete'},'POST')
    store(id,{...e,status:'ending',repeat:0,operatorEnded:true})
    return
   }
   check(upcoming(e.status)&&!running(id),'Only upcoming events can be edited while stopped.')
   if(d.action==='bind'){
    check(!e.bound,'Already bound.')
    await stream(o,e.stream)
    return bind(id,e)
   }
   if(d.action==='cancel'){
    await api('liveBroadcasts',{id:e.video},'DELETE',undefined,()=>!running(id))
    store(id,null)
    return
   }
   check(d.action==='update','Unknown YouTube event action.')
   const plan=details(d,clock())
   check(plan.kids===e.kids,'The audience cannot be changed here after creation.')
   check(!item.contentDetails?.enableAutoStart,'Disable automatic start in Studio before resuming management.')
   const result=await api('liveBroadcasts',{part:'id,snippet,status'},'PUT',
    {id:e.video,snippet:snippet(plan),status:{privacyStatus:plan.privacy}},()=>!running(id))
   check(result.id===e.video,'Update unconfirmed. Refresh in Studio.')
   store(id,{...e,...plan,paused:false})
  })
 }
 function tick(){
  if(!services.youtube||runtime().testing)return
  for(const [id,e] of Object.entries(state.youtubeEvents)){
   if(!e.video||e.paused||!youtubeOutput(output(id))||pending.has(id)||ended(e.status)&&(!e.repeat||e.status!=='complete'))continue
   if(clock()<(next.get(id)||0))continue
   void execute(id,()=>refresh(id,true)).catch(()=>note('YouTube event check failed. Review Delivery.','warning'))
  }
 }
 function view(id){
  const e=event(id)
  const {stream,waitingForIdle,operatorEnded,...safe}=e||{}
  const job=runtime().testing?null:running(id)
  const sending=!!job&&advancing(job,clock())
  const endedEarly=!!e?.endedEarly
  const repeatBlocked=!!(e?.status==='complete'&&e.repeat&&!e.paused&&(job||waitingForIdle))
  const warnings=[]
  if(endedEarly)warnings.push('YouTube ended this event before its scheduled finish.')
  if(e&&ended(e.status)&&sending)warnings.push('The local publisher is still sending to this destination.')
  if(repeatBlocked)warnings.push(job?'Stop sending before the next repeat can be scheduled.':'Waiting for YouTube to report an idle stream before scheduling the next repeat.')
  if(problems.has(id))warnings.push(problems.get(id))
  return {connected:services.youtube,pending:pending.has(id),event:e?safe:null,
   sending,endedEarly,repeatBlocked,problem:warnings.join(' ')||undefined}
 }
 return {command,tick,view,managed:id=>!!event(id)||pending.has(id)}
}
