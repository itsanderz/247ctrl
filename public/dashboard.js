let checkingLibrary=false
const $=s=>document.querySelector(s)
let data,last='',rowControls='',uploading=false,policyKey
const rules=$('#qualityRules')
const boxes=[...rules.querySelectorAll('input')]
// Reuse the Channel forms and review dialogs without resetting unfinished edits.
const studioLinks=[...$('#studioNav').querySelectorAll('a')]
function syncStudio(channel){
 if(channel){if(data)updateStudioPreview();return}
 const id=location.hash.slice(1),target=document.getElementById(id)
 const view=target?.closest('#library,#shield,#pilot')?.id||
   (target?.closest('.plans')?'routes':target?.closest('#history,#samples')?'history':'canvas')
 document.body.dataset.studio=view
 for(const link of studioLinks){
  if(link.hash==='#'+view){
   link.setAttribute('aria-current','page')
   $('#studioHeading').textContent=view==='canvas'?'Studio overview':link.textContent.trim()
  }else link.removeAttribute('aria-current')
 }
 if(data)updateStudioPreview()
 if(id==='samples')$('#samples').open=true
 if(id==='pilot'&&$('#wfPanel')?.hidden)$('#wfEdit').click()
 requestAnimationFrame(()=>{
  if(document.body.classList.contains('channelMode')||location.hash.slice(1)!==id)return
  if(id==='pickFile'){
   target.focus({preventScroll:true})
   target.scrollIntoView({block:'center',behavior:'instant'})
  }else if(id==='twitch'||id==='live'){
   target.querySelector('input').focus({preventScroll:true})
   target.scrollIntoView({block:'center',behavior:'instant'})
  }else if((id==='jobs'&&target.childElementCount)||id==='samples'){
   target.scrollIntoView({block:'center',behavior:'instant'})
  }else{
   scrollTo({top:0,behavior:'instant'})
   if(id)$('#studioHeading').focus({preventScroll:true})
  }
 })
}
for(const link of studioLinks)link.addEventListener('click',e=>{
 if(link.hash===location.hash){e.preventDefault();syncStudio(false)}
})
function chooseStudioVideo(){
 if(!data||uploading||$('#upload').disabled)return
 // Keep the chooser in the click gesture and its progress and pause controls in view.
 if(document.body.classList.contains('channelMode')||document.body.dataset.studio!=='library')location.hash='pickFile'
 $('#upload').click()
}
$('#pickFile').onclick=chooseStudioVideo
function qualityHint(){
 const preset=$('#quality').value
 $('#qualityHint').textContent=preset==='original'?'Use matching H.264 and AAC clips. For automatic matching up to 10 GB, use Add video in Channel mode.':
  'Optimizing SDR video can reduce detail. Keep your original.'
}
$('#quality').onchange=qualityHint
function advice(issues=[]){
 if(issues.includes('drift'))return 'Audio timing is slipping. Check the encoder clock and audio sample rate.'
 if(issues.includes('freeze'))return 'Still picture detected. Check your camera or capture source.'
 if(issues.includes('silence'))return 'Silence detected. Check the audio mixer and mute button.'
 return ''
}
function renderRules(q,busy){
 rules.hidden=!data.liveConfigured
 rules.querySelector('fieldset').disabled=busy
 const key=JSON.stringify(data.qualityPolicy)
 if(key!==policyKey){
  policyKey=key
  for(const box of boxes)box.checked=data.qualityPolicy.includes(box.value)
  $('#ruleStatus').textContent=''
 }
 const panel=$('#qualitySummary')
 panel.hidden=!q
 if(!q)return
 panel.dataset.warning=String(q.holding||q.issues.length>0||q.status==='unavailable')
 const hold=q.holding?(data.relay.source==='playlist'?'Backup selected. ':'Backup requested. '):''
 panel.textContent=hold+'Live checks · '+q.status+(q.driftMs===null?'':' · Audio clock '+q.driftMs+' ms')+
   (q.issues.length?' · '+q.issues.join(' + '):q.holding?' · Waiting for stable live input':'')
}
rules.onchange=e=>{
 if(e.target===boxes[0]&&!boxes[0].checked)for(const b of boxes)b.checked=false
 else if(e.target.checked)boxes[0].checked=true
 $('#ruleStatus').textContent='Unsaved changes'
}
rules.onsubmit=async e=>{
 e.preventDefault()
 const policy=boxes.filter(b=>b.checked).map(b=>b.value)
 if(await action('quality',{policy}))$('#ruleStatus').textContent='Saved for the next start'
}
function el(tag,label,fn){const e=document.createElement(tag);e.textContent=label;if(fn)e.onclick=fn;return e}
function row(...items){const r=el('div','');r.className='row';r.append(...items);return r}
const showVideos=playlistRows($('#videos'))
function previewClip({id,duration,name},range){
 $('#clipTitle').textContent=name||'File preview'
 $('#clipPlayer video').src='/video/'+id
 setupTrim(id,duration,studioLocks(data,uploading).locked,range)
 $('#clipPlayer').showModal()
}
function videoRow(video,i,locks){
 const {id,name,duration,size,quarantined}=video
 const preview=el('button','',()=>previewClip(video))
 const meta=el('span','')
 meta.append(el('b',name),el('small',studioDuration(duration)+' · '+(size/1e6).toFixed(1)+' MB'+(quarantined?' · File damaged or missing':'')))
 preview.append(el('small',String(i+1).padStart(2,'0')),Ico.el('play',15),meta)
 preview.disabled=!!quarantined
 function move(down){
  const label=down?'Move down':'Move up'
  const button=el('button','',async()=>{
   if(await action('move',{id,down})){
    const current=[...$('#videos').querySelectorAll('[data-clip]')].find(b=>b.dataset.clip===id)
    const next=current?.querySelector(down?'.down':'.up')
    if(next)(next.disabled?current.querySelector('button'):next).focus()
   }
  })
  button.className=down?'down':'up'
  button.disabled=locks.queueLocked||(down?i===data.videos.length-1:!i)
  button.title=label
  button.setAttribute('aria-label',label+' · '+name)
  button.append(Ico.el(button.className))
  return button
 }
 const repeat=el('button','Repeat',()=>action('repeat',{id}))
 repeat.disabled=locks.queueLocked||!!quarantined
 const remove=el('button','Remove',async()=>{
  if(!confirm('Remove “'+name+'” from this playlist?'))return
  if(await action('remove',{id,soft:true}))window.showDashboardUndo('Removed “'+name+'”',()=>action('restore',{id}))
 })
 remove.disabled=!!locks.locked
 const item=row(preview,move(false),move(true),repeat,remove)
 item.dataset.clip=id
 return item
}
function renderStudioPlaylist(){
 if(!data)return
 const search=$('#studioSearch')
 const {items,positions}=studioPlaylist(data.videos,search.value)
 const locks=studioLocks(data,uploading)
 $('#studioFilter').hidden=data.videos.length<5&&!search.value
 $('#queueTitle').textContent='Play order · '+data.videos.length
 $('#queueEmpty').textContent=!items.length?(positions?'No videos match your search.':'Choose an MP4 to start your playlist.'):
  locks.queueLocked?'Wait for the transfer or playlist switch to finish before editing.':locks.locked?'Stop playback and pause Autopilot to trim, check or remove recordings.':''
 showVideos(items,(v,i)=>videoRow(v,positions?.get(v.id)??i,locks))
}
$('#studioSearch').oninput=()=>{$('#videos').scrollTop=0;renderStudioPlaylist()}
function formFeedback(path,message,failed){
 const form={output:'destination',live:'live',twitch:'twitch',quality:'qualityRules'}[path]
 if(!form)return
 const status=$('#'+form+' .formFeedback')||el('p','')
 status.className='formFeedback'
 status.setAttribute('role','status')
 status.dataset.failed=!!failed
 $('#'+form).append(status)
 status.textContent=message
}
async function action(path,body={},upload=false){
 try{
 const r=await fetch('/api/'+path,{method:'POST',headers:{'X-247':'1',...(upload?{'X-Name':encodeURIComponent(body.name),'X-Prepare':$('#quality').value}:{})},body:upload?body:JSON.stringify(body)})
 const result=await r.json();if(!r.ok)throw Error(result.error||'Action failed')
 $('#info').textContent=''
 if(path==='drop')formFeedback('output','Destination removed.')
 formFeedback(path,({output:'Destination saved. Review before going live.',live:body.url?'Live input saved.':'Playlist only.',twitch:'Import started.'})[path]||'')
 const message={
  start:body.standby?'Preparing standby':body.test?'Starting private test':'Starting outputs',
  stop:'Playback stopped',output:'Destination saved. Review before going live.',drop:'Destination removed',
  live:body.url?'Live input saved':'Using the playlist only',quality:'Quality rules saved for the next start',
  repeat:'Copy added to the end of the playlist',move:'Playlist order updated',transfer:'Paused upload discarded',
  retry:'Retry requested',verify:'Receiver check requested',queue:'Playlist switch scheduled','queue/cancel':'Playlist switch canceled'
 }[path]
 if(message)window.dashboardNotice?.(message,['start','verify','retry'].includes(path)?'info':'success')
 await refresh();schedulePoll();return true
 }catch(e){$('#info').textContent=e.message;formFeedback(path,e.message,true);window.dashboardNotice?.(e.message,'error');return false}
}
const refresh=coalesceRefresh(refreshState)
function expireReview(message){
 const dialog=$('#review')
 if(!dialog.open)return
 dialog.reviewed=null
 $('#confirmStart').disabled=true
 $('#reviewError').textContent=message+' Close and review again.'
}
async function refreshState(){
 const request=++stateRequest
 try{
 const snapshot=await readState(request)
 if(request!==stateRequest)return
 const previous=data
 data=snapshot
 const {videos,outputs,jobs,tools,events}=data,running=jobs.length>0,busy=running||!!data.importing||uploading
 const locks=studioLocks(data,uploading)
 if($('#review').open&&($('#review').reviewed!==data.review||!locks.manual||!outputs.length))expireReview('Channel settings or playback changed.')
 document.body.classList.remove('studioOffline')
 const program=channelProgram(data,true)
 const status=studioStatus(data,program)
 if($('#state').textContent!==status.label)$('#state').textContent=status.label
 $('#studioBar').dataset.tone=status.tone
 $('#studioBar').classList.toggle('active',status.tone==='active')
 $('#test').hidden=running||!videos.length;$('#start').hidden=running||!outputs.length||!videos.length;$('#stop').hidden=!running
 $('#test').disabled=!tools||!videos.length||uploading;$('#start').disabled=$('#test').disabled||!outputs.length
 launchView(data,uploading)
 $('#backupServer').hidden=running||!outputs.length
 $('#standby').disabled=!locks.manual||!outputs.length
 $('#promote').hidden=!data.standby
 $('#promote').disabled=!data.standby?.ready
 $('#promote').textContent=data.standby?.ready?'Take over':'Standby not ready'
 $('#audit').disabled=locks.locked||!videos.length||checkingLibrary
 $('#obsPanel').hidden=!data.localOBS
 $('#discardUpload').hidden=!data.pausedUpload||uploading
 $('#upload').disabled=$('#pickFile').disabled=locks.queueLocked
 $('#destination button').disabled=locks.locked||outputs.length>=5
 $('#outputHint').textContent=locks.reason||(outputs.length>=5?'All five destinations are in use. Remove one to add another.':'')
 $('#quality').disabled=!!locks.locked
 if(running||data.armed)$('#quality').value='original'
 qualityHint()
 const job=data.importing
 $('#twitch button').disabled=!data.twitch||locks.queueLocked||!tools
 $('#transfer').textContent=job?(job.preset==='conform'?'Matching playlist format':job.preset?'Optimizing up to '+job.preset+'p':job.twitchId?job.phase+' VOD '+job.twitchId:job.phase||'Preparing video')+' · '+((job.bytes||0)/1e6).toFixed(1)+' MB':data.twitch?'':'Install yt-dlp and restart 247 to enable Twitch imports.'
 $('#cancel').hidden=!['Downloading','Optimizing'].includes(job?.phase)
 if(job)$('#upload').disabled=$('#start').disabled=$('#test').disabled=true
 const r=data.relay
 renderRules(r?.quality,locks.locked)
 const {seconds}=playlistTotals(videos)
 const healthy=program.sending
 $('#program').textContent=data.standby&&!data.standby.active?(data.standby.ready?'Standby ready':'Standby'):!running?'Offline':data.mode==='test'?'Rehearsal':r?.source==='live'?'Live feed':r?.source==='waiting'?'Waiting':'Playlist'
 $('#sending').textContent=data.mode==='test'?'Local only':!outputs.length?'None':(running?healthy:0)+' / '+outputs.length
 $('#runtime').textContent=studioDuration(seconds)
 $('#protection').textContent=!data.liveConfigured?'Off':r?.backup==='ready'?'Ready':r?.backup||'Configured'
 $('#advice').textContent=!tools?'Install FFmpeg and restart 247ctrl.':job?'Wait for media preparation to finish.':
  !videos.length?'Choose a source to start. Shield can switch to your playlist when a live input drops.':
  jobs.some(j=>j.status==='failed')?'Retries stopped. Check this destination’s key and access permissions before restarting.':
  r?.quality?.status==='unavailable'?'The quality check stopped. Retrying without restarting your broadcast.':
  r?.quality?.issues.length?advice(r.quality.issues):
  jobs.some(j=>j.issues?.length)?'Check the receiver warning below. Confirm the platform preview before changing your source.':
  jobs.some(j=>j.degraded)?'Sending below the expected frame rate. Check CPU and upload speed before changing your encoder.':
  jobs.some(j=>j.delivery==='unconfirmed')?'Open the platform preview and check its playback address. Publishing continues.':
  r?.live==='incompatible'?'Match the live encoder to the playlist. Your playlist stays on air.':
  jobs.some(j=>j.status==='retrying'&&j.failures>15)?'Extended outage. Check the stream key and platform status. Retrying every five minutes.':
  jobs.some(j=>j.status==='retrying')?'Reconnecting the affected output automatically. Other destinations keep running.':
  data.standby?.active?'Only the selected outputs are live here. Take over adds the remaining outputs. Stop their previous publisher first.':
  data.standby?'This server is playing locally. Before taking over, stop the previous publisher and disable its automatic restart. Restart standby after playlist changes.':
  !running?'Open a source to edit it. Moving lines track local playback. Check delivery separately at each destination.':''

 $('#source').textContent=r?'Source · '+r.source+(data.liveConfigured?' · Shield backup '+r.backup+' · Live input '+r.live+' · '+r.switches+' switches':' · Shared reader'):data.liveConfigured?'Live source saved':'Playlist only'
 $('#live button').disabled=$('#clear').disabled=locks.locked
 $('#clear').hidden=!data.liveConfigured
 // Keep controls mounted during polling so keyboard focus and clicks survive.
 const list=$('#jobs')
 while(list.childElementCount>jobs.length)list.lastElementChild.remove()
 jobs.forEach((j,i)=>{
  let row=list.children[i]
  if(!row){row=el('div','');row.append(el('div',''));list.append(row)}
  const age=j.updated>0&&j.updated<=data.serverTime?Math.floor((data.serverTime-j.updated)/1000):null
  const label=j.status==='running'?(age===null?'Waiting for signal':
    (age>=5?'Stalled':j.frame?j.frame+' frames · '+(j.rate??j.fps)+' fps':((j.outputUs||0)/1e6).toFixed(1)+' s output')+' · last update '+age+'s ago'):
    j.status==='retrying'?'Retry in '+Math.max(0,Math.ceil((j.nextRetry-data.serverTime)/1000))+'s':j.status
  const line=row.firstElementChild
  line.textContent=j.name+' · '+label+' · '+j.retries+' retries'+(j.lastError?' · Last error • '+j.lastError:'')
  const id=program.test?null:outputs[i]?.id
  if(id){
    if(j.status==='running'&&j.recoveredAt&&data.serverTime-j.recoveredAt<60000)
     line.append(el('div','Sending again after '+(j.recoveryMs/1000).toFixed(1)+' s. Check the platform preview.'))
    const seconds=Math.max(0,Math.floor((data.serverTime-j.checked)/1000))
    const result=j.status==='running'&&j.awaitingReceiver&&j.delivery!=='checking'?'Sending again. Waiting for receiver confirmation':j.delivery==='confirmed'?'Receiver audio and video sampled':j.delivery==='unconfirmed'?'Receiver unconfirmed':j.delivery==='checking'?'Checking receiver…':'Receiver unchecked'
    line.append(el('div',result+(j.checked&&j.delivery!=='checking'?' · '+seconds+'s ago'+(seconds>60?' · stale':''):'')+(j.nextCheck?' · '+(j.nextCheck<=data.serverTime?'Check queued':'Next check in '+Math.ceil((j.nextCheck-data.serverTime)/1000)+'s'):'')))
    if(j.issues?.length){
     const warning=el('div',j.issues.join(' + ')+' · '+advice(j.issues)+(j.issues.includes('drift')?' Peak '+j.peakDriftMs+' ms.':''))
     warning.className='issue';line.append(warning)
    }
  }
  const command=id&&(j.status==='retrying'?'retry':j.delivery!=='unknown'&&j.status==='running'?'verify':'')
  let button=row.querySelector('button')
  if(!command){button?.remove();return}
  if(button?.dataset.output!==id||button.dataset.command!==command){
   button?.remove()
   button=el('button',command==='retry'?'Retry now':'Check receiver',()=>action(command,{id}))
   button.dataset.output=id
   button.dataset.command=command
   row.append(button)
  }
  button.disabled=command==='verify'&&jobs.some(x=>x.delivery==='checking')
 })
 $('#logWarning').hidden=data.logSaved
 paintCanvas(r,program)
 paintLog(events)
 document.dispatchEvent(new CustomEvent('channelprogress',{detail:data}))
 const controls=JSON.stringify([outputs,busy,!!data.armed,!!data.importing,uploading,locks.queueLocked])
 const signature=JSON.stringify([data.stateRevision||data.libraryRevision||videos,controls])
 if(signature===last)return
 last=signature
 document.dispatchEvent(new CustomEvent('channelstate',{detail:data}))
 // Studio rows show only clip name, size and duration. Ratings, cues and
 // edits to history or air dates leave those controls intact.
 const delta=data.libraryDelta
 if(controls===rowControls&&(videos===previous?.videos||
    delta&&delta.base===previous?.libraryRevision&&!delta.order.length))return
 rowControls=controls
 renderStudioPlaylist()
 $('#outputs').replaceChildren()
 outputs.forEach(({id,name})=>$('#outputs').append(row(el('span',name),...locks.locked?[]:[el('button','Remove',()=>confirm('Remove “'+name+'”? You’ll need its stream key to reconnect.')&&action('drop',{id}))])))
 }catch{
  if(request!==stateRequest)return
  last=rowControls=''
  document.dispatchEvent(new Event('channeloffline'))
  expireReview('Connection lost.')
  document.body.classList.add('studioOffline')
  $('.boardTop').classList.remove('active')
  $('#studioBar').dataset.tone='warn'
  $('#upload').disabled=$('#pickFile').disabled=true
  updateStudioPreview()
  $('#advice').textContent='Connection lost. Check the server before making changes.'
  $('#sending').textContent=$('#program').textContent='Unknown'
  patch.dataset.flow=''
  wires()
  $('#state').textContent='Server unreachable'
  $('#step').textContent='Connection lost'
  $('#why').textContent='Current delivery is unknown. Check the server connection and platform preview.'
  $('#sample').hidden=$('#nextStep').hidden=$('#protect').hidden=true
  $('#drillGo').disabled=true
  $('#drillStatus').textContent='Waiting for the server to reconnect.'
  $('#promote').disabled=$('#confirmStart').disabled=$('#standby').disabled=$('#start').disabled=$('#test').disabled=true
 }
}
$('#discardUpload').onclick=()=>{if(confirm('Delete the incomplete upload?'))action('transfer',{action:'discard'})}
$('#upload').onchange=e=>{
 const f=e.target.files[0]
 e.target.value=''
 if(f)uploadStudioVideo(f)
}
const studioDrop=$('#library .addMedia')
// A file dropped outside an upload target must never replace the dashboard.
for(const event of ['dragover','drop'])document.addEventListener(event,e=>{
 if(e.dataTransfer?.types.includes('Files'))e.preventDefault()
})
studioDrop.ondragover=e=>{
 if(!e.dataTransfer.types.includes('Files'))return
 e.preventDefault()
 studioDrop.classList.add('drag')
}
studioDrop.ondragleave=e=>{
 if(!studioDrop.contains(e.relatedTarget))studioDrop.classList.remove('drag')
}
studioDrop.ondrop=e=>{
 studioDrop.classList.remove('drag')
 if(!e.dataTransfer.types.includes('Files'))return
 e.preventDefault()
 if(uploading)return
 const files=e.dataTransfer.files
 if(files.length!==1||!(/\.mp4$/i.test(files[0].name)||files[0].type==='video/mp4')){
  $('#uploadStatus').textContent='Drop one MP4 at a time. No files were uploaded.'
  return
 }
 uploadStudioVideo(files[0])
}
async function uploadStudioVideo(f){
 if(uploading)return
 if(!data||document.body.classList.contains('studioOffline')){
  $('#uploadStatus').textContent='Reconnect to the server before uploading.'
  return
 }
 if($('#upload').disabled||studioLocks(data,false).queueLocked){
  $('#uploadStatus').textContent='Wait for the transfer or playlist switch to finish before uploading.'
  return
 }
 if(!checkSpace(f,data)) {$('#uploadStatus').textContent=uploadProblem.textContent;return}
 const abort=new AbortController(),progress=msg=>$('#uploadStatus').textContent=$('#info').textContent=msg
 uploading=true
 $('#upload').disabled=$('#pickFile').disabled=true
 progress('Preparing upload…')
 window.uploadMeterState($('#uploadStatus'),0)
 $('#pauseUpload').hidden=false
 $('#pauseUpload').onclick=()=>abort.abort()
 const preset=$('#quality').value
 refresh()
 try{
  await sendVideo(f,preset,msg=>{
   progress(msg)
   const percent=msg.match(/(\d+)%$/)
   window.uploadMeterState($('#uploadStatus'),percent?Number(percent[1]):null)
   if(msg==='Verifying video…')$('#pauseUpload').hidden=true
  },abort.signal)
  progress('')
  $('#uploadStatus').textContent='Upload complete.'
  window.dashboardNotice('Upload complete')
 }catch(err){progress(abort.signal.aborted?'Paused. Select the same file to resume.':err.message+' Select the file again to retry.')}
 finally{window.clearUploadMeter();uploading=false;$('#pauseUpload').hidden=true;await pollState()}
}
$('#obsSetup').onsubmit=async e=>{
 e.preventDefault()
 if(!confirm('Replace the streaming service in your active OBS profile? OBS will remain offline.'))return
 const form=e.target
 const settings=Object.fromEntries(new FormData(form))
 form.reset()
 const ok=await action('obs',settings)
 $('#obsResult').textContent=ok?'OBS configured. Start streaming in OBS when ready.':$('#info').textContent
}

