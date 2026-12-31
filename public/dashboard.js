let checkingLibrary=false
const $=s=>document.querySelector(s)
let data,last='',rowControls='',uploading=false,policyKey
const rules=$('#qualityRules')
const boxes=[...rules.querySelectorAll('input')]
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
function previewClip({id,duration}){
 $('#clipPlayer video').src='/video/'+id
 setupTrim(id,duration,data.jobs.length||data.importing||uploading||data.armed)
 $('#clipPlayer').showModal()
}
function videoRow({id,name,duration,size},i){
 const preview=el('button',name+' · '+Math.round(duration)+'s · '+(size/1e6).toFixed(1)+' MB',()=>previewClip({id,duration}))
 const up=el('button','↑',()=>action('move',{id})),down=el('button','↓',()=>action('move',{id,down:true}))
 up.disabled=!!data.importing||!i;down.disabled=!!data.importing||i===data.videos.length-1;up.title='Move up';down.title='Move down'
 const busy=data.jobs.length||data.importing||uploading
 return row(preview,up,down,...data.importing||uploading?[]:[el('button','Repeat',()=>action('repeat',{id}))],...busy?[]:[el('button','Delete',()=>confirm('Delete this video?')&&action('remove',{id}))])
}
async function action(path,body={},upload=false){
 try{
 const r=await fetch('/api/'+path,{method:'POST',headers:{'X-247':'1',...(upload?{'X-Name':encodeURIComponent(body.name),'X-Prepare':$('#quality').value}:{})},body:upload?body:JSON.stringify(body)})
 const result=await r.json();if(!r.ok)throw Error(result.error||'Action failed')
 $('#info').textContent='';await refresh();schedulePoll();return true
 }catch(e){$('#info').textContent=e.message;return false}
}
const refresh=coalesceRefresh(refreshState)
async function refreshState(){
 const request=++stateRequest
 try{
 const snapshot=await readState(request)
 if(request!==stateRequest)return
 const previous=data
 data=snapshot
 const {videos,outputs,jobs,tools,events}=data,running=jobs.length>0,busy=running||!!data.importing||uploading
 $('#state').textContent=!tools?'FFmpeg missing':running&&jobs.every(j=>j.status==='failed')?'Playout failed':running?'Playout running':'Channel offline'
 $('#test').hidden=$('#start').hidden=running;$('#stop').hidden=!running
 $('#test').disabled=!tools||!videos.length||uploading;$('#start').disabled=$('#test').disabled||!outputs.length
 launchView(data,uploading)
 $('#standby').hidden=running||!outputs.length
 $('#standby').disabled=busy||!tools||!videos.length||!outputs.length
 $('#promote').hidden=!data.standby
 $('#promote').disabled=!data.standby?.ready
 $('#promote').textContent=data.standby?.ready?'Take over':'Standby not ready'
 $('#audit').disabled=busy||!videos.length||checkingLibrary
 $('#obsPanel').hidden=!data.localOBS
 $('#discardUpload').hidden=!data.pausedUpload||uploading
 $('#upload').disabled=!!data.importing||uploading;$('#destination button').disabled=busy
 $('#quality').disabled=!!data.importing||uploading||running
 if(running)$('#quality').value='original'
 const job=data.importing
 $('#twitch button').disabled=!data.twitch||!!job||uploading||!tools
 $('#transfer').textContent=job?(job.preset?'Optimizing up to '+job.preset+'p':job.phase+' VOD '+job.twitchId)+' · '+(job.bytes/1e6).toFixed(1)+' MB':data.twitch?'':'Install yt-dlp and restart 247 to enable Twitch imports.'
 $('#cancel').hidden=!['Downloading','Optimizing'].includes(job?.phase)
 if(job)$('#upload').disabled=$('#start').disabled=$('#test').disabled=true
 const r=data.relay
 renderRules(r?.quality,busy)
 const {seconds}=playlistTotals(videos)
 const healthy=jobs.filter(j=>j.status==='running'&&j.updated>0&&data.serverTime>=j.updated&&data.serverTime-j.updated<5000).length
 $('#program').textContent=data.standby&&!data.standby.active?(data.standby.ready?'Standby ready':'Standby'):!running?'Offline':data.mode==='test'?'Rehearsal':r?.source==='live'?'Live feed':r?.source==='waiting'?'Waiting':'Playlist'
 $('#sending').textContent=data.mode==='test'?'Local only':(running?healthy:0)+' / '+outputs.length
 $('#runtime').textContent=Math.floor(seconds/3600)+'h '+Math.floor(seconds/60)%60+'m'
 $('#protection').textContent=!data.liveConfigured?'Off':r?.backup==='ready'?'Ready':r?.backup||'Configured'
 $('#advice').textContent=!tools?'Install FFmpeg and restart 247ctrl.':job?'Wait for media preparation to finish.':
  !videos.length?'Add a video and select Local test to preview it privately. Add a stream key before publishing to Twitch or YouTube.':
  jobs.some(j=>j.status==='failed')?'Retries stopped. Check this destination’s key and access permissions before restarting.':
  r?.quality?.status==='unavailable'?'The quality check stopped. Retrying without restarting your broadcast.':
  r?.quality?.issues.length?advice(r.quality.issues):
  jobs.some(j=>j.issues?.length)?'Check the receiver warning below. Confirm the platform preview before changing your source.':
  jobs.some(j=>j.degraded)?'Sending below the expected frame rate. Check CPU and upload speed before changing your encoder.':
  jobs.some(j=>j.delivery==='unconfirmed')?'Open the platform preview and check its playback address. Publishing continues.':
  r?.live==='incompatible'?'Match the live encoder to the playlist. Your playlist stays on air.':
  jobs.some(j=>j.status==='retrying'&&j.failures>15)?'Extended outage. Check the stream key and platform status. Retrying every five minutes.':
  jobs.some(j=>j.status==='retrying')?'Reconnecting the affected output automatically. Other destinations keep running.':
  !outputs.length?'Add a destination when you’re ready to broadcast.':
  data.standby?.active?'Only the selected outputs are live here. Take over adds the remaining outputs. Stop their previous publisher first.':
  data.standby?'This server is playing locally. Before taking over, stop the previous publisher and disable its automatic restart. Restart standby after playlist changes.':
  !running?'Choose Local test to rehearse, or review destinations to go live.':''

 $('#source').textContent=r?'Source · '+r.source+(data.liveConfigured?' · Shield backup '+r.backup+' · Live input '+r.live+' · '+r.switches+' switches':' · Shared reader'):data.liveConfigured?'Live source saved':'Playlist only'
 $('#live button').disabled=$('#clear').disabled=busy
 $('#clear').hidden=!data.liveConfigured
 if(data.mode==='test'&&healthy===1)$('#state').textContent=data.standby?(data.standby.ready?'Standby ready':'Checking standby'):'Local rehearsal'
 if(data.mode==='broadcast'&&jobs.length&&healthy===jobs.length)$('#state').textContent='Sending · '+healthy+' of '+outputs.length
 if(jobs.some(j=>j.status!=='running')&&!jobs.every(j=>j.status==='failed'))$('#state').textContent='Check outputs'
 $('#jobs').replaceChildren(...jobs.map((j,i)=>{
  const age=Math.max(0,Math.floor((data.serverTime-j.updated)/1000))
  const label=j.status==='running'?(age>5?'Stalled':j.frame?j.frame+' frames · '+(j.rate??j.fps)+' fps':(j.outputUs/1e6).toFixed(1)+' s output')+' · last update '+age+'s ago':
    j.status==='retrying'?'Retry in '+Math.max(0,Math.ceil((j.nextRetry-data.serverTime)/1000))+'s':j.status
  const line=el('div',j.name+' · '+label+' · '+j.retries+' retries'+(j.lastError?' · Last error • '+j.lastError:''))
  if(data.mode!=='test'&&outputs[i]){
    if(j.status==='running'&&j.recoveredAt&&data.serverTime-j.recoveredAt<60000)
     line.append(el('div','Sending again after '+(j.recoveryMs/1000).toFixed(1)+' s. Check the platform preview.'))
    if(j.status==='retrying')line.append(el('button','Retry now',()=>action('retry',{id:outputs[i].id})))
    const seconds=Math.max(0,Math.floor((data.serverTime-j.checked)/1000))
    const result=j.status==='running'&&j.awaitingReceiver&&j.delivery!=='checking'?'Sending again. Waiting for receiver confirmation':j.delivery==='confirmed'?'Receiver audio and video sampled':j.delivery==='unconfirmed'?'Receiver unconfirmed':j.delivery==='checking'?'Checking receiver…':'Receiver unchecked'
    line.append(el('div',result+(j.checked&&j.delivery!=='checking'?' · '+seconds+'s ago'+(seconds>60?' · stale':''):'')+(j.nextCheck?' · '+(j.nextCheck<=data.serverTime?'Check queued':'Next check in '+Math.ceil((j.nextCheck-data.serverTime)/1000)+'s'):'')))
    if(j.issues?.length){
     const warning=el('div',j.issues.join(' + ')+' · '+advice(j.issues)+(j.issues.includes('drift')?' Peak '+j.peakDriftMs+' ms.':''))
     warning.className='issue';line.append(warning)
    }
    if(j.delivery!=='unknown'&&j.status==='running'){
     const button=el('button','Check receiver',()=>action('verify',{id:outputs[i].id}))
     button.disabled=jobs.some(x=>x.delivery==='checking')
     line.append(button)
    }
   }
   return line
 }))
 $('#logWarning').hidden=data.logSaved
 paintCanvas(r,healthy)
 paintLog(events)
 document.dispatchEvent(new CustomEvent('channelprogress',{detail:data}))
 const controls=JSON.stringify([outputs,busy,!!data.armed,!!data.importing,uploading])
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
 showVideos(videos,videoRow)
 $('#outputs').replaceChildren()
 outputs.forEach(({id,name})=>$('#outputs').append(row(el('span',name),...busy?[]:[el('button','Remove',()=>action('drop',{id}))])))
 }catch{
  if(request!==stateRequest)return
  last=rowControls=''
  document.dispatchEvent(new Event('channeloffline'))
  $('#state').textContent='Server unreachable'
  $('#step').textContent='Connection lost'
  $('#why').textContent='Current delivery is unknown. Check the server connection and platform preview.'
  $('#start').disabled=$('#test').disabled=true
 }
}
$('#discardUpload').onclick=()=>{if(confirm('Delete the incomplete upload?'))action('transfer',{action:'discard'})}
$('#upload').onchange=async e=>{
 const f=e.target.files[0]
 if(!f)return
 if(!checkSpace(f,data)) {e.target.value='';return}
 const abort=new AbortController(),progress=msg=>$('#info').textContent=msg
 uploading=true
 $('#pauseUpload').hidden=false
 $('#pauseUpload').onclick=()=>abort.abort()
 const preset=$('#quality').value
 refresh()
 try{
  await sendVideo(f,preset,msg=>{
   progress(msg)
   if(msg==='Verifying video…')$('#pauseUpload').hidden=true
  },abort.signal)
  progress('')
 }catch(err){progress(abort.signal.aborted?'Paused. Select the same file to resume.':err.message+' Select the file again to retry.')}
 finally{uploading=false;$('#pauseUpload').hidden=true;e.target.value='';await pollState()}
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

$('#destination').onsubmit=async e=>{e.preventDefault();const [name,url,monitor]=e.target.querySelectorAll('input');if(await action('output',{name:name.value,url:url.value,monitor:monitor.value,autoCheck:$('#autoCheck').checked}))$('#destination').reset()}
$('#standby').onclick=()=>action('start',{test:true,standby:true})
$('#promote').onclick=()=>{
 const session=data.standby?.session
 if(session&&confirm('Is the previous publisher stopped? Take over all configured outputs now?'))action('promote',{session,confirm:true})
}
$('#test').onclick=()=>action('start',{test:true})
$('#start').onclick=()=>reviewStart(data)
$('#stop').onclick=()=>action('stop')
$('#clipPlayer .close').onclick=()=>$('#clipPlayer').close()
$('#clipPlayer').onclose=()=>{$('#clipPlayer video').removeAttribute('src');closeTrim()}
let poll
async function pollState(){
 clearTimeout(poll)
 if(document.hidden&&!alerting)return
 await refresh()
 schedulePoll()
}
function schedulePoll(){
 clearTimeout(poll)
 if(!document.hidden||alerting)poll=setTimeout(pollState,data?.jobs.length||data?.importing?1500:15000)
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

$('#live').onsubmit=async e=>{e.preventDefault();if(await action('live',{url:$('#live input').value}))$('#live').reset()}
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
 for(const name of ['media','live','queue','air','mix']){
  const [x,y]=point(name+'Out'),[u,v]=point(name+'In')
  const bend=Math.max(26,Math.abs(u-x)*.52)
  const path=document.createElementNS(svgNS,'path')
  const down=matchMedia('(max-width:680px)').matches&&name!=='mix'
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
 if($('#wfEdit')?.ariaExpanded!=='true')$('#wfEdit')?.click()
 $('#pilot').scrollIntoView()
}
$('#help247').onclick=async()=>{
 if(document.fullscreenElement)await document.exitFullscreen()
 $('#assistant').click()
}
$('#cover').onclick=async()=>{
 if(document.fullscreenElement)await document.exitFullscreen()
 if(data?.videos.length)previewClip(data.videos[0])
 else $('#upload').click()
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
function paintCanvas(r,healthy){
 const {videos,outputs,jobs,liveConfigured}=data
 $('#clipCount').textContent=videos.length
 $('#firstClip').textContent=videos[0]?.name||'Add a video ↗'
 $('#coverText').textContent=videos.length?'▷ Preview first clip':'＋ Add video'
 $('#cover').ariaLabel=$('#coverText').textContent
 $('#feed').textContent=liveConfigured?'Saved':'Off'
 $('#liveMode').textContent=!liveConfigured?'Off':r?.source==='live'?'Selected':'Standby'
 $('#encoder').textContent=r?.live||'Off'
 $('#targetNames').textContent=outputs.map(o=>o.name).join(' · ')||'Add destination ↗'
 $('.boardTop').classList.toggle('active',healthy>0)
 const flow=healthy&&r?.source!=='waiting'?(r?.source==='live'?'live air mix':'media queue mix'):''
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
  message.textContent=d.verified+' of '+d.checked+' verified · '+(d.uniqueBytes/1e9).toFixed(2)+' GB of files · '+(d.sharedBytes/1e9).toFixed(2)+' GB saved by sharing.'+
   (d.unknown?' No original checksum for '+d.unknown+' clips.':'')+
   (d.failed.length?' Remove or restore clips at positions '+d.failed.join(', ')+' and check again before starting.':'')
 }catch(e){message.textContent=e.message}
 finally{checkingLibrary=false;refresh()}
}
