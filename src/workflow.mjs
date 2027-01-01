// Recipes are data, never executable instructions. No credentials or destinations in exports.
import {publicArchive,twitchAirDate} from './platforms.mjs'
import {vodLimit} from './twitch.js'
import {randomUUID} from 'node:crypto'
import {rotation} from './playout.mjs'
import {varietyPlan} from './variety.mjs'
export const defaults={version:1,channel:'',order:'playlist',limit:0,start:'09:00',minutes:60,target:'rehearsal'}
const requireThat=(ok,msg)=>{if(!ok)throw Error(msg)}
export function validate(w){
 if(w&&Object.hasOwn(w,'resumePosition')){
  const {resumePosition,...base}=w
  requireThat(typeof resumePosition==='boolean','Choose whether to resume interrupted recordings.')
  return {...validate(base),resumePosition}
 }
 if(w&&Object.hasOwn(w,'creator')){
  const {creator,...base}=w
  requireThat(typeof creator==='string'&&/^[a-z0-9_]{1,25}$/.test(creator)&&base.channel==='','Enter the main Twitch login. Encore uses your existing playlist.')
  return {...validate(base),creator}
 }
 const continuous=w?.continuous===true
 const days=w?.days
 if(days!==undefined){
  requireThat(!continuous&&Array.isArray(days)&&days.length>0&&days.length<=7&&new Set(days).size===days.length&&days.every(n=>Number.isInteger(n)&&n>=0&&n<7),'Select one or more days for a timed schedule.')
  w={...w};delete w.days
 }
 if(continuous){w={...w};delete w.continuous}
 requireThat(w&&Object.keys(w).sort().join()===Object.keys(defaults).sort().join()&&w.version===1,'Expected a complete version 1 workflow.')
 requireThat(typeof w.channel==='string'&&/^[a-z0-9_]{0,25}$/.test(w.channel),'Use a lowercase Twitch login, not a URL.')
 requireThat(['playlist','recent','shuffle','rotation','variety'].includes(w.order)&&Number.isInteger(w.limit)&&w.limit>=0&&w.limit<=500,'Choose a play order and a clip limit of 0–500.')
 requireThat(w.order!=='variety'||continuous,'Turn on Always on to use Weekly variety.')
 requireThat(!(continuous&&w.order==='rotation'&&w.limit),'Use all recordings for continuous rotation or schedule a new selection each day.')
 requireThat(typeof w.start==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(w.start)&&Number.isInteger(w.minutes)&&w.minutes>=1&&w.minutes<=1440,'Choose a UTC start and 1–1440 minutes.')
 requireThat(['rehearsal','broadcast'].includes(w.target),'Choose rehearsal or broadcast.')
 if(continuous){
  requireThat(!w.channel&&w.order!=='shuffle','Continuous playback uses a fixed queue. Choose a daily schedule for discovery or daily shuffle.')
  return {...w,continuous:true}
 }
 return days?{...w,days:[...days]}:{...w}
}
export function windowAt(w,now){
 if(w.continuous)return {start:now,end:Number.MAX_SAFE_INTEGER,active:true,next:now}
 const [h,m]=w.start.split(':').map(Number)
 let start=Math.floor(now/86400000)*86400000+(h*60+m)*60000
 if(start>now)start-=86400000
 const allowed=t=>!w.days||w.days.includes(new Date(t).getUTCDay())
 for(let i=0;i<7&&!allowed(start);i++)start-=86400000
 const end=start+w.minutes*60000,active=now<end
 let next=start
 if(!active){
  for(let i=1;i<=7;i++){next=start+i*86400000;if(next>now&&allowed(next))break}
 }
 return {start,end,active,next}
}
function selection(w,videos,seed,compare=false){
 if(w.order==='variety'||compare&&w.continuous&&w.order==='playlist'){
  const list=videos.slice(0,w.limit||undefined)
  const {items,variety}=varietyPlan(list)
  return {items:w.order==='variety'?items:list,variety}
 }
 return {items:ordered(w,videos,seed)}
}
export function select(w,videos,seed){
 return selection(w,videos,seed).items
}
function ordered(w,videos,seed){
 if(w.order==='rotation')return rotation(videos).slice(0,w.limit||undefined)
 // A limited run only needs the selected prefix or suffix of the archive.
 if(w.order==='recent')return videos.slice(w.limit?-w.limit:0).reverse()
 if(w.order!=='shuffle')return videos.slice(0,w.limit||undefined)
 const entries=videos.slice()
 let x=seed>>>0
 for(let i=entries.length-1;i>0;i--){
  x=(Math.imul(x,1664525)+1013904223)>>>0
  const j=Math.floor(x/4294967296*(i+1))
  ;[entries[i],entries[j]]=[entries[j],entries[i]]
 }
 if(w.limit&&w.limit<entries.length)entries.length=w.limit
 return entries
}
export function discoverer(id,secret,request=fetch){
 let token,expires=0
 async function call(url,options){
  const r=await request(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000)})
  if(!r.ok)throw Error('Twitch unavailable')
  return r.json()
 }
 return async (channel,statusOnly=false,details=false)=>{
  if(Date.now()>=expires){
   const auth=await call('https://id.twitch.tv/oauth2/token',{method:'POST',body:new URLSearchParams({client_id:id,client_secret:secret,grant_type:'client_credentials'})})
   token=auth.access_token
   expires=Date.now()+Math.max(0,auth.expires_in-120)*1000
  }
  const get=async path=>(await call('https://api.twitch.tv/helix/'+path,{headers:{'Client-Id':id,Authorization:'Bearer '+token}})).data
  try{
   const [user]=await get('users?login='+encodeURIComponent(channel))
   if(!user||!/^\d+$/.test(user.id))throw Error('Unknown channel')
   const streams=await get('streams?user_id='+user.id)
   if(!Array.isArray(streams))throw Error('Missing Twitch status')
   if(statusOnly)return streams.length>0
   if(streams.length)return details?{live:true}:null
   const [video]=await get('videos?user_id='+user.id+'&type=archive&sort=time&first=1')
   if(!publicArchive(video,user.id))return null
   return details?{id:video.id,airDate:twitchAirDate(video)}:video.id
  }catch(e){expires=0;throw e}
 }
}

