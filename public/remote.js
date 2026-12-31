const $=id=>document.getElementById(id),all=s=>[...document.querySelectorAll(s)]
const ico=(name,size=13)=>window.Ico?window.Ico.el(name,size):document.createTextNode('')
let state=null,wakeLock=null,padX=0.5,padY=0.5,toastTimer=null
// Paired phones have access to the remote, not the private dashboard.
const hostView=['127.0.0.1','localhost'].includes(location.hostname)||document.referrer.split(/[?#]/)[0]===location.origin+'/dashboard'
$('remoteDashboard').hidden=!hostView
let reviewed=null

// Register Pocket Remote PWA Service Worker for instant offline-resilient Home Screen launch
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('/sw.js').catch(()=>{})
}

// High-Contrast / Daylight Broadcast Mode (persisted across sessions)
function applyDaylight(on){
 document.body.classList.toggle('daylight',on)
 const btn=$('contrastBtn')
 if(btn)btn.setAttribute('aria-pressed',String(on))
 localStorage.setItem('247_theme_contrast',on?'daylight':'studio')
}
applyDaylight(localStorage.getItem('247_theme_contrast')==='daylight')
$('contrastBtn')?.addEventListener('click',()=>{
 buzz(10)
 const next=!document.body.classList.contains('daylight')
 applyDaylight(next)
 toast(next?'Daylight high-contrast mode on':'Studio obsidian mode on')
})

// Offline Action Queue for safe non-destructive remote controls
const QUEUE_KEY='247_offline_queue'
const QUEUEABLE=new Set(['stinger','cues/pin','sponsors/trigger','sponsors/clear','sponsors/config','audience/poll'])
function readQueue(){try{return JSON.parse(localStorage.getItem(QUEUE_KEY)||'[]')}catch{return []}}
function writeQueue(q){try{localStorage.setItem(QUEUE_KEY,JSON.stringify(q.slice(0,20)))}catch{}}
function updateOfflineBanner(offline){
 const q=readQueue(),el=$('offlineBanner')
 if(!el)return
 if(!offline&&!q.length){el.hidden=true;return}
 el.hidden=false
 const msg=offline
  ?(q.length?`Offline · ${q.length} queued action(s) will replay on reconnect`:'Reconnecting to studio host…')
  :`Replaying ${q.length} queued action(s)…`
 el.replaceChildren(ico('wifiOff',14),document.createTextNode(' '+msg))
}
let flushing=false
async function flushOfflineQueue(){
 if(flushing)return
 const q=readQueue()
 if(!q.length)return
 flushing=true
 try{
  while(q.length){
   const item=q[0]
   const r=await fetch('/api/'+item.path,{method:'POST',headers:{'X-247':'1','Content-Type':'application/json'},body:JSON.stringify(item.body||{})})
   if(!r.ok)throw Error('replay failed')
   q.shift();writeQueue(q)
  }
  toast('Synced queued offline actions')
  updateOfflineBanner(false)
  refresh()
 }catch{updateOfflineBanner(true)}
 finally{flushing=false}
}

const buzz=(ms=12)=>{try{navigator.vibrate?.(ms)}catch{}}
function toast(msg){
 if(!msg)return
 const el=$('toast')
 el.textContent=msg;el.classList.add('show')
 clearTimeout(toastTimer)
 toastTimer=setTimeout(()=>el.classList.remove('show'),2600)
}
async function api(path,body){
 try{
  const r=await fetch('/api/'+path,{method:'POST',headers:{'X-247':'1','Content-Type':'application/json'},body:JSON.stringify(body||{})})
  const d=await r.json()
  if(!r.ok)throw Error(d.error||'Action failed')
  return d
 }catch(err){
  if(QUEUEABLE.has(path)&&(!navigator.onLine||err.name==='TypeError')){
   const q=readQueue();q.push({path,body,at:Date.now()});writeQueue(q)
   updateOfflineBanner(true)
   return {ok:true,queued:true}
  }
  throw err
 }
}

// Native Bottom Tab Switching + WCAG 2.2 Keyboard Tablist Navigation (ArrowLeft/Right/Home/End)
const tabBtns=all('.tabBar button')
function activateTab(btn,focus=false){
 buzz(8)
 const tab=btn.dataset.tab
 tabBtns.forEach(b=>{
  const sel=b===btn
  b.setAttribute('aria-selected',String(sel))
  b.tabIndex=sel?0:-1
 })
 all('.tabPane').forEach(p=>p.hidden=p.dataset.pane!==tab)
 window.scrollTo(0,0)
 if(focus)btn.focus()
}
tabBtns.forEach((btn,idx)=>{
 btn.onclick=()=>activateTab(btn)
 btn.addEventListener('keydown',e=>{
  if(e.key==='ArrowRight'){e.preventDefault();activateTab(tabBtns[(idx+1)%tabBtns.length],true)}
  else if(e.key==='ArrowLeft'){e.preventDefault();activateTab(tabBtns[(idx-1+tabBtns.length)%tabBtns.length],true)}
  else if(e.key==='Home'){e.preventDefault();activateTab(tabBtns[0],true)}
  else if(e.key==='End'){e.preventDefault();activateTab(tabBtns[tabBtns.length-1],true)}
 })
})

// Screen Wake Lock (keeps phone screen awake as a live studio tally monitor)
$('wakeBtn').onclick=async()=>{
 buzz(10)
 try{
  if(wakeLock){await wakeLock.release();wakeLock=null;$('wakeBtn').ariaPressed='false';toast('Screen wake lock off');return}
  if(!('wakeLock' in navigator)){toast('Wake Lock not supported on this browser');return}
  wakeLock=await navigator.wakeLock.request('screen')
  $('wakeBtn').ariaPressed='true'
  toast('Screen will stay awake as a tally monitor')
  wakeLock.addEventListener('release',()=>{wakeLock=null;$('wakeBtn').ariaPressed='false'})
 }catch{toast('Could not lock screen awake')}
}

// Close sheets
all('[data-close-sheet]').forEach(b=>b.onclick=()=>b.closest('dialog')?.close())
all('dialog.sheet').forEach(d=>{
 d.onclose=()=>{d.querySelector('.sheetStatus').textContent=''}
 d.onclick=e=>{
  if(e.target!==d)return
  const r=d.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()
 }
})
function sheetError(dialog,message){
 if(!dialog.open)return toast(message)
 const box=dialog.querySelector('.sheetStatus')
 box.textContent=message
 box.scrollIntoView({block:'nearest'})
}

// 16:9 Hotspot Touch Pad
const pad=$('dropPad'),beacon=$('padBeacon')
function moveBeacon(e){
 const r=pad.getBoundingClientRect()
 padX=Math.min(0.95,Math.max(0.05,(e.clientX-r.left)/r.width))
 padY=Math.min(0.92,Math.max(0.08,(e.clientY-r.top)/r.height))
 beacon.style.left=(padX*100).toFixed(1)+'%'
 beacon.style.top=(padY*100).toFixed(1)+'%'
}
pad.addEventListener('pointerdown',e=>{buzz(8);moveBeacon(e);pad.setPointerCapture(e.pointerId)})
pad.addEventListener('pointermove',e=>{if(e.buttons)moveBeacon(e)})

// Live affiliate URL preview inside Drop Sheet
let affDebounce=null
function updateAffPreview(){
 clearTimeout(affDebounce)
 affDebounce=setTimeout(async()=>{
  const url=$('dUrl').value.trim(),box=$('dAffPreview')
  if(!url){box.hidden=true;return}
  try{
   const p=await api('affiliate/preview',{url,title:$('dTitle').value.trim(),isAffiliate:$('dIsAff').checked})
   box.hidden=false
   const parts=[p.networkLabel]
   if(p.tagInjected)parts.push('Amazon tag auto-applied')
   if(p.disclosureBadge)parts.push(p.disclosureBadge)
   box.textContent=parts.join(' · ')+(p.warnings?.length?' — Warning: '+p.warnings[0]:'')
   box.style.borderColor=p.warnings?.length?'#c97d3c':'#3c345a'
  }catch{box.hidden=true}
 },220)
}
$('dUrl')?.addEventListener('input',updateAffPreview)
$('dIsAff')?.addEventListener('change',updateAffPreview)

function currentClip(s){
 return s.jobs?.length?s.audience?.nowPlaying??null:s.videos?.[0]
}

async function switchQueue(id,index,when){
 if(!currentClip(state)||state.queueEditable===false)throw Error('Wait for an editable playlist to play.')
 if(state.libraryRevision)await api('move',{id,front:true})
 else for(let i=index;i>0;i--)await api('move',{id}) // Older hosts move one place at a time.
 const updated=await refresh()
 if(!updated?.review||updated.review!==state.review||updated.queueEditable===false||updated.videos?.[0]?.id!==id)
  throw Error('Queue changed. Refresh and try again.')
 if(!updated.queueChanged)throw Error('That queue is already playing.')
 await api('queue',{when,review:updated.review})
}

function queueRow(v,i,isNow,editable,cueCount,rating){
 const row=document.createElement('div');row.className='nItem'+(isNow?' active':'')
 row.innerHTML='<div class="nItemMeta"><strong></strong><small></small></div><div class="nItemBtns"></div>'
 const st=row.querySelector('strong')
 if(isNow)st.append(ico('play',11),document.createTextNode(' '))
 st.append(document.createTextNode(v.name))
 const sm=row.querySelector('small')
 sm.append(document.createTextNode(Math.round(v.duration)+'s'+(cueCount?' · '+cueCount+' drop(s)':'')))
 if(rating)sm.append(document.createTextNode(' · '),ico('starFill',10),document.createTextNode(' '+rating.avg.toFixed(1)))
 const btns=row.querySelector('.nItemBtns')
 if(i>0){
  const up=document.createElement('button');up.className='miniBtn';up.textContent='↑'
  up.ariaLabel='Move '+v.name+' up'
  up.onclick=async()=>{buzz(8);try{await api('move',{id:v.id});toast('Moved up');refresh()}catch(e){toast(e.message)}}
  btns.append(up)
  if(editable&&!isNow){
   const play=document.createElement('button');play.className='miniBtn accent';play.textContent='Next'
   play.onclick=async()=>{
    buzz(15)
    try{
     await switchQueue(v.id,i,'end')
     toast('Requested “'+v.name+'” after this clip.')
    }catch(e){toast(e.message)}
   }
   btns.append(play)
  }
 }
 return row
}

let lastQueue,lastDrops
const showQueue=playlistRows($('qList'))
function renderQueue(s,running,editable,nowClip){
 const {libraryRevision:revision,libraryDelta:delta,videos=[]}=s
 const current=running&&nowClip?.id
 const mode=JSON.stringify([running,editable,current])
 const sameMode=revision&&lastQueue?.mode===mode
 if(sameMode&&revision===lastQueue.revision)return
 const partial=sameMode&&delta&&delta.base===lastQueue.revision&&!delta.order.length
 const {ratings,cues}=s
 showQueue(videos,(v,i)=>queueRow(v,i,v.id===current,editable,cues?.[v.id]?.length,ratings?.[v.id]),partial?delta:null)
 if(!videos.length&&!partial){
  const p=document.createElement('p');p.className='nSub';p.textContent='Your playlist is empty. Add a video from the dashboard on the host computer.'
  $('qList').append(p)
 }
 lastQueue={revision,mode}
}

function renderDrops(cues,activeId){
 if(lastDrops&&lastDrops.cues===cues&&lastDrops.activeId===activeId)return
 const dropList=$('dropList');dropList.replaceChildren()
 const allCues=Object.values(cues||{}).flat()
 if(!allCues.length){
  const p=document.createElement('p');p.className='nSub';p.textContent='No shopping drops yet. Tap + New Drop above to place a spatial hotspot, affiliate link & QR code.'
  dropList.append(p)
 }else{
  for(const c of allCues){
   const pinned=activeId===c.id
   const row=document.createElement('div');row.className='nItem'+(pinned?' active':'')
   row.innerHTML='<div class="nItemMeta"><strong></strong><small></small></div><div class="nItemBtns"></div>'
   const iconName=c.type==='product'?'bag':c.type==='chapter'?'pin':'message'
   const st=row.querySelector('strong')
   st.append(ico(iconName,13),document.createTextNode(' '+c.title))
   const metaParts=[
    c.price,
    c.affiliate?.isAffiliate?c.affiliate.networkLabel:'',
    c.clicks?c.clicks+' click'+(c.clicks===1?'':'s'):'',
    c.code?'CODE '+c.code:'',
    c.hotspot?'Spatial hotspot':''
   ].filter(Boolean)
   row.querySelector('small').textContent=metaParts.join(' · ')||'Timed cue'
   const btn=document.createElement('button')
   btn.className='miniBtn '+(pinned?'danger':'accent')
   btn.textContent=pinned?'Clear':'Pin Live'
   btn.onclick=async()=>{
    buzz(14)
    try{
     await api('cues/pin',pinned?{clear:true}:{cueId:c.id,seconds:120})
     toast(pinned?'Drop cleared from screen':'Pinned “'+c.title+'” live with QR & hotspot!')
     refresh()
    }catch(e){toast(e.message)}
   }
   row.querySelector('.nItemBtns').append(btn)
   dropList.append(row)
  }
 }
 lastDrops={cues,activeId}
}

// Render live state across all 5 tabs
function render(s){
 state=s
 const {running,sending:healthy,degraded,file:nowClip}=channelProgram(s,true)
 const warn=degraded||healthy<s.jobs.length

 // Top Bar Tally with Colorblind-Safe Geometric Shapes (Circle=Live, Diamond=Rehearsal, Triangle=Warn, Square=Idle)
 $('topName').textContent=s.settings?.channelName||'247ctrl'
 const tally=$('topTally')
 const tallyClass=running?(warn?'warn':s.mode==='test'?'rehearsal':'live'):''
 tally.className='tally '+(tallyClass)
 const shapeName=running?(warn?'shapeTriangle':s.mode==='test'?'shapeDiamond':'shapeCircle'):(s.armed?'shapeDiamond':'shapeSquare')
 $('topShape').replaceChildren(ico(shapeName,9))
 $('topState').textContent=running?(s.mode==='test'?'Rehearsal':warn?'Check signal':'Sending'):s.armed?'Armed':'Offline'

 // Tab 1: On Air Monitor
 $('airMode').textContent=running?(s.mode==='test'?'Local only':healthy+'/'+s.outputs.length+' live'):'Standby'
 $('airNow').textContent=nowClip?nowClip.name:!running?'No shows queued yet':
  s.audience?.liveSource||s.relay?.source==='live'?'Live input':'Current clip unknown'
 const empty=!running&&!s.videos?.length
 const canImport=s.twitch&&s.tools&&!s.importing
 $('firstReplay').hidden=!empty||!canImport
 $('remoteAdd').hidden=!hostView||!empty||!!s.importing
 $('openVodSheet').hidden=!canImport
 $('queueStatus').hidden=!!canImport
 $('queueStatus').textContent=s.importing?'Adding video to the playlist…':'Twitch imports require yt-dlp and FFmpeg on the host computer.'
 $('tileTest').closest('.tileGrid').hidden=empty
 $('statOut').closest('.statStrip').hidden=empty
 $('airSub').textContent=s.youtubeWarning||(running?
  s.mode==='test'?'Private playback. Nothing is being published.':warn?'Check the signal in Mission Control.':'Check delivery in your platform preview.':
  s.importing?'Adding video to the playlist…':empty?(canImport?'Import a public Twitch replay or add an MP4 in the dashboard.':'Add a video in the dashboard on the host computer.'):
  s.armed?'Autopilot is armed.':'Test your playlist privately before going live.')
 $('statOut').textContent=(running&&s.mode!=='test'?healthy:0)+' / '+(s.outputs?.length||0)
 const nowR=nowClip&&s.ratings?.[nowClip.id]
 const rateEl=$('statRate')
 if(nowR)rateEl.replaceChildren(ico('starFill',13),document.createTextNode(' '+nowR.avg.toFixed(1)+' ('+nowR.count+')'))
 else rateEl.textContent='—'
 const rx=s.audience?.reactions||{fire:0,hype:0,love:0,laugh:0}
 const totalRx=(rx.fire||0)+(rx.hype||0)+(rx.love||0)+(rx.laugh||0)
 $('statHype').replaceChildren(ico('flame',13),document.createTextNode(' '+totalRx))

 // Active On-Screen Drop Banner
 const drop=s.audience?.activeCue
 $('airActiveDrop').hidden=!drop
 if(drop){
  $('airDropTitle').textContent=drop.title+(drop.price?' · '+drop.price:'')
  $('airDropMeta').textContent=[
   drop.affiliate?.disclosureBadge,
   drop.code?'CODE: '+drop.code:'',
   drop.hotspot?'Spatial hotspot active on screen':'Pinned to /watch & OBS overlay'
  ].filter(Boolean).join(' · ')
 }

 // Action Tiles & Slide-to-Stop
 $('tileTest').disabled=running||s.armed||!s.tools||!!s.importing||!s.videos?.length
 $('tileLive').disabled=$('tileTest').disabled||!s.outputs?.length||!s.review
 $('tileLiveSub').textContent=s.outputs?.length?s.outputs.length+(s.outputs.length===1?' destination':' destinations'):'Add a destination in the dashboard'
 if($('liveSheet').open&&reviewed&&(reviewed!==s.review||$('tileLive').disabled))invalidateReview()
 const editable=running&&!!nowClip&&s.queueEditable!==false
 $('tileNext').disabled=!editable||!s.audience?.upNext?.length
 $('tileBumper').disabled=!s.videos?.length||!!s.importing
 $('slideStop').hidden=!running&&!s.armed
 $('a11yStopBtn').hidden=!running&&!s.armed
 const stop=$('a11yStopBtn')
 if(stopReview!==s.review||(!running&&!s.armed)){
  stop.dataset.armed=''
  stopReview=s.review
  clearTimeout(stopResetTimer)
 }
 if(!stop.dataset.armed)stop.textContent=stopLabel(s)
 $('slideStop').querySelector('.slideLabel').textContent='Slide right to '+stopLabel(s).toLowerCase()+' →'

 // Tab 2: Queue
 renderQueue(s,running,editable,nowClip)

 // Tab 3: Sponsor Rotator + Live Shopping Drops & Spatial Hotspots
 const rot=s.rotator||{enabled:false,intervalMinutes:10,durationSec:30,slots:[]}
 const rotBtn=$('btnToggleRotator')
 if(rotBtn){
  rotBtn.textContent=rot.enabled?'Auto: Every '+rot.intervalMinutes+'m':'Auto: Off'
  rotBtn.className='miniBtn'+(rot.enabled?' accent':'')
 }
 $('rotStatusSub').textContent=rot.slots?.length
  ?(rot.slots.length+' sponsor/gear slot(s) · '+(rot.enabled?'Rotating every '+rot.intervalMinutes+' min for '+rot.durationSec+'s':'Auto-rotate paused (tap Fire Next Slate anytime)'))
  :'Add a sponsor slot in Channel tools on the dashboard to rotate it here.'
 $('btnFireSponsor').disabled=!rot.slots?.length
 const spList=$('sponsorList');spList.replaceChildren()
 for(const sl of rot.slots||[]){
  const isLive=s.audience?.activeCue?.slotId===sl.id
  const imp=sl.impressions||0,clk=sl.clicks||0
  const ctr=imp>0?((clk/imp)*100).toFixed(1)+'%':'0%'
  const row=document.createElement('div');row.className='nItem'+(isLive?' active':'')
  row.innerHTML='<div class="nItemMeta"><strong></strong><small></small></div><div class="nItemBtns"></div>'
  row.querySelector('strong').append(ico('megaphone',13),document.createTextNode(' '+(sl.brand?sl.brand+' · ':'')+sl.title))
  row.querySelector('small').textContent=[imp+' imp',clk+' click'+(clk===1?'':'s'),ctr+' CTR',sl.affiliate?.networkLabel].filter(Boolean).join(' · ')
  const fb=document.createElement('button');fb.className='miniBtn '+(isLive?'danger':'accent')
  fb.textContent=isLive?'Clear':'Fire'
  fb.onclick=async()=>{
   buzz(14)
   try{
    if(isLive){await api('sponsors/clear',{});toast('Cleared sponsor slate')}
    else{await api('sponsors/trigger',{slotId:sl.id});toast('Sponsor slate LIVE on screen!')}
    refresh()
   }catch(e){toast(e.message)}
  }
  row.querySelector('.nItemBtns').append(fb)
  spList.append(row)
 }

 renderDrops(s.cues,drop?.id)

 // Tab 4: Chat, Polls & Ratings
 $('chatLinkState').textContent=s.chatVoterStatus||'Web + Chat'
 const poll=s.audience?.poll
 const pollBody=$('pollBody');pollBody.replaceChildren()
 $('btnStartPoll').hidden=Boolean(poll)
 $('btnApplyPoll').hidden=!poll
 $('btnClosePoll').hidden=!poll
 if(poll){
  for(const o of poll.options){
   const row=document.createElement('div');row.className='nItem'
   row.innerHTML='<div class="nItemMeta"><strong></strong><small></small></div><strong style="font:600 14px Mono,monospace;color:#d8c8ff"></strong>'
   row.querySelector('strong').textContent=o.slot+'. '+o.name
   row.querySelector('small').textContent=o.votes+' vote(s)'
   row.lastElementChild.textContent=o.pct+'%'
   pollBody.append(row)
  }
 }else{
  const p=document.createElement('p');p.className='nSub';p.textContent='No active poll. Open a 2-option vote for /watch & Twitch chat (!vote 1/2).'
  pollBody.append(p)
 }
 $('rxSummary').replaceChildren(
  ico('flame',12),document.createTextNode(String(rx.fire||0)),
  document.createTextNode(' · '),
  ico('bolt',12),document.createTextNode(String(rx.hype||0)),
  document.createTextNode(' · '),
  ico('heart',12),document.createTextNode(String(rx.love||0))
 )
 const hall=$('hallList');hall.replaceChildren()
 if(s.audience?.topRated?.length){
  for(const [i,item] of s.audience.topRated.entries()){
   const row=document.createElement('div');row.className='nItem'
   row.innerHTML='<div class="nItemMeta"><strong></strong><small></small></div><strong style="display:inline-flex;align-items:center;gap:4px;font:600 14px Mono,monospace;color:#ffda7b"></strong>'
   row.querySelector('strong').textContent=(i+1)+'. '+item.name
   row.querySelector('small').textContent=item.count+' viewer rating(s)'
   row.lastElementChild.replaceChildren(ico('starFill',12),document.createTextNode(item.avg.toFixed(1)))
   hall.append(row)
  }
 }else{
  const p=document.createElement('p');p.className='nSub';p.textContent='No ratings yet. Viewers can rate live via /watch or !rate 1-5 in Twitch chat.'
  hall.append(p)
 }

 // Tab 5: Destinations & Logs
 $('btnPausePilot').hidden=!s.armed
 const dList=$('destList');dList.replaceChildren()
 if(!s.outputs?.length){
  const p=document.createElement('p');p.className='nSub';p.textContent='Add a destination in the dashboard on the host computer.'
  dList.append(p)
 }else{
  s.outputs.forEach((o,idx)=>{
   const job=s.mode==='test'?null:s.jobs?.[idx]
   const row=document.createElement('div');row.className='nItem'
   row.innerHTML='<div class="nItemMeta"><strong></strong><small></small></div><div class="nItemBtns"></div>'
   row.querySelector('strong').replaceChildren(ico('lock',12),document.createTextNode(' '+o.name))
   row.querySelector('small').textContent=job?(job.status+' · '+(job.fps?job.fps+' fps · ':'')+job.retries+' retries'):'Configured · Idle'
   if(job?.status==='retrying'){
    const rb=document.createElement('button');rb.className='miniBtn accent';rb.textContent='Retry'
    rb.onclick=async()=>{buzz(12);try{await api('retry',{id:o.id});toast('Retrying '+o.name);refresh()}catch(e){toast(e.message)}}
    row.querySelector('.nItemBtns').append(rb)
   }
   dList.append(row)
  })
 }
 const logList=$('logList');logList.replaceChildren()
 if(!s.events?.length)logList.textContent='No recent activity.'
 for(const ev of (s.events||[]).slice(0,8)){
  const row=document.createElement('div');row.className='nItem'
  row.innerHTML='<div class="nItemMeta"><strong></strong><small></small></div>'
  row.querySelector('strong').textContent=ev.message
  row.querySelector('small').textContent=new Date(ev.at).toLocaleTimeString()
  logList.append(row)
 }
}

const refresh=coalesceRefresh(refreshState)
async function refreshState(){
 const request=++stateRequest
 try{
  const snapshot=await readState(request)
  if(request!==stateRequest)return
  updateOfflineBanner(false)
  render(snapshot)
  if(readQueue().length)void flushOfflineQueue()
  return snapshot
 }catch{
  if(request!==stateRequest)return
  lastQueue=lastDrops=null
  disconnected()
 }
}

// Primary Actions
function invalidateReview(){
 reviewed=null
 $('confirmGoLive').disabled=true
 sheetError($('liveSheet'),'The channel changed or lost connection. Close this window and review the broadcast again.')
}
function disconnected(){
 updateOfflineBanner(true)
 $('topShape').replaceChildren(ico('shapeTriangle',9))
 $('topState').textContent='Reconnecting…'
 $('topTally').className='tally warn'
 $('tileLive').disabled=$('tileTest').disabled=true
 if($('liveSheet').open&&reviewed)invalidateReview()
}
$('tileTest').onclick=async()=>{
 buzz(14)
 try{await api('start',{test:true,review:state.review});toast('Private rehearsal started');refresh()}
 catch(e){toast(e.message)}
}
$('tileLive').onclick=()=>{
 buzz(12)
 reviewed=state.review
 $('confirmGoLive').disabled=false
 $('liveSheetSummary').textContent=(state.liveConfigured?'A compatible live input takes priority over the playlist. ':'')+'Starting sends video to every destination below.'+(state.resume?' Broadcasting resumes after a server restart until you stop it.':'')
 const box=$('liveSheetDests');box.replaceChildren()
 for(const o of state.outputs){
  const el=document.createElement('div');el.className='nItem'
  el.innerHTML='<div class="nItemMeta"><strong></strong></div>'
  el.querySelector('strong').replaceChildren(ico('lock',12),document.createTextNode(' '+o.name))
  box.append(el)
 }
 $('liveSheet').showModal()
}
$('confirmGoLive').onclick=async()=>{
 if(!reviewed||reviewed!==state?.review||$('tileLive').disabled)return invalidateReview()
 buzz(20)
 const review=reviewed
 reviewed=null
 $('confirmGoLive').disabled=true
 try{await api('start',{review});$('liveSheet').close();toast('Broadcast requested. Check your platform preview.');refresh()}
 catch(e){sheetError($('liveSheet'),e.message+' Close and review again.')}
}
$('tileNext').onclick=async()=>{
 buzz(14)
 try{
  const id=state.audience.upNext[0].id
  await switchQueue(id,state.videos.findIndex(v=>v.id===id),'now')
  toast('Switch requested. Check the on-air monitor.')
 }catch(e){toast(e.message)}
}
$('tileBumper').onclick=async()=>{
 buzz(12)
 try{toast('Rendering bumper…');const d=await api('stinger',{});toast('Added: '+d.name);refresh()}
 catch(e){toast(e.message)}
}
$('airClearDrop').onclick=async()=>{
 buzz(10)
 try{await api('cues/pin',{clear:true});toast('Cleared on-screen drop');refresh()}
 catch(e){toast(e.message)}
}
$('btnToggleRotator').onclick=async()=>{
 buzz(12)
 try{
  const next=!state?.rotator?.enabled
  await api('sponsors/config',{enabled:next})
  toast(next?'Sponsor rotator enabled':'Sponsor rotator paused')
  refresh()
 }catch(e){toast(e.message)}
}
$('btnFireSponsor').onclick=async()=>{
 buzz(14)
 try{const d=await api('sponsors/trigger',{});toast('Fired: '+(d.activeCue?.title||'Sponsor slate'));refresh()}
 catch(e){toast(e.message)}
}
$('btnClearSponsor').onclick=async()=>{
 buzz(10)
 try{await api('sponsors/clear',{});toast('Cleared sponsor slate');refresh()}
 catch(e){toast(e.message)}
}
// WCAG 2.5.7 Accessible 2-tap Stop Fallback (no drag gesture required)
let stopResetTimer=null,stopReview=null
function stopLabel(s){return s?.armed?'Stop & disarm':s?.mode==='test'?'Stop test':'Stop stream'}
$('a11yStopBtn').onclick=async()=>{
 buzz(14)
 const btn=$('a11yStopBtn')
 if(btn.dataset.armed!=='1'){
  btn.dataset.armed='1'
  btn.textContent='Tap again within 5 seconds to '+stopLabel(state).toLowerCase()
  clearTimeout(stopResetTimer)
  stopResetTimer=setTimeout(()=>{btn.dataset.armed='';btn.textContent=stopLabel(state)},5000)
  return
 }
 clearTimeout(stopResetTimer)
 btn.dataset.armed='';btn.textContent='Stopping…'
 try{await api('stop',{});toast('Stream stopped safely');refresh()}
 catch(err){toast(err.message);btn.textContent=stopLabel(state)}
}

// Sheets: Add Twitch VOD & New Spatial Drop
$('firstReplay').onclick=()=> $('openVodSheet').click()
$('openVodSheet').onclick=()=>{buzz(10);$('vodSheet').showModal()}
$('vodForm').onsubmit=async e=>{
 e.preventDefault();buzz(14)
 if(!confirm('I have permission to import and broadcast this Twitch recording. Add it to the playlist?'))return
 try{await api('twitch',{url:$('vodUrl').value.trim(),authorized:true});$('vodForm').reset();$('vodSheet').close();toast('Importing Twitch VOD…');refresh()}
 catch(err){sheetError($('vodSheet'),err.message)}
}
$('openDropSheet').onclick=()=>{buzz(10);$('dAffPreview').hidden=true;$('dropSheet').showModal()}
$('dropForm').onsubmit=async e=>{
 e.preventDefault();buzz(16)
 try{
  const targetVid=currentClip(state)?.id
  if(!targetVid)throw Error(state?.jobs?.length?'Wait for a playlist clip to play.':'Add at least one video first.')
  const concept=$('dConcept').value.trim()
  const tracked=await api('hotspots/track',{videoId:targetVid,concept,point:{x:padX,y:padY},atSec:0,durationSec:90})
  const saved=await api('cues',{
   videoId:targetVid,type:'product',atSec:0,durationSec:90,
   title:$('dTitle').value.trim(),price:$('dPrice').value.trim(),
   code:$('dCode').value.trim(),url:$('dUrl').value.trim(),
   isAffiliate:$('dIsAff').checked,
   hotspot:tracked.hotspot
  })
  await api('cues/pin',{cueId:saved.cue.id,seconds:120})
  $('dropForm').reset();$('dAffPreview').hidden=true;$('dropSheet').close()
  toast('Spatial drop pinned LIVE on screen!')
  refresh()
 }catch(err){sheetError($('dropSheet'),err.message)}
}

// Polls & Autopilot & Copy Links
$('btnStartPoll').onclick=async()=>{buzz(12);try{await api('audience/poll',{auto:true});toast('Poll live on /watch & chat!');refresh()}catch(e){toast(e.message)}}
$('btnApplyPoll').onclick=async()=>{buzz(14);try{const d=await api('audience/apply',{when:'end'});toast(d.message||'Winner queued!');refresh()}catch(e){toast(e.message)}}
$('btnClosePoll').onclick=async()=>{buzz(10);try{await api('audience/close',{});toast('Poll closed');refresh()}catch(e){toast(e.message)}}
$('btnPausePilot').onclick=async()=>{buzz(14);try{await api('workflow',{action:'pause'});toast('Autopilot paused');refresh()}catch(e){toast(e.message)}}
$('copyWatchUrl').onclick=async()=>{buzz(8);const u=location.origin+'/watch';try{await navigator.clipboard.writeText(u);toast('Copied '+u)}catch{toast(u)}}
const copyPreset=async(qs,label)=>{
 buzz(8)
 const u=location.origin+'/watch?'+qs
 try{await navigator.clipboard.writeText(u);toast('Copied '+label)}catch{toast(u)}
}
$('copyOverlayTwitch').onclick=()=>copyPreset('overlay=1&safe=twitch','Twitch Safe OBS Overlay')
$('copyOverlayYoutube').onclick=()=>copyPreset('overlay=1&safe=youtube','YouTube Safe OBS Overlay')
$('copyOverlay4k').onclick=()=>copyPreset('overlay=1&safe=both&scale=1.25&cc=1','Dual 4K Safe + Live CC Overlay')

// Authentic iOS Slide-to-Stop Gesture
const track=$('slideStop'),thumb=$('slideThumb'),fill=$('slideFill')
let sliding=false,startX=0,maxDist=0
thumb.addEventListener('pointerdown',e=>{
 sliding=true;startX=e.clientX;maxDist=track.clientWidth-thumb.offsetWidth-10
 thumb.setPointerCapture(e.pointerId);buzz(8)
})
thumb.addEventListener('pointermove',e=>{
 if(!sliding)return
 const dx=Math.min(maxDist,Math.max(0,e.clientX-startX))
 thumb.style.transform=`translateX(${dx}px)`
 fill.style.width=(dx+thumb.offsetWidth+5)+'px'
 if(dx>=maxDist*0.92){
  sliding=false;buzz(30)
  thumb.style.transform='';fill.style.width='0'
  api('stop',{}).then(()=>{toast('Stream stopped safely');refresh()}).catch(err=>toast(err.message))
 }
})
const endSlide=()=>{if(!sliding)return;sliding=false;thumb.style.transform='';fill.style.width='0'}
thumb.addEventListener('pointerup',endSlide)
thumb.addEventListener('pointercancel',endSlide)

refresh()
function connectStream(){
 try{
  const es=new EventSource('/api/events')
  es.addEventListener('open',()=>{updateOfflineBanner(false);void flushOfflineQueue();refresh()})
  es.addEventListener('state',()=>refresh())
  es.addEventListener('error',disconnected)
 }catch{}
}
connectStream()
window.addEventListener('online',()=>{toast('Back online · syncing state');void flushOfflineQueue();refresh()})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
setInterval(refresh,5000)