$('#destination').onsubmit=async e=>{
 e.preventDefault()
 const [name,url,monitor]=e.target.querySelectorAll('input')
 if($('#autoCheck').checked&&!monitor.value.trim()){
  $('#destination details').open=true
  formFeedback('output','Enter a playback URL for automatic checks.',true)
  monitor.focus()
  return
 }
 if(await action('output',{name:name.value,url:url.value.trim(),monitor:monitor.value.trim(),autoCheck:$('#autoCheck').checked})){
  $('#destination').reset()
  if(location.hash==='#custom')document.dispatchEvent(new Event('customsaved'))
 }
}
$('#standby').onclick=async()=>{if(await action('start',{test:true,standby:true}))location.hash='canvas'}
$('#promote').onclick=()=>{
 const session=data.standby?.session
 if(session&&confirm('Is the previous publisher stopped? Take over all configured outputs now?'))action('promote',{session,confirm:true})
}
$('#test').onclick=async()=>{
 if(await action('start',{test:true})&&!document.body.classList.contains('channelMode'))location.hash='canvas'
}
$('#start').onclick=()=>reviewStart(data)
$('#stop').onclick=()=>{
 if(data?.armed||data?.mode==='broadcast'){
  if(!confirm(data.armed?'Stop playback and disarm Autopilot?':'Stop sending to all active destinations?'))return
 }
 action('stop')
}
$('#clipPlayer .close').onclick=()=>$('#clipPlayer').close()
$('#clipPlayer').onclose=()=>{
 const video=$('#clipPlayer video')
 video.pause()
 video.removeAttribute('src')
 video.load()
 closeTrim()
}
let poll
async function pollState(){
 clearTimeout(poll)
 if(document.hidden&&!alerting)return
 const start=performance.now()
 await refresh()
 schedulePoll(performance.now()-start)
}
function schedulePoll(elapsed=0){
 clearTimeout(poll)
 if(!document.hidden||alerting)poll=setTimeout(pollState,statePollDelay(data?.jobs.length||data?.importing,elapsed))
}
document.addEventListener('visibilitychange',pollState)
document.addEventListener('workflowchange',pollState)
if(window.EventSource){
 const stream=new EventSource('/api/events')
 let queued
 stream.addEventListener('state',()=>{
  if(!queued)queued=setTimeout(()=>{queued=null;pollState()},350)
 })
}
// Let deferred Channel and Autopilot listeners attach before the first snapshot.
document.addEventListener('DOMContentLoaded',pollState,{once:true})

