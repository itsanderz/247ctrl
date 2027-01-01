import {randomUUID} from 'node:crypto'
import {blockStarts,cappedFit,fitSchedule,refitSchedule} from './scheduling.mjs'

const check=(ok,message)=>{if(!ok)throw Error(message)}
const minute=60000,week=7*86400000
const names=list=>list.map(v=>v.id)
// Offline edits finish synchronously. A playing queue must first pass the
// async media checks before we can report that a switch was requested.
const after=(result,ready,failed)=>result?.then?result.then(ready,failed):ready(result)
export function createProgram({state,save,reset,runtime,switchAtEnd,audience,note,isAvailable=()=>true}){
 state.programs??=[]
 state.shelf??=[]
 const catalog=()=>[...state.videos,...state.shelf]
 let policy=null,occurrence='',ballot=null,blockAt=0
 function replace(key,value){
  const old=state[key]
  if(value===undefined)delete state[key]
  else state[key]=value
  try{save()}catch(e){
   if(old===undefined)delete state[key]
   else state[key]=old
   throw e
  }
 }
 // Remember only consent to run scheduled blocks and the last processed
 // interval. Votes, in-flight switches and permission to broadcast are separate.
 const persisted=()=>state.programAutomation?.blocks===true
 function validSchedule(){
  return state.programs.some(p=>p?.time)&&state.programs.every(p=>p&&(!p.time||
   typeof p.time==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)&&
   Array.isArray(p.days)&&p.days.length&&p.days.every(n=>Number.isInteger(n)&&n>=0&&n<=6)&&
   Array.isArray(p.ids)&&p.ids.length&&p.ids.every(id=>typeof id==='string'&&id)))
 }
 function waiting(r,now=Date.now()){
  if(!persisted())return ''
  const {version,through}=state.programAutomation
  if(version!==1||!Number.isSafeInteger(through)||through<0||!validSchedule())
   return 'Check the saved schedule. Turn off automation before editing it.'
  if(!r.running)return 'Waiting for playback. Start an editable playlist separately.'
  if(!r.editable||!r.current)return 'Waiting for an editable playlist with playback progress.'
  if(r.locked)return 'Waiting for a pending change to finish.'
  if(r.changed)return 'Resolve the draft playlist changes to resume scheduled blocks.'
  if(through>now)return 'Waiting for the clock to pass the last saved schedule position. Check the host clock.'
  return ''
 }
 function select(ids){
  const videos=new Map(catalog().map(v=>[v.id,v]))
  check(Array.isArray(ids)&&ids.length>0&&new Set(ids).size===ids.length,'Choose distinct playlist entries.')
  return ids.map(id=>{
   const v=videos.get(id)
   check(v&&!v.quarantined,'A saved recording is unavailable. Edit this playlist.')
   check(v.profile===(state.videos[0]||state.shelf[0])?.profile,'The recording does not match the current channel format.')
   return v
  })
 }
 function validateFit({pool,seconds,required=''},ids){
  check(Array.isArray(pool)&&pool.length>0&&pool.length<=200,'Choose 1–200 recordings for automatic fill.')
  const records=select(pool)
  check(records.every(v=>isAvailable(v)&&Number.isFinite(v.duration)&&v.duration>0),'Check the recordings in the fill pool and preview again.')
  const fit=fitSchedule(records,{seconds,required})
  check(fit.ids.length===ids.length&&fit.ids.every((id,i)=>id===ids[i]),'The proposed fill has changed. Preview it again before saving.')
  return {pool:pool.slice(),seconds,required}
 }
 function projection(list){
  const used=new Set(names(list))
  return {videos:list.slice(),shelf:catalog().filter(v=>!used.has(v.id))}
 }
 function commit(list,persist=save){
  const old=state.videos,shelf=state.shelf
  Object.assign(state,projection(list))
  reset()
  try{persist()}catch(e){state.videos=old;state.shelf=shelf;throw e}
 }
 function apply(list,offer=false){
  const r=runtime()
  check(!r.locked,'Wait for pending changes to finish.')
  if(!r.running){
   check(!r.armed,'Pause Autopilot before replacing its playlist.')
   commit(list)
   return 'Saved playlist. Playback remains stopped.'
  }
  check(r.editable&&(!r.changed||offer&&r.offer),'Use an editable playlist and resolve draft changes first.')
  check(!list[0]?.encoder||!r.current?.encoder||r.current.encoder===list[0].encoder,'Matching encoder settings are required for this switch.')
  return after(switchAtEnd(list),()=>'Requested a switch after this clip. Check the playing queue for confirmation.')
 }
 function open(d={}){
  const r=runtime()
  check(!r.locked&&!audience.active,'Wait for the current vote or edit to finish.')
  check(!r.running||r.editable&&!r.changed&&r.current,'Voting needs an editable playing queue with no draft changes.')
  const selected=d.auto?audience.autoPoll(d):audience.startPoll(d.options||[],d.question)
  ballot={review:r.review,position:r.position,occurrence:r.occurrence}
  return selected
 }
 function finish(cancel=false){
  const r=runtime(),was=ballot
  ballot=null
  const win=audience.closePoll()
  if(cancel||!win)return {ok:true,winner:null,switched:false,message:'Schedule unchanged.'}
  check(was&&was.review===r.review&&was.position===r.position&&was.occurrence===r.occurrence,'Playback changed during the vote. Schedule unchanged.')
  const i=state.videos.findIndex(v=>v.id===win.id)
  check(i>=0,'Winning recording unavailable.')
  const list=state.videos.slice()
  // Preserve the rest of the active cycle, rather than starting it over.
  if(r.running)list.push(...list.splice(0,r.position))
  list.unshift(list.splice(list.findIndex(v=>v.id===win.id),1)[0])
  return after(apply(list,was.offer),message=>({ok:true,winner:win,switched:r.running,message}))
 }
 function finishAutomatic(cancel){
  after(finish(cancel),result=>note(result.message),
   ()=>note('Vote closed but the new queue could not be prepared. Schedule unchanged.','warning'))
 }
 function clear(){
  policy=null;occurrence='';blockAt=0
  if(ballot)finish(true)
 }
 function command(d){
  const r=runtime()
  check(d.review===r.review,'Playback changed. Refresh the archive.')
  if(d.action==='offer'){
   check(r.offer&&d.id===r.offer.id&&r.current&&r.editable&&!r.locked&&!audience.active&&!policy&&!persisted(),'This vote requires a running editable playlist, one new approval and no other changes or polls.')
   check(!r.offer.encoder||!r.current.encoder||r.current.encoder===r.offer.encoder,'Encoder settings differ. Prepare the active show and replay with matching settings before voting.')
   check(r.remaining>=12000,'Try again near the beginning of a longer clip.')
   const other=state.videos[r.position%(state.videos.length-1)]
   audience.startPoll([other.id,d.id],undefined,false,r.offer)
   ballot={review:r.review,position:r.position,occurrence:r.occurrence,offer:true,closes:Date.now()+Math.min(60000,r.remaining-6000)}
   audience.deadline(ballot.closes)
   return 'Vote open. A clear winner will be requested at the next boundary.'
  }
  if(d.action==='automation'){
   check(['blocks','vote','games','persist'].every(key=>d[key]===undefined||typeof d[key]==='boolean'),'Choose the automation options again.')
   if(d.persist)check(d.blocks&&validSchedule(),'Save a recurring block and select scheduled blocks before enabling persistence.')
   if(d.blocks||d.vote){
    check(!r.locked&&(r.running?r.editable&&!r.changed:d.persist&&!d.vote),'Start an editable playlist and finish draft edits first.')
    check(Number.isInteger(d.seconds)&&d.seconds>=10&&d.seconds<=3600&&Number.isInteger(d.cooldown)&&d.cooldown>=0&&d.cooldown<=168,'Choose 10–3600 seconds and 0–168 hours.')
    check(!persisted()||d.persist,'Turn off saved automation before enabling session-only rules.')
   }
   // A rejected replacement must leave the active policy and its ballot intact.
   const now=Date.now()
   if(d.persist){
    const through=persisted()?Math.max(state.programAutomation.through,now):now
    check(Number.isSafeInteger(through),'Turn off the invalid saved automation before enabling it again.')
    replace('programAutomation',{version:1,blocks:true,through})
   }else if(state.programAutomation!=null)replace('programAutomation')
   clear()
   if(r.running&&(d.blocks||d.vote)){
    policy={blocks:!!d.blocks,vote:!!d.vote,games:!!d.games,seconds:d.seconds,cooldown:d.cooldown}
    blockAt=d.persist?state.programAutomation.through:now
   }
   return
  }
  check(!policy&&!persisted(),'Turn off automation before changing shows.')
  const found=state.programs.find(p=>p.id===d.id)
  if(d.action==='save'){
   const name=String(d.name||'').trim().slice(0,80)
   check(name&&(!d.id||found),'Enter a playlist name or refresh the list.')
   const list=select(d.ids)
   const days=d.days??[]
   check(Array.isArray(days)&&days.length<=7&&new Set(days).size===days.length&&days.every(x=>Number.isInteger(x)&&x>=0&&x<=6),'Choose weekdays.')
   check(!d.time||typeof d.time==='string'&&days.length&&/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time),'Set weekdays and a UTC start time.')
   check(!d.time||!state.programs.some(p=>p!==found&&p.time===d.time&&p.days.some(x=>days.includes(x))),'Another block already starts at that time.')
   const entry={id:found?.id||randomUUID(),name,ids:names(list),time:d.time||'',days:days.slice()}
   if(d.fit!=null){
    check(entry.time,'Automatic fill needs weekdays and a UTC start time.')
    entry.fit=validateFit(d.fit,entry.ids)
   }
   replace('programs',[...state.programs.filter(p=>p!==found),entry])
   return
  }
  check(found,'Choose a saved playlist.')
  if(d.action==='remove')return replace('programs',state.programs.filter(p=>p!==found))
  if(d.action==='load')return apply(select(found.ids))
  throw Error('Unknown playlist action.')
 }
 function dueBlocks(now,r){
  // Monotonic high-water mark by UTC occurrence, including across clock corrections.
  const prev=blockAt
  if(now<=prev)return false
  blockAt=now
  if(Math.floor(prev/minute)===Math.floor(now/minute))return false
  // Bound work after a long sleep. Every complete week has the same number of starts.
  const weeks=Math.max(0,Math.floor((now-prev-minute)/week))
  const due=blockStarts(state.programs,prev+weeks*week+1,now+1)
  // Each note is a synchronous activity-log write. Summarize older missed
  // starts after long outages, retaining recent timestamps and every count.
  const older=Math.max(0,due.length-20)
  const missed=(weeks?weeks*state.programs.reduce((n,p)=>n+(p.time?new Set(p.days).size:0),0):0)+older
  // Write before dispatch so a crash or a backwards clock cannot repeat a
  // request. A failed write skips this batch and leaves later starts eligible.
  if(persisted()&&(missed||due.length)){
   try{replace('programAutomation',{...state.programAutomation,through:now})}
   catch{
    note('Skipped scheduled starts because progress could not be saved. Check storage.','warning')
    return true
   }
  }
  if(missed)note('Skipped '+missed+' scheduled starts during a long pause. Check the UTC schedule.','warning')
  let handled=false
  for(const {at,program} of due.slice(older)){
   const label='Scheduled block '+new Date(at).toISOString().slice(0,16).replace('T',' ')+' UTC'
   const skip=reason=>note(label+' skipped. '+reason,'warning')
   if(now-at>=minute){skip('At least a minute late. Check the server clock and schedule.');continue}
   if(handled){skip('Another block starts at this time. Choose distinct start times.');continue}
   handled=true
   if(r.locked){skip('A pending change blocked the switch. Let it finish or review it before loading this block.');continue}
   if(!r.editable||r.changed){skip('Return to editable playback and resolve draft changes.');continue}
   if(persisted()&&!r.current){skip('Waiting for confirmed playback progress.');continue}
   let list,plan
   if(program.fit){
    try{
     // A pool can regain an unavailable, longer recording between starts.
     // No supported fit budget runs past the following UTC day.
     const next=blockStarts(state.programs,at+1,at+86400000+1)[0]?.at
     plan=refitSchedule(cappedFit(program.fit,at,next),catalog(),isAvailable)
    }
    catch{skip('Check the required recording, playback format and time until the next start.');continue}
    if(!plan.ids.length){skip('No available recording fits. Review the fill pool and duration.');continue}
   }
   try{list=select(plan?.ids??program.ids)}
   catch{skip('Check for unavailable recordings or a different channel format.');continue}
   if(ballot)finish(true)
   const changed=plan&&(plan.ids.length!==program.ids.length||plan.ids.some((id,i)=>id!==program.ids[i]))
   const failed=()=>skip('Check file access, storage and encoder settings before loading this block.')
   const requested=()=>note(label+' requested for the next clip boundary.'+(plan?
    (changed?' Fill changed.':' Fill unchanged.')+' '+plan.ids.length+' recording'+(plan.ids.length===1?'':'s')+', '+plan.remaining+' seconds unfilled.':''))
   try{after(apply(list),requested,failed)}catch{failed()}
  }
  return handled
 }
 function tick(now=Date.now()){
  if(!policy&&!ballot&&!persisted())return
  const r=runtime()
  if(!r.running){if(policy)clear();return}
  if(!policy&&persisted()&&!waiting(r,now)){
   // Offline starts are never a backlog. Resume only from the first usable
   // playback tick, also honoring any later watermark after a clock rollback.
   blockAt=Math.max(now,state.programAutomation.through)
   policy={blocks:true,vote:false,games:false,seconds:60,cooldown:0}
   note('Saved block automation resumed. Only future UTC starts will be considered.')
  }
  const stale=ballot&&(ballot.review!==r.review||ballot.position!==r.position||ballot.occurrence!==r.occurrence||!r.editable||r.changed&&!(ballot.offer&&r.offer))
  if(stale)finish(true)
  if(ballot?.offer&&now>=ballot.closes){finishAutomatic(r.locked);return}
  if(!policy)return
  if(policy.blocks&&dueBlocks(now,r))return
  if(stale)return
  if(ballot?.closes&&now>=ballot.closes&&(r.locked||!r.current)){finish(true);note('Vote closed during a pending change. Schedule unchanged.');return}
  if(!policy.vote||!r.current||r.locked||r.changed||!r.editable)return
  if(ballot?.closes&&now>=ballot.closes){finishAutomatic();return}
  if(ballot||r.remaining<12000||occurrence===r.occurrence)return
  occurrence=r.occurrence
  try{
   open({auto:true,games:policy.games,since:now-policy.cooldown*3600000})
   ballot.closes=now+Math.min(policy.seconds*1000,r.remaining-6000)
   audience.deadline(ballot.closes)
  }catch{note('No eligible vote this clip. Keeping the scheduled order.')}
 }
 function view(compact=false){
  const r=runtime()
  const status={policy,persist:persisted(),testing:!!(r.running&&r.testing),waiting:waiting(r),closes:ballot?.closes,review:r.review,running:r.running,editable:r.editable,changed:r.changed}
  if((status.persist||policy?.blocks)&&validSchedule()){
   // A clock rollback cannot make an already processed start eligible again.
   const through=status.persist?state.programAutomation.through:0
   const cursor=Math.max(Date.now(),blockAt,Number.isSafeInteger(through)?through:0)
   const first=blockStarts(state.programs,cursor+1,cursor+week+1)[0]
   if(first)status.next={name:first.program.name,at:first.at}
  }
  if(compact)return status
  return {...status,programs:state.programs,offer:r.editable&&r.offer?.id,
   clips:catalog().map(({id,name,duration,game})=>({id,name,duration,game})),order:names(state.videos)}
 }
 return {view,command,tick,clear,commit,projection,open,finish}
}