export function autopilot({state,save,note,inspect,play,stop,cancel,discover,watch,ingest,clearPosition,clock=Date.now}){
 let ownedUntil=0,checking=false,revision=0,nextCheck=0,status='Paused',poll='Idle'
 let gate=null,starting=null
 const statusInterval=30000,statusGrace=45000,archiveInterval=900000
 function resetGate(){gate={due:0,offline:0,requested:null,reason:'Checking Twitch'}}
 // A reply can arrive before the first scheduler tick after sleep. Neither
 // an old request nor a sample dated in the future can confirm offline status.
 function staleGate(g,now){
  return g.due&&(now<g.due-statusInterval||now>g.due+statusGrace)||
   g.requested!==null&&(now<g.requested||now>g.requested+statusGrace)
 }
 resetGate()
 async function checkCreator(w,g){
  g.requested=clock()
  let live
  try{live=await watch(w.creator)}catch{}
  if(g!==gate||!enabled())return
  const now=clock()
  if(!staleGate(g,now)){
   g.requested=null
   g.due=now+statusInterval
   g.offline=live===false?Math.min(2,g.offline+1):0
   const message=live===true?'Creator live · replays paused':live!==false?'Twitch unavailable · replays paused':g.offline===1?'Confirming creator is offline':'Creator offline'
   if(message!==g.reason)note(message,live===undefined?'warning':'info')
   g.reason=message
  }
  try{tick()}catch{
   try{pause()}catch{}
   note('Encore paused. Check storage and playback settings.','error')
  }
 }
 const config=()=>state.pilot?.recipe||defaults
 const enabled=()=>!!state.pilot?.enabled
 function plan(recipe,compare=false){
  const w=validate(recipe),now=clock(),slot=windowAt(w,now),runtime=inspect()
  const {items,variety}=selection(w,state.videos,slot.next,compare)
  return {recipe:w,slot,...(variety?{variety}:{}),count:items.length,seconds:items.reduce((s,x)=>s+x.duration,0),first:items.slice(0,5).map(x=>x.name),
   outputs:state.outputs.map(o=>o.id),canWatch:!!watch,canDiscover:!!discover,live:!!state.live,ready:runtime.ready}
 }
 function persist(pilot){
  const old=state.pilot
  state.pilot=pilot
  try{save()}catch(e){state.pilot=old;throw e}
  revision++
 }
 function pause(){
  starting=null
  const wasEnabled=enabled()
  if(wasEnabled){state.pilot.enabled=false;delete state.pilot.session;delete state.pilot.rotation;revision++}
  resetGate()
  if(ownedUntil)stop()
  if(poll==='Importing latest archive')cancel?.()
  ownedUntil=0
  status='Paused';poll='Idle';nextCheck=0
  if(wasEnabled){
   clearPosition?.()
   try{save()}catch{throw Error('Stopped in memory. Could not save pause. Fix storage before restarting.')}
  }
 }
 function configure(d){
  if(d.action==='preview')return plan(d.recipe,true)
  if(d.action==='pause'){pause();note('Autopilot paused.');return view()}
  requireThat(['save','arm'].includes(d.action)&&!enabled(),'Pause Autopilot before editing.')
  const p=plan(d.recipe),w=p.recipe,arm=d.action==='arm'
  if(arm){
   requireThat(!inspect().running&&!state.broadcast&&p.ready,'Stop playback and check FFmpeg before arming.')
   requireThat(!w.resumePosition||inspect().shared!==false,'Position resume needs the shared reader. Remove SHARED_READER=0 or disable resume.')
   if(w.creator){
    requireThat(watch,'Configure Twitch app credentials to check your main channel.')
    requireThat(!p.live,'Choose playlist only before using Encore. Shield uses a separate live input.')
    requireThat(w.target!=='broadcast'||d.disclosed===true,'Confirm a separate replay destination and rerun labels.')
   }
   requireThat(p.count||w.channel,'Add a clip or choose a Twitch channel.')
   requireThat(!w.channel||(discover&&d.authorized===true),'Configure Twitch discovery and confirm permission.')
   if(w.target==='broadcast')requireThat(d.confirm===true&&p.outputs.length&&JSON.stringify(p.outputs)===JSON.stringify(d.outputs),'Confirm all current destinations before arming.')
  }
  persist({recipe:w,enabled:arm,outputs:p.outputs,...(arm&&w.channel?{archiveLimit:vodLimit}:{}),...(arm&&w.resumePosition?{session:randomUUID()}:{})})
  resetGate()
  note(arm?'Autopilot armed for '+w.target+'.':'Workflow saved.')
  status=arm?'Waiting for schedule':'Paused'
  if(arm){
   const start=tick()
   if(start)return start.then(view)
  }
  return view()
 }
 // Workflows armed before the larger cap keep their original disk allowance until rearmed.
 const archiveLimit=()=>enabled()&&state.pilot.archiveLimit!==vodLimit?10e9:vodLimit
 function view(){
  const pending=state.pilot?.archive
  const archive=pending&&poll!=='Importing latest archive'&&![state.videos,state.inbox||[],state.shelf||[]].flat().some(v=>v.twitchId===pending.id)?pending:null
  return {recipe:config(),enabled:enabled(),status,poll,nextCheck,ownedUntil,canWatch:!!watch,canDiscover:!!discover,slot:windowAt(config(),clock()),
   ...(config().channel?{archiveLimit:archiveLimit(),archive}:{})}
 }
 function recordArchive(id,archive){
  const old=state.pilot
  state.pilot={...old,last:id,archive}
  try{save()}catch(e){state.pilot=old;throw e}
 }
 async function scan(w){
  const rev=revision
  checking=true;poll='Checking Twitch'
  try{
   if(!discover){poll='Check yt-dlp and Twitch app credentials.';return}
   const result=await discover(w.channel,false,true)
   if(rev!==revision)return
   if(result?.live){poll='Creator live · waiting for the archive';return}
   const id=typeof result==='string'?result:result?.id
   if(!id){poll='No public archive available';return}
   if(state.pilot.last===id){poll='No new archive';return}
   if([state.videos,state.inbox||[],state.shelf||[]].some(list=>list.some(v=>v.twitchId===id))){recordArchive(id);poll='Already in library';return}
   const runtime=inspect()
   if(runtime.busy){poll='Waiting for media work or a scheduled switch';return}
   if(!(runtime.free>=11e9)){poll='Need 11 GB free to start an automatic import';return}
   // Mark before starting so a failed, removed or cancelled VOD cannot loop.
   const airDate=result.airDate||''
   const pending={id,airDate,reason:'Previous import did not finish. Retry manually.'}
   poll='Importing latest archive'
   recordArchive(id,pending)
   let failure
   try{failure=await ingest(id,archiveLimit(),airDate)}catch{}
   if(rev!==revision)return
   const added=state.videos.some(v=>v.twitchId===id)
   poll=added?'Archive added':'Archive needs manual review'
   recordArchive(id,added?undefined:{...pending,reason:failure?.reason||'Check Activity and retry manually.'})
  }catch{if(rev===revision){poll='Archive check failed';note('Autopilot archive check failed. Retrying in 15 minutes.','warning')}}
  finally{checking=false}
 }
 function tick(){
  if(!enabled())return
  const now=clock(),w=validate(config()),slot=windowAt(w,now)
  if(ownedUntil&&(!slot.active||slot.end!==ownedUntil)){starting=null;ownedUntil=0;stop();note('Autopilot window ended.')}
  if(w.channel&&nextCheck>now+archiveInterval)nextCheck=now+archiveInterval
  if(w.channel&&!checking&&now>=nextCheck){
   nextCheck=now+archiveInterval
   void scan(w)
  }
  if(w.creator&&slot.active){
   if(staleGate(gate,now)){
    resetGate();gate.reason='Waiting for fresh Twitch status'
   }
   if(gate.requested===null&&now>=gate.due)void checkCreator(w,gate)
   if(gate.offline<2){
    if(ownedUntil){starting=null;ownedUntil=0;stop()}
    status=gate.reason
    return
   }
  }else if(w.creator)resetGate()
  if(starting)return
  if(ownedUntil){status='Running · '+w.target;return}
  if(!slot.active){status='Waiting for schedule';return}
  const runtime=inspect()
  if(runtime.running||!state.videos.length){status='Waiting for media or idle player';return}
  if(w.target==='broadcast'&&JSON.stringify(state.pilot.outputs)!==JSON.stringify(state.outputs.map(o=>o.id))){
   pause();note('Autopilot paused because destinations changed.','warning');return
  }
  let playlist=select(w,state.videos,slot.start)
  if(w.resumePosition&&w.order==='rotation'){
   // An interrupted program has already changed lastAiredAt. Preserve the
   // original selection inside its window, then rotate at the next window.
   const start=w.continuous?0:slot.start
   const library=JSON.stringify(state.videos.map(v=>v.id))
   const prev=state.pilot.rotation
   const byId=new Map(state.videos.map(v=>[v.id,v]))
   if(prev?.start===start&&prev.library===library&&prev.ids?.length===playlist.length&&prev.ids.every(id=>byId.has(id))){
    playlist=prev.ids.map(id=>byId.get(id))
   }else{
    state.pilot.rotation={start,library,ids:playlist.map(v=>v.id)}
    save()
   }
  }
  ownedUntil=slot.end
  // A stop, expired window or changed Encore gate invalidates an in-flight
  // check. Its eventual completion must never affect a later run.
  const attempt={}
  const current=()=>{
   const at=clock()
   return starting===attempt&&(w.continuous||at>=slot.start&&at<slot.end)&&(!w.creator||gate.offline>=2&&!staleGate(gate,at))
  }
  starting=attempt
  status='Checking recordings'
  function started(){
   if(starting===attempt){starting=null;status='Running · '+w.target}
  }
  function failed(){
   if(starting!==attempt||inspect().closing)return
   if(!current()){
    starting=null;ownedUntil=0;stop()
    status='Waiting for schedule'
    return
   }
   try{pause()}catch{note('Could not save pause. Check storage.','error')}
   note('Autopilot could not start. Check media and destinations.','error')
  }
  try{
   const result=play(w.target==='rehearsal',playlist,current)
   if(result?.then)return result.then(started,failed)
   started()
  }catch{failed()}
 }
 return {configure,view,tick,pause,enabled,get encoreLive(){return status.includes('Creator live')}}
}