$('#live').onsubmit=async e=>{e.preventDefault();const url=$('#live input').value.trim();if(!url){formFeedback('live','Enter a live source URL.',true);return}if(await action('live',{url}))$('#live').reset()}
$('#clear').onclick=()=>action('live',{url:''})

$('#twitch').onsubmit=async e=>{
 e.preventDefault()
 if(await action('twitch',{url:$('#twitch input').value,authorized:$('#rights').checked}))$('#twitch').reset()
}
$('#cancel').onclick=()=>action('twitch/cancel')

let lastLog=''
function paintLog(events){
 const rows=$('#problems').checked?events.filter(e=>e.level!=='info'):events
 const key=JSON.stringify(rows)
 if(key===lastLog)return
 lastLog=key
 $('#activity').replaceChildren(...(rows.length?rows.map(e=>el('div',new Date(e.at).toLocaleString()+'  '+e.level+' · '+e.message)):[el('div','No matching events.')]))
}
$('#problems').onchange=()=>paintLog(data?.events||[])

const connect=$('#connect')
const address=location.origin+'/mcp'
$('#mcpUrl').value=address
$('#vscode').href='vscode:mcp/install?'+encodeURIComponent(JSON.stringify({name:'247ctrl',type:'http',url:address}))
$('#cursor').href='cursor://anysphere.cursor-deeplink/mcp/install?name=247ctrl&config='+encodeURIComponent(btoa(JSON.stringify({url:address})))
async function paired(revoke=false){
 try{
  const r=await fetch('/api/assistants',revoke?{method:'POST',headers:{'X-247':'1'}}:{})
  if(!r.ok)throw Error()
  const {count,nativeCodex}=await r.json()
  $('#codexLocal').hidden=!nativeCodex
  $('#paired').textContent=count?count+' active HTTP connection'+(count===1?'':'s'):'No active HTTP connections.'
  $('#revoke').hidden=!count
 }catch{$('#paired').textContent='Could not verify connections. Refresh and try again.'}
}
$('#assistant').onclick=()=>{connect.showModal();paired()}
$('#connect .close').onclick=()=>connect.close()
window.addEventListener('focus',()=>{if(connect.open)paired()})
$('#revoke').onclick=()=>{if(confirm('Disconnect all HTTP assistants? Playout will continue.'))paired(true)}
$('#copyUrl').onclick=async()=>{
 try{await navigator.clipboard.writeText(address);$('#copyUrl').textContent='Copied'}
 catch{$('#mcpUrl').select();$('#copyUrl').textContent='Copy the selected URL'}
}
$('#codexLocal').onclick=async()=>{
 if(!confirm('Add read-only 247ctrl tools to Codex on this computer? This local connection stays active until removed in Codex settings.'))return
 const status=$('#codexStatus')
 status.hidden=false
 status.textContent='Connecting…'
 $('#codexLocal').disabled=true
 try{
  const r=await fetch('/api/connect-codex',{method:'POST',headers:{'X-247':'1'}})
  if(!r.ok)throw Error()
  status.textContent=(await r.json()).existing?'An entry already exists. Check 247ctrl in Codex settings.':'Added. Open a new Codex session to use 247ctrl.'
 }catch{status.textContent='Connection failed. Use the HTTP address below.'}
 finally{$('#codexLocal').disabled=false}
}

