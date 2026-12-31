import {randomUUID} from 'node:crypto'

const check=(ok,message)=>{if(!ok)throw Error(message)}
const day=86400000
const names=list=>list.map(v=>v.id)
export function createProgram({state,save,reset,runtime,switchAtEnd,audience,note}){
 state.programs??=[]
 state.shelf??=[]
 const catalog=()=>[...state.videos,...state.shelf]
 let policy=null,occurrence='',ballot=null,blockAt=0
 function replace(key,value){
  const old=state[key]
  state[key]=value
  try{save()}catch(e){state[key]=old;throw e}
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
 function commit(list){
  const old=state.videos,shelf=state.shelf,used=new Set(names(list))
  state.shelf=catalog().filter(v=>!used.has(v.id))
  state.videos=list.slice()
  reset()
  try{save()}catch(e){state.videos=old;state.shelf=shelf;throw e}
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
  switchAtEnd(list)
  return 'Requested a switch after this clip. Check the playing queue for confirmation.'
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
  const message=apply(list,was.offer)
  return {ok:true,winner:win,switched:r.running,message}
 }
 function clear(){
  policy=null;occurrence='';blockAt=0
  if(ballot)finish(true)
 }
 function command(d){
  const r=runtime()
  check(d.review===r.review,'Playback changed. Refresh the archive.')
  if(d.action==='offer'){
   check(r.offer&&d.id===r.offer.id&&r.current&&r.editable&&!r.locked&&!audience.active&&!policy,'This vote requires a running editable playlist, one new approval and no other changes or polls.')
   check(!r.offer.encoder||!r.current.encoder||r.current.encoder===r.offer.encoder,'Encoder settings differ. Prepare the active show and replay with matching settings before voting.')
   check(r.remaining>=12000,'Try again near the beginning of a longer clip.')
   const other=state.videos[r.position%(state.videos.length-1)]
   audience.startPoll([other.id,d.id],undefined,false,r.offer)
   ballot={review:r.review,position:r.position,occurrence:r.occurrence,offer:true,closes:Date.now()+Math.min(60000,r.remaining-6000)}
   audience.deadline(ballot.closes)
   return 'Vote open. A clear winner will be requested at the next boundary.'
  }
  if(d.action==='automation'){
   clear()
   if(d.blocks||d.vote){
    check(r.running&&r.editable&&!r.changed&&!r.locked,'Start an editable playlist and finish draft edits first.')
    check(Number.isInteger(d.seconds)&&d.seconds>=10&&d.seconds<=3600&&Number.isInteger(d.cooldown)&&d.cooldown>=0&&d.cooldown<=168,'Choose 10–3600 seconds and 0–168 hours.')
    policy={blocks:!!d.blocks,vote:!!d.vote,games:!!d.games,seconds:d.seconds,cooldown:d.cooldown}
    blockAt=Date.now()
   }
   return
  }
  check(!policy,'Turn off session automation before changing shows.')
  const found=state.programs.find(p=>p.id===d.id)
  if(d.action==='save'){
   const name=String(d.name||'').trim().slice(0,80)
   check(name&&(!d.id||found),'Enter a playlist name or refresh the list.')
   const list=select(d.ids)
   const days=d.days||[]
   check(Array.isArray(days)&&days.length<=7&&days.every(x=>Number.isInteger(x)&&x>=0&&x<=6),'Choose weekdays.')
   check(!d.time||days.length&&/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time),'Set weekdays and a UTC start time.')
   check(!d.time||!state.programs.some(p=>p!==found&&p.time===d.time&&p.days.some(x=>days.includes(x))),'Another block already starts at that time.')
   const entry={id:found?.id||randomUUID(),name,ids:names(list),time:d.time||'',days}
   replace('programs',[...state.programs.filter(p=>p!==found),entry])
   return
  }
  check(found,'Choose a saved playlist.')
  if(d.action==='remove')return replace('programs',state.programs.filter(p=>p!==found))
  if(d.action==='load')return apply(select(found.ids))
  throw Error('Unknown playlist action.')
 }
 function tick(now=Date.now()){
  if(!policy&&!ballot)return
  const r=runtime()
  if(!r.running){if(policy)clear();return}
  if(ballot&&(ballot.review!==r.review||ballot.position!==r.position||ballot.occurrence!==r.occurrence||!r.editable||r.changed&&!(ballot.offer&&r.offer))){finish(true);return}
  if(ballot?.offer&&now>=ballot.closes){note(finish(r.locked).message);return}
  if(!policy)return
  if(policy.blocks){
   const prev=blockAt
   blockAt=now
   const start=Math.floor(now/day)*day
   for(const p of state.programs){
    if(!p.time)continue
    const [h,m]=p.time.split(':').map(Number)
    const at=start+(h*60+m)*60000
    if(at>prev&&at<=now&&now-at<60000&&p.days.includes(new Date(at).getUTCDay())){
     if(ballot)finish(true)
     apply(select(p.ids))
     note('Scheduled playlist requested for the next clip boundary.')
     return
    }
   }
  }
  if(ballot?.closes&&now>=ballot.closes&&(r.locked||!r.current)){finish(true);note('Vote closed during a pending change. Schedule unchanged.');return}
  if(!policy.vote||!r.current||r.locked||r.changed||!r.editable)return
  if(ballot?.closes&&now>=ballot.closes){note(finish().message);return}
  if(ballot||r.remaining<12000||occurrence===r.occurrence)return
  occurrence=r.occurrence
  try{
   open({auto:true,games:policy.games,since:now-policy.cooldown*3600000})
   ballot.closes=now+Math.min(policy.seconds*1000,r.remaining-6000)
   audience.deadline(ballot.closes)
  }catch{note('No eligible vote this clip. Keeping the scheduled order.')}
 }
 function view(){
  const r=runtime()
  return {programs:state.programs,offer:r.editable&&r.offer?.id,policy,closes:ballot?.closes,review:r.review,running:r.running,editable:r.editable,changed:r.changed,
   clips:catalog().map(({id,name,duration,game})=>({id,name,duration,game})),order:names(state.videos)}
 }
 return {view,command,tick,clear,commit,open,finish}
}
