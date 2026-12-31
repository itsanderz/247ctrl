;(()=>{
 const root=document.querySelector('#pilot')
 root.innerHTML=`<div class="wfBar"><div><strong>Playback schedule</strong> <span id="wfBadge">Connecting</span></div><button id="wfPause" hidden>Pause Autopilot</button><button id="wfEdit" aria-expanded="false" aria-controls="wfPanel">Edit workflow</button></div>
 <p id="wfSummary"></p>
 <div id="wfArchive" hidden><p id="wfArchiveStatus"></p><button id="wfReview" hidden>Review VOD</button></div>
 <div id="wfPanel" hidden>
 <div class="wfBar"><label for="wfPreset">Workflow template</label><select id="wfPreset" disabled><option value="">Load a template…</option><option value="demo">5 min daily from now</option><option value="always">Always on</option><option value="morning">Morning replays</option><option value="shuffle">All-day shuffle</option><option value="encore">Encore · while I’m offline</option></select></div>
 <fieldset id="wfFields" aria-label="Playback workflow" disabled>
 <div class="wfPath">
 <section><b>01 &nbsp; Source</b><label>Play from<select id="wfSource"><option value="playlist">Current playlist</option><option value="archives">Twitch archives</option><option value="encore">Encore</option></select></label><label hidden><span id="wfPrompt">Twitch login</span><input maxlength="25" pattern="[a-zA-Z0-9_]{1,25}" title="Enter a Twitch username without @ or a link." id="wfChannel" autocomplete="off" autocapitalize="none" spellcheck="false"></label><small id="wfDiscovery"></small><a id="wfLibrary" href="#library">View playlist</a></section>
 <section><b>02 &nbsp; Queue</b><label>Play order<select id="wfOrder"><option value="playlist">Playlist order</option><option value="recent">Bottom first</option><option value="shuffle">Daily shuffle</option><option value="rotation">Least recently aired</option><option value="variety">Weekly variety</option></select></label><small id="wfRotation" hidden>Unplayed first, then oldest air time. Identical recordings count once. Use a daily schedule to rotate a limited selection.</small><small id="wfShift" hidden>Use Always on. Shift where each pass starts to reduce repeats for daily viewers. Best for standalone shows. Pause to change the queue.</small><label>Max clips · 0 for all<input type="number" min="0" max="500" required id="wfLimit"></label><label class="always"><input type="checkbox" id="wfResume"> Resume interrupted recordings</label></section>
 <section><b>03 &nbsp; Schedule</b><label class="always"><input type="checkbox" id="wfAlways"> Always on</label><small id="wfLoop">Starts when armed. Loops until stopped.</small><details id="wfDays"><summary>Every day</summary><div class="week"></div></details><label>Start · UTC<input type="time" required id="wfStart"></label><label>Duration · minutes<input type="number" min="1" max="1440" required id="wfMinutes"></label></section>
 <section><b>04 &nbsp; Output</b><label>Destination<select id="wfTarget"><option value="rehearsal">Local rehearsal</option><option value="broadcast">All destinations</option></select></label><small id="wfOutput"></small><a id="wfRoutes" href="#routes" hidden>Review destinations</a></section>
 </div></fieldset>
 <div id="wfDisclosure" hidden><strong>Encore · replay channel</strong>
 <p>Use a separate channel. Twitch status is checked about every 30 seconds. Playback starts after two offline checks. Live or unknown status stops it. No videos are imported.</p>
 <p id="wfCopy"></p><button id="wfCopyButton">Copy replay notice</button> <button id="wfBadgeFile">Download OBS badge</button><p>Add the PNG as an image source in OBS. Direct playlist output has no overlay.</p>
 <p>On Twitch, tick Rerun and prefix both your title and Go Live notification with [Rerun]. Apply these yourself before broadcasting.</p></div>
 <p id="wfTrace" role="status"></p>
 <section id="wfVisits" hidden aria-labelledby="wfVisitHeading">
 <div class="wfBar"><strong id="wfVisitHeading">What a daily viewer sees</strong><button type="button" id="wfCompare"></button></div>
 <p id="wfScore" role="status"></p><ol id="wfLineup" aria-label="Seven daily visits"></ol><small id="wfAssumption"></small>
 </section>
 <div class="wfBar"><button id="wfPreview" disabled>Preview run</button><button id="wfSave" disabled>Save draft</button><button class="primary" id="wfArm" disabled>Arm Autopilot</button></div>
 </div><div id="wfNotice" role="status"></div><details id="wfFiles"><summary>Workflow files</summary><p>Exports include the Twitch login when used. Keys and destinations stay on this server.</p>
 <div class="wfBar"><button id="wfExport" disabled>Export JSON</button><button id="wfImport" disabled>Import JSON</button><input hidden type="file" accept=".json" id="wfFile"></div></details>`
 const $=id=>root.querySelector('#wf'+id)
 let canWatch=false,canDiscover=false
 let loaded=false,armed=false,working=false,generation=0,armedRecipe=''
 const time=t=>new Date(t).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})+' local time'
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
  $('Source').value=w.creator?'encore':w.channel?'archives':'playlist'
  if(w.creator)$('Channel').value=w.creator
  $('Always').checked=!!w.continuous
  $('Resume').checked=!!w.resumePosition
  changed()
 }
 function recipe(){
  for(const input of $('Fields').querySelectorAll('input'))if(!input.reportValidity())throw Error('Check the highlighted field.')
  const days=selectedDays(),source=$('Source').value,login=$('Channel').value.trim().toLowerCase()
  const continuous=$('Always').checked,minutes=$('Minutes').valueAsNumber
  if(!continuous&&!days.length){
   $('Days').open=true;$('Days').querySelector('input').focus()
   throw Error('Select at least one day for playback.')
  }
  return {version:1,...($('Resume').checked?{resumePosition:true}:{}),...(continuous?{continuous:true}:days.length===7?{}:{days}),
   channel:source==='archives'?login:'',...(source==='encore'?{creator:login}:{}),
   order:$('Order').value,limit:$('Limit').valueAsNumber,start:$('Start').value||'00:00',
   minutes:continuous&&(!Number.isInteger(minutes)||minutes<1||minutes>1440)?1440:minutes,target:$('Target').value}
 }
 function sourceHint(){
  const encore=$('Source').value==='encore',local=$('Source').value==='playlist'
  $('Channel').closest('label').hidden=$('Channel').disabled=local
  $('Channel').required=!local
  $('Prompt').textContent=encore?'Main Twitch login':'Twitch login'
  $('Disclosure').hidden=!encore
  const login=$('Channel').value.trim().toLowerCase()
  $('Copy').textContent='[Rerun] Recorded earlier · This is a replay.'+(/^[a-z0-9_]{1,25}$/.test(login)?' Live shows at twitch.tv/'+login:'')
  $('Discovery').textContent=local?'Use videos already in your playlist.':encore?'Pause replays while your main channel is live.'+(canWatch?'':' Requires Twitch app credentials on the server.'):'Check for new public archives every 15 minutes, even outside scheduled hours.'+(canDiscover?'':' Requires yt-dlp and Twitch app credentials.')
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
  $('Visits').hidden=true
  $('Shift').hidden=$('Order').value!=='variety'
  sourceHint()
  const loop=$('Always').checked,encore=$('Source').value==='encore'
  const fixed=$('Source').value!=='archives'&&$('Order').value!=='shuffle'
  const scheduleError=loop&&!fixed?'Turn off Always on to use Twitch archives or daily shuffle.':
   !loop&&$('Order').value==='variety'?'Turn on Always on for Weekly variety, or choose another play order.':''
  const limitError=loop&&$('Order').value==='rotation'&&$('Limit').valueAsNumber>0?'Set Max clips to 0 for continuous rotation, or turn off Always on.':''
  $('Always').setCustomValidity(scheduleError)
  $('Limit').setCustomValidity(limitError)
  $('Loop').textContent=fixed?'Starts when armed. Loops until stopped.':'Turn off Always on to use Twitch archives or daily shuffle.'
  $('Loop').hidden=!loop||encore&&fixed
  $('Days').hidden=loop
  const days=selectedDays()
  $('Days').querySelector('summary').textContent=days.length===7?'Every day':days.map(i=>week[i]).join(', ')||'Choose days'
  for(const field of ['Start','Minutes']){
   $(field).disabled=loop
   $(field).closest('label').hidden=loop
  }
  const live=$('Target').value==='broadcast'
  $('Routes').hidden=!live
  $('Output').textContent=live?'Public output. Review every destination before arming.':'Runs privately on this server. No publishing.'
  $('Rotation').hidden=$('Order').value!=='rotation'
  $('Trace').textContent=(encore?'Waits for two offline checks. ':loop?'Loops until stopped. ':'')+($('Resume').checked?'Resume works for an unchanged queue for up to eight days. Pause or Stop clears the position.':'Preview the schedule and play order without starting playback.')
  if(scheduleError||limitError)$('Trace').textContent=scheduleError||limitError
  $('Notice').textContent=''
 }
 $('Fields').oninput=changed
 function controls(){
  for(const key of ['Fields','Arm','Save','Import','Preset','Compare'])$(key).disabled=armed||working||!loaded
  for(const key of ['Preview','Export','Pause'])$(key).disabled=working||!loaded
 }
 async function api(body){
  if(working)controls()
  const r=await fetch('/api/workflow',body?{method:'POST',headers:{'X-247':'1'},body:JSON.stringify(body)}:{})
  if(!r.ok)throw Error((await r.json()).error||'Workflow unavailable')
  return r.json()
 }
 function show(s){
  if(loaded&&(armed!==s.enabled||$('Badge').textContent!==('Armed · '+s.status)&&s.enabled))document.dispatchEvent(new Event('workflowchange'))
  const next=s.enabled?JSON.stringify(s.recipe):''
  if(!loaded||armedRecipe!==next)fill(s.recipe)
  armedRecipe=next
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
   location.hash='twitch'
  }
  $('Summary').textContent=armed?[(s.recipe.target==='broadcast'?'All destinations':'Private rehearsal'),s.recipe.creator?'Encore · @'+s.recipe.creator:'',s.recipe.continuous?'Always on':s.ownedUntil?'Until '+time(s.ownedUntil):s.slot.active?'Window open':'Next start '+time(s.slot.next),s.recipe.channel?s.poll:'','Pause to edit or stop scheduled playback.'].filter(Boolean).join(' · '):'Start with a private rehearsal. Save a draft to keep your settings or arm the schedule to run it, even after a restart.'
  canWatch=s.canWatch;canDiscover=s.canDiscover;sourceHint()
  controls()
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
   $(name).setAttribute('aria-busy','true')
   $('Notice').textContent=''
   $('Notice').dataset.failed='false'
   try{await fn()}catch(e){$('Notice').dataset.failed='true';$('Notice').textContent=e.message}
   finally{
    $(name).removeAttribute('aria-busy')
    working=false;controls()
    if($('Notice').textContent&&!$('Fields').contains(document.activeElement))$('Notice').scrollIntoView({block:'nearest'})
   }
  }
 }
 function editor(open){
  $('Panel').hidden=$('Files').hidden=!open
  $('Edit').setAttribute('aria-expanded',open);$('Edit').textContent=open?'Close editor':'Edit workflow'
 }
 $('Edit').onclick=()=>editor($('Panel').hidden)
 function route(){
  const channel=location.hash==='#automation'
  $('Library').hash=channel?'playlist':'library'
  $('Routes').hash=channel?'destinations':'routes'
  if(channel||location.hash==='#pilot')editor(true)
 }
 editor(false);route();window.addEventListener('hashchange',route)
 window.addEventListener('workspacechange',route)
 for(const link of document.querySelectorAll('#editFlow, #studioNav a[href="#pilot"], #cmNav a[href="#automation"]')){
  link.addEventListener('click',()=>editor(true))
 }
 $('Preset').onchange=e=>{
  const key=e.target.value
  if(!key)return
  fill({continuous:key==='always'||key==='encore',channel:'',target:'rehearsal',order:key==='shuffle'?'shuffle':key==='morning'?'recent':'playlist',start:key==='demo'?new Date().toISOString().slice(11,16):key==='morning'?'09:00':'00:00',minutes:key==='demo'?5:key==='morning'?120:1440,limit:0})
  if(key==='encore'){$('Source').value='encore';changed();$('Channel').focus()}
  e.target.value=''
 }
 function visits(v,selected){
  if(!v||!selected&&v.passes===1)return
  const row=selected?v.proposed:v.playlist
  const average=r=>Number((r.total/v.samples).toFixed(2))
  $('Score').textContent=v.passes===1?'No improvement found. Keeping one pass in playlist order.':
   'Different recordings per week on average · Playlist order '+average(v.playlist)+' · Weekly variety '+average(v.proposed)
  $('Lineup').replaceChildren(...row.titles.map((title,i)=>{
   const li=document.createElement('li'),day=document.createElement('b')
   day.textContent='Day '+(i+1)
   li.append(day,document.createTextNode(title||'Untitled recording'))
   return li
  }))
  const offset=v.minutes?Math.floor(v.minutes/60)+'h '+v.minutes%60+'m into the loop':'at the first clip'
  $('Assumption').textContent='This example starts '+offset+' and checks every 24 hours. The forecast tests '+v.samples+' arrival times and assumes uninterrupted playback.'
  $('Compare').hidden=armed||v.passes===1
  $('Compare').textContent=selected?'Try playlist order':'Try weekly variety'
  $('Visits').hidden=false
 }
 async function preview(w){
  $('Visits').hidden=true
  const p=await api({action:'preview',recipe:w})
  const seconds=Math.round(p.seconds),duration=[Math.floor(seconds/60)?Math.floor(seconds/60)+' min':'',seconds%60?seconds%60+' sec':''].filter(Boolean).join(' ')||'Under 1 sec'
  const schedule=w.continuous?'Continuous loop':p.slot.active?'Window open until '+time(p.slot.end):'Starts '+time(p.slot.next)
  const shifted=w.order==='variety'&&p.variety?.passes===7
  const count=shifted?p.count/7+' clips × 7 passes':p.count+(p.count===1?' clip':' clips')
  const clips=p.count?[count,duration+' per loop',(p.live?'Live feed takes priority. Backup order':'Play order')+' → '+p.first.join(' → ')+(p.count>5?' …':'')]:[w.channel?'Waiting for a Twitch archive':'Empty playlist']
  $('Trace').textContent=[schedule,w.creator?'Only while @'+w.creator+' is offline':'',...clips,w.target==='broadcast'?p.names.length?'Send to '+p.names.join(', '):'Add a destination before arming.':'No publishing'].filter(Boolean).join(' · ')
  visits(p.variety,w.order==='variety')
  return p
 }
 bind('Compare',async()=>{
  if(armed)return
  $('Order').value=$('Order').value==='variety'?'playlist':'variety'
  changed()
  await preview(recipe())
  if(!$('Compare').hidden){
   $('Compare').disabled=false
   $('Compare').focus({preventScroll:true})
  }
 })
 bind('Preview',async()=>{await preview(recipe());$('Trace').scrollIntoView({block:'nearest'})})
 bind('Save',async()=>{show(await api({action:'save',recipe:recipe()}));$('Notice').textContent='Draft saved. Playback remains manual.';window.dashboardNotice?.('Workflow draft saved')})
 bind('Pause',async()=>{show(await api({action:'pause'}));window.dashboardNotice?.('Autopilot paused');$('Edit').focus({preventScroll:true})})
 bind('Arm',async()=>{
  const w=recipe(),p=await preview(w)
  if(!p.ready)throw Error('Install FFmpeg and ffprobe on this server before arming.')
  if(data?.jobs.length)throw Error('Stop the current playback before arming Autopilot.')
  if(!p.count&&!w.channel)throw Error('Add a video to your playlist before arming.')
  if(w.target==='broadcast'&&!p.outputs.length)throw Error('Connect a destination or choose Local rehearsal to run privately.')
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
  window.dashboardNotice?.(live?'Broadcast schedule armed':'Private rehearsal armed')
  root.scrollIntoView({block:'start'})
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
  if(!file||armed||working)return
  working=true;generation++;controls()
  try{
   if(file.size>4096)throw Error('Choose a recipe smaller than 4 KB.')
   const p=await api({action:'preview',recipe:JSON.parse(await file.text())})
   if(!armed){fill(p.recipe);$('Notice').dataset.failed='false';$('Notice').textContent='Imported as an unsaved draft. Review before arming.'}
  }catch(e){$('Notice').dataset.failed='true';$('Notice').textContent=e instanceof SyntaxError?'Invalid workflow. Choose a version 1 JSON export.':e.message}
  finally{working=false;controls();$('Notice').scrollIntoView({block:'nearest'})}
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
 document.querySelector('#stop').addEventListener('click',()=>setTimeout(sync,350))
 sync();setInterval(()=>{if(!document.hidden)sync()},5000)
})()
