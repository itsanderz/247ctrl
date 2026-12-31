// No external assets or platform calls. All user-supplied text goes through textContent.
const launch=document.querySelector('#launch')
launch.innerHTML=`
<section aria-label="Channel readiness">
<div><strong id="step"></strong><p id="why"></p></div>
<div class="launchActions">
<button id="sample" class="primary">Try a private demo</button>
<button id="nextStep"></button>
<a id="protect" href="#shield">Protect a live feed ↗</a>
</div>
</section>
<dialog id="demoPlayer" aria-labelledby="demoLabel">
<h2 id="demoLabel">Private rehearsal</h2><p id="demoResult" role="status"></p>
<video controls muted loop playsinline hidden></video>
<div class="launchActions"><form method="dialog"><button>Done</button></form>
<button class="primary" id="demoAdd" hidden>Add your first video</button></div></dialog>
<dialog id="review" aria-labelledby="reviewLabel">
<h2 id="reviewLabel">Review your broadcast</h2>
<p id="reviewProgram"></p><p id="replayHint">Showing recorded video on Twitch? Select Rerun and add [Rerun] to your title and Go Live notification before sending.</p><ol id="sendList"></ol><p id="restartRule"></p>
<p id="reviewError" role="alert"></p>
<div class="launchActions"><form method="dialog"><button autofocus>Cancel</button></form>
<button class="primary" id="confirmStart"></button></div></dialog>`
const space=document.createElement('p')
space.id='capacity'
document.querySelector('#videos').before(space)
const uploadProblem=document.createElement('p')
uploadProblem.setAttribute('role','alert')
space.after(uploadProblem)
const timing=document.createElement('div')
timing.id='queuePlan'
timing.innerHTML=`<p id="queueNotice" role="status"></p>
<div id="timingControls"><label>Switch playlist<select id="moment">
<option value="end">After this clip</option><option value="time">At a time…</option><option value="now">Now</option>
</select></label><label id="dateField" hidden>Local date and time<input type="datetime-local" id="switchTime"></label>
<button class="primary" id="applyQueue">Schedule change</button></div>
<button id="cancelQueue" hidden>Cancel change</button>`
uploadProblem.after(timing)
const swap=timing.querySelector('#applyQueue'),notice=timing.querySelector('#queueNotice')
function queueLabels(){
 const when=$('#moment').value
 $('#dateField').hidden=when!=='time'
 swap.textContent=when==='now'?'Apply queue now':when==='end'?'Finish clip & switch':'Schedule change'
}
timing.querySelector('#moment').onchange=queueLabels
timing.querySelector('#cancelQueue').onclick=()=>action('queue/cancel',{id:data.relay?.pending?.id})
swap.onclick=async()=>{
 const {review,videos,mode,relay}=data
 const when=$('#moment').value
 const at=when==='time'?new Date($('#switchTime').value).getTime():undefined
 if(when==='time'&&!(at>Date.now()&&at<=Date.now()+604800000)){
  notice.textContent='Choose a future time within seven days.'
  return
 }
 const timing=when==='time'?'on '+new Date(at).toLocaleString():when==='end'?'after this clip':'now'
 const question=relay?.source==='live'?'Update the backup playlist ':'Switch the playlist '
 if(!confirm(question+timing+'? First clip: '+videos[0].name+'. '+(when==='end'?'':'This can cut a clip short. ')+(mode==='test'?'Playback stays private.':'Applies to all active destinations.')))return
 swap.disabled=true
 if(!await action('queue',{review,when,at})){
  notice.textContent=$('#info').textContent
  swap.disabled=false
 }
}
function checkSpace(f,s){
 const problem=!s?'Reconnect to the server before uploading.':!f.size?'Choose a video with content.':f.size>1e11?'This file exceeds 100 GB. Trim it or split it into smaller MP4s before uploading.':
 !s.pausedUpload&&s.freeBytes!=null&&s.freeBytes<f.size+1e9?'Free up '+Math.ceil((f.size+1e9-s.freeBytes)/1e8)/10+' GB before uploading. Keep 1 GB in reserve.':''
 uploadProblem.textContent=problem
 return !problem
}
let trying=false
function shieldGuide(s,uploading){
 const r=s.relay,drill=r?.drill,button=$('#drillGo')
 const steps=$('#shieldSteps').children
 const ready=!!s.videos.length
 for(const [i,done] of [ready,s.liveConfigured,drill==='returned'].entries())steps[i].classList.toggle('done',!!done)
 const directions={
  waiting:r?.live==='incompatible'?'Match H.264 and AAC settings on the live encoder and backup.':'Start your test encoder. Waiting for a compatible live signal.',
  live:r?.backup==='ready'?'Live selected. Disconnect only the test encoder. Leave this rehearsal running.':'Waiting for the backup video to be ready.',
  backup:'Backup selected. Reconnect your test encoder and wait for live video.',
  returned:r?.source==='live'?'Live → backup → live observed locally. No destination was contacted.':'Return observed earlier. The live source is currently unavailable.'
 }
 const [title,help,go]=drill?['End rehearsal',directions[drill],()=>action('stop',{drill:s.review})]:
  s.armed?['View schedule','Pause Autopilot before starting a private rehearsal.',()=>location.hash=document.body.classList.contains('channelMode')?'automation':'pilot']:
  s.jobs.length?['View playback','Stop playback before starting a private rehearsal.',()=>location.hash=document.body.classList.contains('channelMode')?'room':'jobs']:
  !ready?['Choose backup','Add an MP4. Your playlist plays while the source is unavailable.',()=>$('#upload').click()]:
  !s.liveConfigured?['Connect live input','Paste the playback URL from your relay below. Keep your publish key separate.',()=>$('#live input').focus()]:
  ['Rehearse privately','Use a dedicated test feed. No destination is needed. The whole playlist is your backup.',()=>action('start',{test:true,review:s.review})]
 $('#drillStatus').textContent=help
 button.textContent=title
 button.disabled=!drill&&(uploading||!!s.importing||!s.tools)
 button.onclick=async()=>{if(await go()===false)$('#drillStatus').textContent=$('#info').textContent}
}
function launchView(s,uploading){
 shieldGuide(s,uploading)
 const running=s.jobs.length>0,empty=!s.videos.length
 const busy=uploading||!!s.importing||trying
 const free=s.freeBytes
 const {bytes,seconds,blocked}=playlistTotals(s.videos)
 const rate=seconds&&bytes?bytes/seconds:750000
 space.textContent=free==null?'Storage estimate unavailable.':(free/1e9).toFixed(1)+' GB free · about '+(Math.max(0,free-1e9)/rate/3600).toFixed(1)+' h '+(seconds?'at this playlist’s bitrate':'at 6 Mbps')+' with 1 GB reserved. Conversion needs extra space.'
 const update=s.relay?.update
 displayAlerts(s)
 const plan=s.relay?.pending
 $('#timingControls').hidden=!s.queueChanged
 $('#cancelQueue').hidden=!plan
 queueLabels()
 swap.disabled=busy||blocked||s.relay?.backup!=='ready'
 notice.textContent=plan&&update==='scheduled'?(plan.when==='time'?'Scheduled for '+new Date(plan.at).toLocaleString():(plan.deferred?'Switch delayed. Retrying after this clip · about ':'Switching after this clip · about ')+Math.ceil((s.relay.clip?.remainingMs||0)/1000)+'s left')+(plan.persistent?'. Survives restart. Stop cancels the switch.':'. Stop or restart cancels the switch.'):
  update==='checking'?'Checking the new queue while playback continues…':
  s.queueChanged&&update==='rejected'?'Switch cancelled. The previous queue is still selected. Check encoding and try again.':
  s.queueChanged?'Saved for next start. Switch sooner during this session.':update==='applied'?'Updated queue in use.':update==='cancelled'?'Change cancelled.':''
 const test=s.mode==='test',out=s.outputs.length
 const checked=s.jobs.filter(j=>j.delivery==='confirmed'&&j.checked&&s.serverTime-j.checked<=60000&&s.serverTime>=j.checked&&j.status==='running'&&!j.issues?.length&&!j.degraded&&s.serverTime-j.updated<5000).length
 const single=out===1?'1 destination':out+' destinations'
 const [step,why,label,go]=running?
  test?['Private playback','Nothing is being sent to a destination. Stop before going live.']:
  [checked+' of '+s.jobs.length+' receivers checked successfully in the last minute','Open each platform to confirm viewer access. The clip preview shows a file.','View delivery','#jobs']:
  !s.tools?['Install FFmpeg to begin','Install FFmpeg and ffprobe on this server, then restart 247ctrl.']:
  s.armed?['Autopilot is armed','Pause the schedule to switch to manual control.','View schedule','#pilot']:
  busy?['Preparing media','You can review your settings while you wait.']:
  blocked?['A recording needs attention','Restore or remove the damaged clip before starting.','Check playlist','#library']:
  empty?['Try your first channel','Test picture and sound privately, or start with your own MP4.','Add video','upload']:
  !out?['Ready for a private test','Choose Test privately to check the loop. Add a destination when you’re ready to share.','Add destination','#routes']:
  ['Ready to review · '+single,(s.liveConfigured?'Live input takes priority. ':'')+'Check your destinations before sending.']
 $('#step').textContent=step
 $('#why').textContent=why
 $('#nextStep').hidden=!go
 $('#nextStep').textContent=label||''
 $('#nextStep').onclick=()=>{if(go==='upload')$('#upload').click();else if(go)location.hash=go}
 $('#sample').hidden=!empty||!s.tools||busy||s.armed||running
 $('#protect').hidden=!s.tools||!empty||running||s.armed||!!s.liveConfigured
 $('#start').disabled||=blocked||s.armed||busy
 $('#test').disabled||=blocked||s.armed||busy
 $('#start').textContent='Review & go live'
 $('#stop').textContent=s.armed?'Stop & disarm':test?'Stop test':'Stop stream'
}
document.querySelector('#demoAdd').onclick=()=>{
 $('#demoPlayer').close()
 if(document.body.classList.contains('channelMode')){
  if($('#cmWelcome')&&!$('#cmWelcome').hidden)$('#cmFirstPick').click()
  else $('#cmAdd').click()
 }
 else $('#pickFile').click()
}
document.querySelector('#sample').onclick=async()=>{
 const dialog=$('#demoPlayer'),video=dialog.querySelector('video')
 if(trying){dialog.showModal();return}
 trying=true
 $('#demoAdd').textContent=$('#cmWelcome')&&!$('#cmWelcome').hidden?'Choose & play privately':'Add your first video'
 $('#demoAdd').hidden=true
 $('#demoResult').textContent='Generating a three-second clip and checking two passes…'
 dialog.showModal()
 try{
  const r=await fetch('/api/rehearse',{method:'POST',headers:{'X-247':'1'},body:'{}'})
  const result=await r.json()
  if(!r.ok)throw Error(result.error)
  if(!dialog.open)return
  video.src=URL.createObjectURL(new Blob([Uint8Array.from(atob(result.clip),c=>c.charCodeAt(0))],{type:'video/mp4'}))
  video.hidden=false
  $('#demoResult').textContent='Your server checked the clip twice. Unmute to hear the test tone. This private demo won’t appear in your playlist.'
  $('#demoAdd').hidden=false
  video.muted=true
  video.play().catch(()=>{})
 }catch(e){$('#demoResult').textContent=e.message}
 finally{trying=false;refresh()}
}
document.querySelector('#demoPlayer').onclose=()=>{
 const video=$('#demoPlayer video')
 video.pause()
 if(video.src)URL.revokeObjectURL(video.src)
 video.removeAttribute('src');video.load();video.hidden=true
}
function reviewStart(s){
 const dialog=$('#review'),btn=$('#confirmStart')
 dialog.reviewed=s.review
 $('#reviewProgram').textContent=(s.liveConfigured?'A compatible live feed takes priority. Backup starts with ':'Loop starts with ')+s.videos[0].name+' · '+s.videos.length+' queued.'
 const chats=[s.settings?.chatVotingChannel&&'Twitch '+s.settings.chatVotingChannel,s.settings?.kickChatChannel&&'Kick '+s.settings.kickChatChannel,s.settings?.youtubeLiveChatId&&'YouTube '+s.settings.youtubeLiveChatId].filter(Boolean)
 if(s.watching)$('#reviewProgram').textContent+=' Encore watches '+s.watching+'.'
 if(chats.length)$('#reviewProgram').textContent+=' Chat · '+chats.join(' / ')
 $('#replayHint').hidden=s.youtubeOnly===true
 $('#sendList').replaceChildren(...s.outputs.map(o=>{const item=document.createElement('li');item.textContent=o.name+(o.rate?' · '+o.rate+' kbps':'')+(o.sync?' · Automatic Twitch replay title':'')+(o.youtube?' · YouTube '+o.youtube.privacy+' · '+o.youtube.status+' · '+new Date(o.youtube.start).toLocaleString():'');return item}))
 $('#restartRule').textContent=(s.resume?'Resumes after a server restart until you stop it.':'Stays offline after a server restart.')+' Sending may put you on air immediately. '+(s.localOBS?'Keep this computer awake and online.':'Keep the broadcast server online. You can close this browser.')
 $('#reviewError').textContent=''
 btn.textContent='Start sending to '+s.outputs.length+(s.outputs.length===1?' destination':' destinations')
 btn.disabled=false
 btn.onclick=async()=>{
  if(btn.disabled||dialog.reviewed!==s.review)return
  btn.disabled=true
  if(await action('start',{review:s.review})){
   dialog.close()
   if(!document.body.classList.contains('channelMode'))location.hash='canvas'
  }
  else $('#reviewError').textContent=$('#info').textContent+' Close and review again.'
 }
 dialog.showModal()
}

