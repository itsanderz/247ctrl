;(()=>{
 const root=document.querySelector('#pilot')
 root.innerHTML=`<div class="wfBar"><div><strong>Autopilot</strong> <span id="wfBadge">Connecting</span></div><button id="wfPause" hidden>Pause Autopilot</button><button id="wfEdit" aria-expanded="false" aria-controls="wfPanel">Edit workflow</button></div>
 <p id="wfSummary"></p>
 <div id="wfArchive" hidden><p id="wfArchiveStatus"></p><button id="wfReview" hidden>Review VOD</button></div>
 <div id="wfPanel" hidden>
 <div class="wfBar"><strong>Playback workflow</strong><select aria-label="Workflow template" id="wfPreset"><option value="">Load a template…</option><option value="encore">Encore · while I’m offline</option><option value="always">Always on</option><option value="demo">5 min daily from now</option><option value="morning">Morning replays</option><option value="shuffle">All-day shuffle</option></select></div>
 <fieldset id="wfFields"><legend>Follow the path from source to output</legend>
 <div class="wfPath">
 <section><b>01 &nbsp; Source</b><label><span id="wfPrompt">Twitch login · optional</span><input maxlength="25" id="wfChannel" placeholder="Playlist only" autocomplete="off"></label><label class="always"><input id="wfEncore" type="checkbox"> Pause replays when I go live</label><small id="wfDiscovery"></small></section>
 <section><b>02 &nbsp; Queue</b><label>Play order<select id="wfOrder"><option value="playlist">Playlist order</option><option value="recent">Bottom first</option><option value="shuffle">Daily shuffle</option><option value="rotation">Least recently aired</option></select></label><small id="wfRotation" hidden>Unplayed first, then oldest air time. Identical recordings count once. Use a daily schedule to rotate a limited selection.</small><label>Max clips · 0 for all<input type="number" min="0" max="500" id="wfLimit"></label><label class="always"><input type="checkbox" id="wfResume"> Resume interrupted recordings</label></section>
 <section><b>03 &nbsp; Schedule</b><label class="always"><input type="checkbox" id="wfAlways"> Always on</label><small id="wfLoop">Starts now. Loops until stopped.</small><details id="wfDays"><summary>Every day</summary><div class="week"></div></details><label>Start · UTC<input type="time" id="wfStart"></label><label>Duration · minutes<input type="number" min="1" max="1440" id="wfMinutes"></label></section>
 <section><b>04 &nbsp; Output</b><label>Destination<select id="wfTarget"><option value="rehearsal">Local rehearsal</option><option value="broadcast">All destinations</option></select></label><small id="wfOutput"></small></section>
 </div></fieldset>
 <div id="wfDisclosure" hidden><strong>Encore · replay channel</strong>
 <p>Use a separate channel. Twitch status is checked about every 30 seconds. Playback starts after two offline checks. Live or unknown status stops it. No videos are imported.</p>
 <p id="wfCopy"></p><button id="wfCopyButton">Copy replay notice</button> <button id="wfBadgeFile">Download OBS badge</button><p>Add the PNG as an image source in OBS. Direct playlist output has no overlay.</p>
 <p>On Twitch, tick Rerun and prefix both your title and Go Live notification with [Rerun]. Apply these yourself before broadcasting.</p></div>
 <p id="wfTrace"></p><div class="wfBar"><button id="wfPreview">Preview run</button><button id="wfSave">Save draft</button><button id="wfExport">Export JSON</button><button id="wfImport">Import JSON</button><input hidden type="file" accept=".json" id="wfFile"><button class="primary" id="wfArm">Arm Autopilot</button></div>
 <p>Armed workflows resume after restart. Always on starts immediately and loops until stopped. Pause stops scheduled playback. Switch queues during eligible runs or leave changes for the next start. Export includes the Twitch login but no keys or destinations.</p></div><div id="wfNotice" role="status"></div>`
 const $=id=>root.querySelector('#wf'+id)
 let canWatch=false,canDiscover=false
 let loaded=false,armed=false,working=false,generation=0
 const time=t=>new Date(t).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
 const week=['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
 const selectedDays=()=>[...$('Days').querySelectorAll('input:checked')].map(x=>Number(x.value))
 for(const n of [1,2,3,4,5,6,0]){
  const day=document.createElement('label')
  day.innerHTML='<input type="checkbox" value="'+n+'">'+week[n]
  $('Days').querySelector('.week').append(day)
 }
 function fill(w){
  for(const box of $('Days').querySelectorAll('input'))box.checked=!w.days||w.days.includes(Number(box.value))
  for(const key of ['Channel','Order','Limit','Start','Minutes','Target'])$(key).value=w[key.toLowerCase()]
  $('Encore').checked=!!w.creator
  if(w.creator)$('Channel').value=w.creator
  $('Always').checked=!!w.continuous
  $('Resume').checked=!!w.resumePosition
  changed()
 }
 function recipe(){
  const days=selectedDays()
  return {version:1,...($('Resume').checked?{resumePosition:true}:{}),...($('Always').checked?{continuous:true}:days.length===7?{}:{days}),channel:$('Encore').checked?'':$('Channel').value.trim().toLowerCase(),...($('Encore').checked?{creator:$('Channel').value.trim().toLowerCase()}:{}),order:$('Order').value,limit:$('Limit').valueAsNumber,start:$('Start').value,minutes:$('Minutes').valueAsNumber,target:$('Target').value}
 }
 function sourceHint(){
  const encore=$('Encore').checked
  $('Prompt').textContent=encore?'Main Twitch login':'Twitch login · optional'
  $('Disclosure').hidden=!encore
  const login=$('Channel').value.trim().toLowerCase()
  $('Copy').textContent='[Rerun] Recorded earlier · This is a replay.'+(/^[a-z0-9_]{1,25}$/.test(login)?' Live shows at twitch.tv/'+login:'')
  $('Discovery').textContent=encore?(canWatch?'Status only. Uses your playlist.':'Set TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET on the server, then restart.'):(canDiscover?'Optional archive import every 15 minutes.':'Archive import requires yt-dlp and Twitch app credentials.')
 }
 $('BadgeFile').onclick=()=>{
  const canvas=document.createElement('canvas')
  canvas.width=432;canvas.height=112
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#111018';ctx.beginPath();ctx.roundRect(0,0,432,112,24);ctx.fill()
  ctx.fillStyle='#b79aff'
  for(let i=0;i<3;i++)ctx.fillRect(30+i*16,42-i*8,10,28+i*16)
  ctx.font='bold 44px sans-serif';ctx.fillStyle='#fff';ctx.fillText('REPLAY',100,55)
  ctx.font='24px sans-serif';ctx.fillStyle='#d7ccff';ctx.fillText('Recorded earlier',102,86)
  const a=document.createElement('a')
  a.href=canvas.toDataURL('image/png');a.download='247ctrl-replay.png';a.click()
 }
 $('CopyButton').onclick=async()=>{
  try{await navigator.clipboard.writeText($('Copy').textContent);$('Notice').textContent='Copied. Paste into Twitch before you start.'}
  catch{$('Notice').textContent='Select and copy the replay notice above.'}
 }
 function changed(){
  sourceHint()
  const loop=$('Always').checked
  $('Loop').hidden=!loop||$('Encore').checked
  $('Days').hidden=loop
  const days=selectedDays()
  $('Days').querySelector('summary').textContent=days.length===7?'Every day':days.map(i=>week[i]).join(', ')||'Choose days'
  for(const field of ['Start','Minutes']){
   $(field).disabled=loop
   $(field).closest('label').hidden=loop
  }
  $('Output').textContent=$('Target').value==='broadcast'?'Public output. Confirm before arming.':'Stays on this server. No publishing.'
  $('Rotation').hidden=$('Order').value!=='rotation'
  $('Trace').textContent=($('Encore').checked?'Waits for two offline checks. ':loop?'Loops until stopped. ':'')+($('Resume').checked?'An unchanged queue resumes near its last keyframe for up to eight days. Pause or Stop clears the position.':'Each start plays from the beginning.')
  $('Notice').textContent=''
 }
 $('Fields').oninput=changed
 async function api(body){
  const r=await fetch('/api/workflow',body?{method:'POST',headers:{'X-247':'1'},body:JSON.stringify(body)}:{})
  if(!r.ok)throw Error((await r.json()).error||'Workflow unavailable')
  return r.json()
 }
 function show(s){
  if(loaded&&(armed!==s.enabled||$('Badge').textContent!==('Armed · '+s.status)&&s.enabled))document.dispatchEvent(new Event('workflowchange'))
  if(!loaded||s.enabled||armed!==s.enabled)fill(s.recipe)
  loaded=true;armed=s.enabled
  $('Badge').textContent=armed?'Armed · '+s.status:'Paused'
  $('Pause').hidden=!armed
  $('Archive').hidden=!s.archive&&!(armed&&s.recipe.channel)
  $('ArchiveStatus').textContent=s.recipe.channel?[s.archiveLimit/1e9+' GB cap',s.nextCheck?'Next check '+time(s.nextCheck):'',s.archive?'VOD '+s.archive.id+(s.archive.airDate?' · '+s.archive.airDate:'')+' · '+s.archive.reason:''].filter(Boolean).join(' · '):''
  $('Review').hidden=!s.archive
  $('Review').onclick=()=>{
   if(!s.archive)return
   const input=document.querySelector('#twitch input[type=url]')
   input.value='https://www.twitch.tv/videos/'+s.archive.id
   document.querySelector('#rights').checked=false
   input.scrollIntoView({block:'center'});input.focus()
  }
  $('Summary').textContent=armed?(s.recipe.creator?'Encore · @'+s.recipe.creator:s.recipe.continuous?'Always on':s.ownedUntil?'Until '+time(s.ownedUntil):s.slot.active?'Window open':'Next start '+time(s.slot.next))+(s.recipe.channel?' · '+s.poll:''):'Schedule your playlist or automatically import recent Twitch replays.'
  canWatch=s.canWatch;canDiscover=s.canDiscover;sourceHint()
  for(const key of ['Fields','Arm','Save','Import','Preset'])$(key).disabled=armed
 }
 async function sync(){
  if(working)return
  const g=++generation
  try{const s=await api();if(g===generation)show(s)}catch{if(g===generation)$('Badge').textContent='Status unavailable'}
 }
 function bind(name,fn){
  $(name).onclick=async()=>{
   if(working||!loaded)return
   working=true;generation++
   $('Notice').textContent=''
   try{await fn()}catch(e){$('Notice').textContent=e.message}
   finally{working=false}
  }
 }
 $('Edit').onclick=()=>{
  const open=$('Panel').hidden
  $('Panel').hidden=!open;$('Edit').setAttribute('aria-expanded',open);$('Edit').textContent=open?'Close editor':'Edit workflow'
 }
 $('Preset').onchange=e=>{
  const key=e.target.value
  if(!key)return
  fill({continuous:key==='always'||key==='encore',channel:'',target:'rehearsal',order:key==='shuffle'?'shuffle':key==='morning'?'recent':'playlist',start:key==='demo'?new Date().toISOString().slice(11,16):key==='morning'?'09:00':'00:00',minutes:key==='demo'?5:key==='morning'?120:1440,limit:0})
  if(key==='encore'){$('Encore').checked=true;changed();$('Channel').focus()}
  e.target.value=''
 }
 async function preview(w){
  const p=await api({action:'preview',recipe:w})
  $('Trace').textContent=(w.creator?'Encore · while @'+w.creator+' is offline'+(w.continuous?'':' during the scheduled window'):w.continuous?'Continuous loop':p.slot.active?'Window open now':'Starts '+time(p.slot.next))+' · '+p.count+' clips · '+Math.round(p.seconds/60)+' min per loop · '+(p.live?'Live feed takes priority. Backup order':'Play order')+' → '+p.first.join(' → ')+(p.count>5?' …':'')+' · '+(w.target==='broadcast'?p.outputs.length+' outputs':'No publishing')
  return p
 }
 bind('Preview',()=>preview(recipe()))
 bind('Save',async()=>{show(await api({action:'save',recipe:recipe()}));$('Notice').textContent='Draft saved. Playback remains manual.'})
 bind('Pause',async()=>{show(await api({action:'pause'}))})
 bind('Arm',async()=>{
  const w=recipe(),p=await preview(w)
  if(w.channel&&(!p.canDiscover||!confirm('I have permission to import and replay the latest public archive from '+w.channel+'. Each import can use up to 100 GB. Requires 11 GB free to begin and keeps 1 GB in reserve. Check every 15 minutes, even outside scheduled hours?'))){
   if(!p.canDiscover)throw Error('Twitch discovery is not configured.')
   return
  }
  const live=w.target==='broadcast'
  if(w.creator&&!p.canWatch)throw Error('Set Twitch app credentials on the server to enable Encore.')
  if(w.creator&&p.live)throw Error('Choose Use playlist only under Shield before arming Encore.')
  if(w.creator&&live&&!confirm('I am sending only to separate replay destinations. I have labeled reruns on Twitch, including the title and Go Live notification.'))return
  if(!confirm((live?'Send to '+p.names.join(', ')+' using the current queue at each start':'Run a local rehearsal')+(w.creator?' while @'+w.creator+' is offline'+(w.continuous?'':' during the selected UTC schedule')+', including after restart? ':w.continuous?' continuously until stopped, including after restart? ':' '+(w.days?w.days.map(i=>week[i]).join(', '):'every day')+' at '+w.start+' UTC for '+w.minutes+' minutes, including after restart? ')+(p.slot.active?'The window is open now. ':'')+(p.live?'Live input takes priority. ':'')+'Pause or Stop to disarm.'))return
  show(await api({action:'arm',recipe:w,outputs:p.outputs,review:p.review,authorized:!!w.channel,disclosed:!!w.creator&&live,confirm:live}))
 })
 bind('Export',async()=>{
  const w=(await preview(recipe())).recipe
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(w,null,2)],{type:'application/json'}))
  a.download='247-workflow.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
 })
 bind('Import',()=>$('File').click())
 $('File').onchange=async e=>{
  const file=e.target.files[0];e.target.value=''
  if(!file||armed)return
  try{
   if(file.size>4096)throw Error('Choose a recipe smaller than 4 KB.')
   const p=await api({action:'preview',recipe:JSON.parse(await file.text())})
   if(!armed){fill(p.recipe);$('Notice').textContent='Imported as an unsaved draft. Review before arming.'}
  }catch{$('Notice').textContent='Invalid workflow. Choose a version 1 JSON export.'}
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
 document.querySelector('#stop').addEventListener('click',()=>setTimeout(sync,350))
 sync();setInterval(()=>{if(!document.hidden)sync()},5000)
})()