// A view of the configured signal path. Animation follows local sender progress only.
const svgNS='http://www.w3.org/2000/svg'
const patch=$('#patch')
function wires(){
 const area=patch.getBoundingClientRect()
 const svg=$('#cables')
 const point=id=>{
  const b=$('#'+id).getBoundingClientRect()
  return [b.left+b.width/2-area.left,b.top+b.height/2-area.top]
 }
 const paths=[]
 const stacked=getComputedStyle(patch).getPropertyValue('--stacked').trim()==='1'
 for(const name of ['media','live','queue','air','mix']){
  const [x,y]=point(name+'Out'),[u,v]=point(name+'In')
  const bend=Math.max(26,Math.abs(u-x)*.52)
  const path=document.createElementNS(svgNS,'path')
  const down=stacked&&name!=='mix'
  const mid=y+Math.max(12,(v-y)*.34)
  path.setAttribute('d',down?'M'+x+' '+y+' C'+x+' '+mid+' '+u+' '+mid+' '+u+' '+v:
   'M'+x+' '+y+' C'+(x+bend)+' '+y+' '+(u-bend)+' '+v+' '+u+' '+v)
  path.setAttribute('stroke',getComputedStyle($('#'+name+'In')).backgroundColor)
  paths.push(path)
  if(patch.dataset.flow?.split(' ').includes(name)){
   const pulse=path.cloneNode()
   pulse.classList.add('flow');paths.push(pulse)
  }
 }
 svg.replaceChildren(...paths)
}
new ResizeObserver(wires).observe(patch)
document.fonts.ready.then(wires)
let zoom=100
function setZoom(n){
 zoom=Math.min(150,Math.max(80,n))
 patch.style.width=zoom+'%'
 $('#fit').textContent=zoom+'%'
 $('#fit').setAttribute('aria-label',zoom+'% · Reset zoom')
 $('#plus').disabled=zoom>=150;$('#minus').disabled=zoom<=80
}
$('#minus').onclick=()=>setZoom(zoom-10)
$('#plus').onclick=()=>setZoom(zoom+10)
$('#fit').onclick=()=>setZoom(100)
if(!document.fullscreenEnabled)$('#expandBoard').hidden=true
$('#expandBoard').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('#canvas').requestFullscreen()
for(const link of $('#canvas').querySelectorAll('a'))link.addEventListener('click',async e=>{
 if(!document.fullscreenElement)return
 e.preventDefault();await document.exitFullscreen();location.hash=link.hash
})
$('#editFlow').onclick=async()=>{
 if(document.fullscreenElement)await document.exitFullscreen()
 if(location.hash==='#pilot')syncStudio(false)
 else location.hash='pilot'
}
$('#help247').onclick=async()=>{
 if(document.fullscreenElement)await document.exitFullscreen()
 $('#assistant').click()
}
$('#cover').onclick=async()=>{
 if(document.fullscreenElement)await document.exitFullscreen()
 if(!data||$('#cover').disabled)return
 const {file}=channelProgram(data,true)
 if(file)previewClip(file)
 else if(!data.jobs.length&&!data.videos.length)chooseStudioVideo()
}
for(let i=0;i<54;i++){
 const line=document.createElementNS(svgNS,'path')
 let d=''
 for(let x=-2;x<284;x+=2){
  const t=x/280
  const y=102+Math.sin(t*6.7+i*.044)*Math.sin(t*3.14)*67+(i-27)*(.38+Math.sin(t*6)**2)
  d+=(x<0?'M':'L')+x+' '+y.toFixed(1)
 }
 line.setAttribute('d',d);line.setAttribute('opacity',.4+.45*Math.sin(i/17))
 $('#wave').append(line)
}
function updateStudioPreview(program){
 const player=$('#studioPreview')
 const visible=!document.body.classList.contains('channelMode')&&document.body.dataset.studio==='canvas'
 const online=!!data&&!document.body.classList.contains('studioOffline')
 const {file,source,running}=online?(program||channelProgram(data,true)):{}
 const available=file&&!file.quarantined
 const label=!online?'Disconnected':source?'Live input':file?.quarantined?'File unavailable':
  available?(running?'Preview current file':'Preview first file'):running?'Waiting for playback':'Add video'
 $('#coverText').textContent=label
 $('#cover').disabled=!online||(!available&&(running||!!file||$('#upload').disabled))
 $('#cover').ariaLabel=available?label+' · '+file.name:label
 const src=visible&&available?'/video/'+encodeURIComponent(file.id)+'#t=0.1':''
 if((player.getAttribute('src')||'')===src)return
 player.hidden=true
 player.onloadeddata=()=>{player.hidden=false}
 player.onerror=()=>{player.hidden=true}
 if(src)player.src=src
 else{player.removeAttribute('src');player.load()}
}
function paintCanvas(r,program){
 const {videos,outputs,jobs,liveConfigured}=data
 updateStudioPreview(program)
 $('#clipCount').textContent=videos.length
 $('#firstClip').textContent=videos[0]?.name||'Add a video ↗'
 $('#feed').textContent=liveConfigured?'Saved':'Off'
 $('#liveMode').textContent=!liveConfigured?'Off':r?.source==='live'?'Selected':'Standby'
 $('#encoder').textContent=r?.live||'Off'
 $('#targetNames').textContent=outputs.map(o=>o.name).join(' · ')||'Add destination ↗'
 const flow=program.progress&&r?.source!=='waiting'?(r?.source==='live'?'live air mix':'media queue mix'):''
 if(patch.dataset.flow!==flow){patch.dataset.flow=flow;requestAnimationFrame(wires)}
 if(!$('#advice').textContent)$('#advice').textContent=data.mode==='test'?'Rehearsing locally. No broadcast is leaving this server.':jobs.some(j=>j.status==='starting')?'Starting publishers…':'Check delivery at each destination. The canvas shows local progress.'
}

