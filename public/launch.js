// No external assets or platform calls. All user-supplied text goes through textContent.
const launch=document.querySelector('#launch')
launch.innerHTML=`
<section aria-label="Channel readiness">
<div><strong id="step"></strong><p id="why"></p></div>
<div class="launchActions">
<button id="sample" class="primary">Try a private demo</button>
<button id="nextStep"></button>
<a id="protect" href="#live">Protect a live feed ↗</a>
</div>
</section>
<dialog id="demoPlayer" aria-labelledby="demoLabel">
<h2 id="demoLabel">Private rehearsal</h2><p id="demoResult" role="status"></p>
<video controls muted loop playsinline hidden></video>
<form method="dialog"><button>Done</button></form></dialog>
<dialog id="review" aria-labelledby="reviewLabel">
<h2 id="reviewLabel">Review your broadcast</h2>
<p id="reviewProgram"></p><ol id="sendList"></ol><p id="restartRule"></p>
<p id="reviewError" role="alert"></p>
<div class="launchActions"><form method="dialog"><button autofocus>Cancel</button></form>
<button class="primary" id="confirmStart"></button></div></dialog>`
const space=document.createElement('p')
space.id='capacity'
document.querySelector('#videos').before(space)
const uploadProblem=document.createElement('p')
uploadProblem.setAttribute('role','alert')
space.after(uploadProblem)
const swap=document.createElement('button'),notice=document.createElement('p')
swap.className='primary'
swap.hidden=true
swap.textContent='Apply queue now'
notice.setAttribute('role','status')
uploadProblem.after(notice,swap)
swap.onclick=async()=>{
 const {review,videos,mode,relay}=data
 const message=relay?.source==='live'?'Update the backup playlist while the live feed stays on air?':'Start the updated playlist now? This can cut the current clip short.'
 if(!confirm(message+' First clip: '+videos[0].name+'. '+(mode==='test'?'Playback stays private.':'This applies to all active destinations.')))return
 swap.disabled=true
 if(!await action('queue',{review})){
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
function launchView(s,uploading){
 const running=s.jobs.length>0,empty=!s.videos.length,blocked=s.videos.some(v=>v.quarantined)
 const busy=uploading||!!s.importing||trying
 const free=s.freeBytes
 const bytes=s.videos.reduce((n,v)=>n+v.size,0),seconds=s.videos.reduce((n,v)=>n+v.duration,0)
 const rate=seconds&&bytes?bytes/seconds:750000
 space.textContent=free==null?'Storage estimate unavailable.':(free/1e9).toFixed(1)+' GB free · about '+(Math.max(0,free-1e9)/rate/3600).toFixed(1)+' h '+(seconds?'at this playlist’s bitrate':'at 6 Mbps')+' with 1 GB reserved. Conversion needs extra space.'
 const update=s.relay?.update
 swap.hidden=!s.queueChanged
 swap.disabled=busy||blocked||s.relay?.backup!=='ready'
 notice.textContent=update==='checking'?'Checking the new queue while playback continues…':
  s.queueChanged&&update==='rejected'?'Switch cancelled. The previous queue is still selected. Check encoding and try again.':
  s.queueChanged?'Changes saved. Apply now or wait for the next start.':update==='applied'?'Updated queue in use.':''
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
  !out?['Ready for a private test','Choose Local test to check the loop. Add a destination when you’re ready to share.','Add destination','#routes']:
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
 $('#stop').textContent=s.armed?'Stop & disarm':'Stop stream'
}
document.querySelector('#sample').onclick=async()=>{
 const dialog=$('#demoPlayer'),video=dialog.querySelector('video')
 if(trying)return
 trying=true
 $('#sample').disabled=true
 $('#demoResult').textContent='Generating a three-second clip and checking two passes…'
 dialog.showModal()
 try{
  const r=await fetch('/api/rehearse',{method:'POST',headers:{'X-247':'1'},body:'{}'})
  const result=await r.json()
  if(!r.ok)throw Error(result.error)
  if(!dialog.open)return
  video.src=URL.createObjectURL(new Blob([Uint8Array.from(atob(result.clip),c=>c.charCodeAt(0))],{type:'video/mp4'}))
  video.hidden=false
  $('#demoResult').textContent='Two passes decoded with picture and a test tone. Unmute to listen. Nothing was published or added to your library.'
  video.muted=true
  video.play().catch(()=>{})
 }catch(e){$('#demoResult').textContent=e.message}
 finally{trying=false;$('#sample').disabled=false;refresh()}
}
document.querySelector('#demoPlayer').onclose=()=>{
 const video=$('#demoPlayer video')
 video.pause()
 if(video.src)URL.revokeObjectURL(video.src)
 video.removeAttribute('src');video.load();video.hidden=true
}
function reviewStart(s){
 const dialog=$('#review'),btn=$('#confirmStart')
 $('#reviewProgram').textContent=(s.liveConfigured?'A compatible live feed takes priority. Backup starts with ':'Loop starts with ')+s.videos[0].name+' · '+s.videos.length+' queued.'
 $('#sendList').replaceChildren(...s.outputs.map(o=>{const item=document.createElement('li');item.textContent=o.name;return item}))
 $('#restartRule').textContent=(s.resume?'Resumes after a server restart until you stop it.':'Stays offline after a server restart.')+' Sending may put you on air immediately.'
 $('#reviewError').textContent=''
 btn.textContent='Start sending to '+s.outputs.length+(s.outputs.length===1?' destination':' destinations')
 btn.disabled=false
 btn.onclick=async()=>{
  btn.disabled=true
  if(await action('start',{review:s.review}))dialog.close()
  else $('#reviewError').textContent=$('#info').textContent+' Close and review again.'
 }
 dialog.showModal()
}
