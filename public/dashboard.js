const $=s=>document.querySelector(s)
let data,last='',uploading=false
function el(tag,label,fn){const e=document.createElement(tag);e.textContent=label;if(fn)e.onclick=fn;return e}
function row(parent,...items){let r=el('div','');r.className='row';r.append(...items);$(parent).append(r)}
async function action(path,body={},upload=false){
 try{
 const r=await fetch('/api/'+path,{method:'POST',headers:{'X-247':'1',...(upload?{'X-Name':encodeURIComponent(body.name)}:{})},body:upload?body:JSON.stringify(body)})
 const result=await r.json();if(!r.ok)throw Error(result.error||'Action failed')
 $('#info').textContent='';await refresh();schedulePoll();return true
 }catch(e){$('#info').textContent=e.message;return false}
}
async function refresh(){
 try{
 data=await (await fetch('/api/state')).json()
 const {videos,outputs,jobs,tools,events}=data,running=jobs.length>0,busy=running||!!data.importing||uploading
 $('#state').textContent=!tools?'FFmpeg missing':running&&jobs.every(j=>j.status==='failed')?'Playout failed':running?'Playout running':'Channel offline'
 $('#test').hidden=$('#start').hidden=running;$('#stop').hidden=!running
 $('#test').disabled=!tools||!videos.length||uploading;$('#start').disabled=$('#test').disabled||!outputs.length
 $('#upload').disabled=!!data.importing||uploading;$('#destination button').disabled=busy
 const job=data.importing
 $('#twitch button').disabled=!data.twitch||!!job||uploading||!tools
 $('#transfer').textContent=job?job.phase+' VOD '+job.twitchId+' · '+(job.bytes/1e6).toFixed(1)+' MB':data.twitch?'':'Install yt-dlp and restart 247 to enable Twitch imports.'
 $('#cancel').hidden=job?.phase!=='Downloading'
 if(job)$('#upload').disabled=$('#start').disabled=$('#test').disabled=true
 const r=data.relay
 $('#source').textContent=r?'On air • '+r.source+' · Live input • '+r.live+' · '+r.switches+' switches':data.liveConfigured?'Live source saved':'Playlist only'
 $('#live button').disabled=$('#clear').disabled=busy
 $('#clear').hidden=!data.liveConfigured
 if(jobs.some(j=>j.status!=='running')&&!jobs.every(j=>j.status==='failed'))$('#state').textContent='Check outputs'
 $('#jobs').replaceChildren(...jobs.map(j=>{
  const age=Math.max(0,Math.floor((Date.now()-j.updated)/1000))
  const label=j.status==='running'?(age>5?'Stalled':j.frame?j.frame+' frames · '+j.fps+' fps':(j.outputUs/1e6).toFixed(1)+' s output')+' · last update '+age+'s ago':
    j.status==='retrying'?'Retry in '+Math.max(0,Math.ceil((j.nextRetry-Date.now())/1000))+'s':j.status
  return el('div',j.name+' · '+label+' · '+j.retries+' retries'+(j.lastError?' · Last error • '+j.lastError:''))
 }))
 $('#logWarning').hidden=data.logSaved
 paintLog(events)
 const signature=JSON.stringify([videos,outputs,busy]);if(signature===last)return;last=signature
 $('#videos').replaceChildren();$('#outputs').replaceChildren()
 videos.forEach(({id,name,duration},i)=>{
 const preview=el('button',name+' · '+Math.round(duration)+'s',()=>{$('video').src='/video/'+id;$('dialog').showModal()})
 const up=el('button','↑',()=>action('move',{id})),down=el('button','↓',()=>action('move',{id,down:true}))
 up.disabled=!!data.importing||!i;down.disabled=!!data.importing||i===videos.length-1;up.title='Move up';down.title='Move down'
 row('#videos',preview,up,down,...busy?[]:[el('button','Repeat',()=>action('repeat',{id})),el('button','Delete',()=>confirm('Delete this video?')&&action('remove',{id}))])
 })
 outputs.forEach(({id,name})=>row('#outputs',el('span',name),...busy?[]:[el('button','Remove',()=>action('drop',{id}))]))
 }catch{$('#state').textContent='Server unreachable'}
}
$('#upload').onchange=async e=>{const f=e.target.files[0];if(!f)return;uploading=true;$('#info').textContent='Uploading and checking video…';await action('upload',f,true);uploading=false;e.target.value='';refresh()}
$('#destination').onsubmit=async e=>{e.preventDefault();const [name,url]=e.target.querySelectorAll('input');if(await action('output',{name:name.value,url:url.value}))$('#destination').reset()}
$('#test').onclick=()=>action('start',{test:true})
$('#start').onclick=()=>confirm('Broadcast this playlist to all configured destinations?')&&action('start')
$('#stop').onclick=()=>action('stop')
$('.close').onclick=()=>$('dialog').close()
$('dialog').onclose=()=>$('video').removeAttribute('src')
let poll
async function pollState(){
 clearTimeout(poll)
 if(document.hidden)return
 await refresh()
 schedulePoll()
}
function schedulePoll(){
 clearTimeout(poll)
 if(!document.hidden)poll=setTimeout(pollState,data?.jobs.length||data?.importing?1500:15000)
}
document.addEventListener('visibilitychange',pollState)
document.addEventListener('workflowchange',pollState)
pollState()

$('#live').onsubmit=async e=>{e.preventDefault();if(await action('live',{url:$('#live input').value}))$('#live').reset()}
$('#clear').onclick=()=>action('live',{url:''})

$('#twitch').onsubmit=async e=>{
 e.preventDefault()
 if(await action('twitch',{url:$('#twitch input').value,authorized:$('#rights').checked}))$('#twitch').reset()
}
$('#cancel').onclick=()=>action('twitch/cancel')

function paintLog(events){
 const rows=events.filter(e=>!$('#problems').checked||e.level!=='info')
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