async function showReceivers(){
 const list=$('#recentSamples')
 try{
  const {rows,saved}=await (await fetch('/api/receivers')).json()
  const count=rows.filter(r=>r.confirmed).length
  list.replaceChildren(el('p',rows.length?count+' of '+rows.length+' samples confirmed. Showing the latest 10.':'No receiver checks yet. Add a playback address to an output to start.'))
  if(!saved)list.append(el('p','History could not be saved or loaded. Check disk space and permissions.'))
  for(const r of rows.slice(0,10)){
   list.append(el('p',new Date(r.at).toLocaleString()+' · Output '+r.slot+' · '+(r.confirmed?'Received':'Unconfirmed')+(r.issues.length?' · '+r.issues.join(', '):'')))
  }
 }catch{list.textContent='Could not load receiver history. Try refreshing.'}
}
$('#samples').ontoggle=()=>{if($('#samples').open)showReceivers()}
$('#reloadSamples').onclick=showReceivers
$('#audit').onclick=async()=>{
 const message=$('#auditResult')
 checkingLibrary=true
 $('#audit').disabled=true
 message.textContent='Checking saved recordings. This reads each distinct file once…'
 try{
  const r=await fetch('/api/audit',{method:'POST',headers:{'X-247':'1'},body:'{}'})
  const d=await r.json()
  if(!r.ok)throw Error(d.error)
  const storage=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':(n/1e6).toFixed(1)+' MB'
  message.textContent=d.verified+' of '+d.checked+' verified · '+storage(d.uniqueBytes)+' of files · '+storage(d.sharedBytes)+' saved by sharing.'+
   (d.unknown?' No original checksum for '+d.unknown+' clips.':'')+
   (d.failed.length?' Remove or restore clips at positions '+d.failed.join(', ')+' and check again before starting.':'')
 }catch(e){message.textContent=e.message}
 finally{checkingLibrary=false;refresh()}
}