const alertButton=document.createElement('button'),alertInfo=document.createElement('p')
alertButton.className='small'
alertButton.textContent='Enable browser alerts'
document.querySelector('#history h2').after(alertButton)
document.querySelector('#history .row').after(alertInfo)
let alerting=false,lastAlert
alertButton.hidden=!('Notification' in window)
alertButton.onclick=async()=>{
 try{
  alerting=!alerting&&await Notification.requestPermission()==='granted'
  lastAlert=data?.alerts?.[0]?.id
  alertButton.textContent=alerting?'Disable browser alerts':'Enable browser alerts'
  if(!alerting&&Notification.permission!=='granted')alertButton.textContent='Allow alerts in browser settings'
 }catch{alerting=false;alertButton.textContent='Notifications unavailable'}
 schedulePoll()
}
function displayAlerts(s){
 alertInfo.textContent=(alerting?'Alerts on while this tab stays open. ':'')+(s.alertBacklog?s.alertBacklog+' alerts waiting for delivery. ':s.webhook?'Server webhook configured. ':'')+(s.alerts[0]?.content||'')
 if(!alerting||!s.alerts.length)return
 const previous=s.alerts.findIndex(a=>a.id===lastAlert)
 const recent=s.alerts.slice(0,previous<0?s.alerts.length:previous)
 lastAlert=s.alerts[0].id
 for(const a of recent.reverse()){
  try{new Notification('247ctrl',{body:a.content,tag:a.id})}
  catch{alerting=false;alertButton.textContent='Notifications unavailable'}
 }
}

const trim=document.createElement('details')
trim.id='trim'
trim.innerHTML=`<summary>Trim a copy</summary>
<p>Keep the original and add a new clip to your playlist. Cuts snap inward to keyframes without re-encoding.</p>
<div class="cutFields"><label>Start in seconds<input type="number" id="cutStart" min="0" step="0.001"></label>
<button id="setStart">Start here</button><label>End in seconds<input type="number" id="cutEnd" min="0" step="0.001"></label>
<button id="setEnd">End here</button></div>
<p id="cutStatus" role="status"></p><button class="primary" id="saveCut">Check cut</button>`
document.querySelector('#clipPlayer').append(trim)
let trimSession
function closeTrim(){trimSession=null}
function setupTrim(id,duration,locked,range){
 const session=trimSession={}
 const video=$('#clipPlayer video'),start=$('#cutStart'),end=$('#cutEnd'),btn=$('#saveCut'),status=$('#cutStatus')
 trim.open=!!range&&!locked;trim.hidden=locked
 start.value=(range?.start??0).toFixed(3)
 end.value=Math.min(range?.end??duration,duration).toFixed(3)
 if(range)video.currentTime=range.start
 function reset(){
  session.token=null
  btn.disabled=false;btn.textContent='Check cut'
  status.textContent=''
 }
 reset()
 start.oninput=end.oninput=reset
 $('#setStart').onclick=()=>{start.value=video.currentTime.toFixed(3);reset()}
 $('#setEnd').onclick=()=>{end.value=video.currentTime.toFixed(3);reset()}
 btn.onclick=async()=>{
  const saving=!!session.token
  const range={id,start:start.valueAsNumber,end:end.valueAsNumber,action:saving?'save':'preview',token:session.token}
  if(!(range.start>=0&&range.end>range.start)){status.textContent='Choose a start before the end.';return}
  const fields=[start,end,btn,$('#setStart'),$('#setEnd')]
  fields.forEach(el=>el.disabled=true)
  status.textContent=saving?'Copying the selected recording…':'Finding keyframes…'
  try{
   const r=await fetch('/api/trim',{method:'POST',headers:{'X-247':'1'},body:JSON.stringify(range)})
   const result=await r.json()
   if(saving)await refresh()
   if(session!==trimSession)return
   if(!r.ok)throw Error(result.error)
   if(saving){
    $('#clipPlayer').close()
    $('#info').textContent='Trimmed copy added. Preview it in your playlist.'
   }else{
    session.token=result.token
    status.textContent='Selected '+result.from+'s to '+result.to+'s · '+(result.to-result.from).toFixed(2)+' seconds'
    btn.textContent='Add trimmed copy'
    video.currentTime=result.from
   }
  }catch(e){if(session===trimSession){reset();status.textContent=e.message}}
  finally{if(session===trimSession)fields.forEach(el=>el.disabled=false)}
 }
 for(const el of trim.querySelectorAll('input,button'))el.disabled=false
}
