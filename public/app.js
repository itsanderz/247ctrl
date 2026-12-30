const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)]
const icons={
 code:'M8 6l-6 6 6 6m8-12 6 6-6 6M14 4l-4 16',upRight:'M5 19 19 5M6 5h13v13',arrow:'M4 12h16m-6-6 6 6-6 6',terminal:'M4 5l7 7-7 7m9 0h7',cloud:'M6 19a5 5 0 0 1-1-10 7 7 0 0 1 13.5 1A4.5 4.5 0 1 1 18 19Z',close:'M6 6l12 12M6 18 18 6',workflow:'M3 3h6v6H3zM15 15h6v6h-6ZM6 9v6q0 3 3 3h6',unplug:'M4 20l4-4m8-8 4-4M6 11l7 7-2 2H7l-3-3v-4zM11 6l7 7 2-2V7l-3-3h-4zM4 4l2 2m12 12 2 2',expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',film:'M3 4h18v16H3zM7 4v16m10-16v16M3 9h4m10 0h4M3 15h4m10 0h4M7 12h10',obs:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M11 4a5 5 0 1 0 8 6M20 15a5 5 0 1 0-10 4M6 17a5 5 0 1 0 1-10',monitor:'M2 4h20v13H2zm10 13v3m-4 0h8',signal:'M4 20v-3m5 3v-7m5 7V9m5 11V4',reset:'M3 11a9 9 0 1 1 2 7M3 4v7h7',shield:'M12 2 3 6v6q0 6 9 10 9-4 9-10V6zM8 12l3 3 5-6',bag:'M6 8h12l-1 12H7L6 8zM9 8V6a3 3 0 0 1 6 0v2',phone:'M7 2.5h10a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2zM10.5 18h3'}
const logos={
 twitch:'<path fill="#9146FF" d="M4.2 2L2 5.7v14.1h5.1V23l3.2-3.2h4.1L22 12.2V2H4.2z"/><path fill="#fff" d="M6.4 4.1h13.5v7.1l-3.4 3.4h-4.9l-2.9 2.9v-2.9H6.4V4.1z"/><path fill="#9146FF" d="M11.7 7.2h1.8v4.8h-1.8zm4.5 0H18v4.8h-1.8z"/>',
 youtube:'<rect y="4" width="24" height="16" rx="4.5" fill="#FF0935"/><path fill="#fff" d="M9.8 8.3v7.4l6.5-3.7-6.5-3.7z"/>',
 kick:'<path fill="#53FC18" d="M3 2h6.5v5.2h2.8V4.6H15V2h6v6.5h-2.8v2.7h-2.8v1.6h2.8v2.7H21V22h-6v-2.6h-2.7v-2.6H9.5V22H3V2z"/>'
}
all('[data-icon]').forEach(e=>{
 if(e.querySelector('svg.ico'))return
 const k=e.dataset.icon
 e.insertAdjacentHTML('afterbegin','<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none">'+(logos[k]||'<path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="'+icons[k]+'"/>')+'</svg>')
})

// Hero Live Personalizer + Broadcast Deck
const nameInput=$('#channelNameInput'),stationName=$('#stationName')
if(nameInput&&stationName){
 nameInput.oninput=()=>{stationName.textContent=nameInput.value.trim()||'Your Channel'}
 all('[data-preset]').forEach(b=>b.onclick=()=>{
  const [ch,now,n1,n2]=b.dataset.preset.split('|')
  nameInput.value=ch;stationName.textContent=ch
  if($('#episodeNow'))$('#episodeNow').textContent=now
  if($('#upNext1'))$('#upNext1').textContent=n1
  if($('#upNext2'))$('#upNext2').textContent=n2
 })
}
const gwBtns=all('[data-gw]')
function syncGatewayPills(){
 const tw=$('[data-gw="twitch"]')?.ariaPressed==='true'
 const yt=$('[data-gw="youtube"]')?.ariaPressed==='true'
 if($('#platPillTwitch'))$('#platPillTwitch').className='miniPlat '+(tw?'on':'off')
 if($('#platPillYoutube'))$('#platPillYoutube').className='miniPlat '+(yt?'on':'off')
 const goal=tw&&yt?'both':tw?'twitch':'youtube'
 selectWizardGoal(goal,false)
}
gwBtns.forEach(b=>b.onclick=()=>{
 const next=b.ariaPressed!=='true'
 const other=gwBtns.find(x=>x!==b)
 if(!next&&other?.ariaPressed!=='true')return
 b.ariaPressed=String(next)
 syncGatewayPills()
})

const station=$('#heroStation')
if(station){
 const encoreBtns=all('[data-encore]')
 encoreBtns.forEach(btn=>btn.onclick=()=>{
  const live=btn.dataset.encore==='live'
  encoreBtns.forEach(b=>b.ariaPressed=String(b===btn))
  station.dataset.encore=live?'live':'offline'
  $('#encoreOverlay').hidden=!live
  $('#stationBadge').textContent=live?'ENCORE PAUSED':'REPLAY · [RERUN]'
  $('#episodeStatus').textContent=live?'MAIN CHANNEL LIVE · STANDBY':'NOW PLAYING · STREAM COPY (0% RE-ENCODE)'
 })
}
const zones=all('[data-zone]')
function schedule(zone){
 if(!zone)return
 zones.forEach(b=>b.ariaPressed=String(b===zone))
 const clock=new Intl.DateTimeFormat('en-US',{timeZone:zone.dataset.zone,hour:'numeric',minute:'2-digit'})
 const hour=3600000,next=(Math.floor(Date.now()/hour)+1)*hour
 all('.lineup time').forEach((el,i)=>{
  const starts=new Date(next+i*hour)
  el.dateTime=starts.toISOString()
  el.textContent=clock.format(starts)
 })
}
if(zones.length){
 zones.forEach(b=>b.onclick=()=>schedule(b))
 schedule(zones[0])
 setInterval(()=>schedule(zones.find(b=>b.ariaPressed==='true')),60000)
}

// Interactive Stream Canvas (Animated Optical Signal Wires + 4 Scenarios)
const dest=all('.destination'),sources=all('.sourceNode')
dest.forEach(d=>d.insertAdjacentHTML('beforeend','<i class="port"></i><b></b>'))
function draw(){
 const svg=$('#wires')
 if(!svg)return
 const box=svg.getBoundingClientRect(),vertical=matchMedia('(max-width:760px)').matches
 const pt=e=>{let r=e.getBoundingClientRect();return [r.left+r.width/2-box.left,r.top+r.height/2-box.top]}
 svg.innerHTML=[...sources,...dest].map(e=>{
  const input=sources.includes(e),p=pt(e.querySelector('.port')),q=pt($(input?'.in':'.out'))
  const [[x,y],[u,v]]=input?[p,q]:[q,p],a=(x+u)/2,b=(y+v)/2
  const curve=vertical?[x,b,u,b]:[a,y,a,v],on=e.ariaPressed==='true'
  const d='M'+x+' '+y+' C'+curve.join(' ')+' '+u+' '+v
  return '<path d="'+d+'" stroke="'+(on?'#a586ff':'#46444f')+'" stroke-width="2" fill="none" '+(on?'':'stroke-dasharray="5 5"')+'/>'+(on?'<path class="signalFlow" d="'+d+'" stroke="#e4d6ff" stroke-width="2.2" fill="none" opacity=".75"/>':'')
 }).join('')
}
if($('.board')){
 new ResizeObserver(draw).observe($('.board'))
 document.fonts.ready.then(draw)
}

let mode='live',swapCount=0
const activeDestCount=()=>dest.filter(e=>e.ariaPressed==='true').length
function refreshBadge(){
 const count=activeDestCount()
 if(!count){$('#badge').textContent='PREVIEW';return}
 $('#badge').textContent=mode==='live'?'● LIVE':'↻ REPLAY'
}
function setDemoState(nextMode){
 mode=nextMode
 const onBackup=mode!=='live'
 sources.forEach((e,i)=>e.ariaPressed=String(i===Number(onBackup)))
 $('#obs small').textContent=mode==='outage'?'Disconnected':mode==='freeze'?'Packets OK · Video frozen':mode==='replay'?'Off · 24/7 mode':onBackup?'Standby':'Live input'
 $('#vod small').textContent=mode==='swap'?'Queue #'+swapCount+' · Playing':mode==='replay'?'24/7 Loop · Active':onBackup?'Playing backup':'Standby · Ready'
 const showFallback=mode==='outage'||mode==='freeze'
 $('#fallback').classList.toggle('show',showFallback)
 if(mode==='outage'){
  $('#fallbackTitle').textContent='Be right back'
  $('#fallbackSub').textContent='OBS dropped · Shield switched to backup playlist'
 }else if(mode==='freeze'){
  $('#fallbackTitle').textContent='Frozen picture detected (8s)'
  $('#fallbackSub').textContent='Decoded Shield check cut to backup · Outputs stayed live'
 }
 $('#replay247Btn').ariaPressed=String(mode==='replay')
 $('#outage').ariaPressed=String(mode==='outage')
 $('#outage').lastChild.textContent=mode==='outage'?'Restore OBS':'Simulate outage'
 $('#freezeBtn').ariaPressed=String(mode==='freeze')
 $('#freezeBtn').lastChild.textContent=mode==='freeze'?'Clear freeze':'Frozen frame (8s)'
 $('#swapBtn').ariaPressed=String(mode==='swap')
 const q=$('#demoQuality')
 q.classList.toggle('warn',mode==='outage'||mode==='freeze')
 q.innerHTML=mode==='outage'?'<b></b>Shield backup · 0 drops':mode==='freeze'?'<b></b>Freeze guard · 0 drops':mode==='swap'?'<b></b>Boundary swap · 0 retries':mode==='replay'?'<b></b>Stream copy · 0% re-encode':'<b></b>Healthy · 0 retries'
 $('#message').textContent=
  mode==='outage'?'OBS disconnected. Shield switched to your VOD backup—Twitch & YouTube stayed connected with 0 retries.':
  mode==='freeze'?'OBS kept sending packets with a frozen frame for 8s. Decoded Shield caught it and switched cleanly to backup.':
  mode==='swap'?'Updated playlist order (Revision '+swapCount+') committed at clip boundary—0 dropped connections across active outputs.':
  mode==='replay'?'24/7 VOD playlist looping directly to active outputs with zero re-encoding CPU overhead.':
  'OBS live input on air. Click any scenario above or toggle Twitch, YouTube, and Kick.'
 refreshBadge()
 draw()
}

$('#obs').onclick=()=>setDemoState('live')
$('#vod').onclick=()=>setDemoState('replay')
$('#replay247Btn').onclick=()=>setDemoState(mode==='replay'?'live':'replay')
$('#outage').onclick=()=>setDemoState(mode==='outage'?'live':'outage')
$('#freezeBtn').onclick=()=>setDemoState(mode==='freeze'?'live':'freeze')
$('#swapBtn').onclick=()=>{swapCount++;setDemoState('swap')}
dest.forEach(d=>d.onclick=()=>{
 d.ariaPressed=String(d.ariaPressed!=='true')
 const count=activeDestCount()
 $('#message').textContent=count+' of 3 destinations enabled · Independent publishers'
 refreshBadge()
 draw()
})
$('#reset').onclick=()=>{
 swapCount=0
 dest.forEach(e=>e.ariaPressed=String(e.dataset.icon!=='kick'))
 setDemoState('live')
 $('#message').textContent='Twitch & YouTube live. Click Kick to add a 3rd output, or test a Shield failover or live queue swap above.'
}
if(!document.fullscreenEnabled)$('#expand').hidden=true
$('#expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('.workbench').requestFullscreen()

// 3-Click Personalized Launch Wizard
const goalMeta={
 twitch:{tag:'TWITCH 24/7',title:'Launch a 24/7 Twitch replay channel',guide:'/guides/twitch-vod-playlist',guideLabel:'Open Twitch 24/7 playbook',
  step2:'In Channel mode, add a Twitch replay URL or an MP4. Select Test privately to check playback.',
  step3:'Connect Twitch with your replay channel key. Select Review stream and check the destination.',
  note:'Trust check: Set Twitch’s Rerun checkbox and [Rerun] title prefix before broadcasting. Encore checks your main Twitch every ~30s and pauses replays automatically when you go live.'},
 youtube:{tag:'YOUTUBE 24/7',title:'Launch a 24/7 YouTube Live channel',guide:'/guides/youtube-24-7',guideLabel:'Open YouTube 24/7 playbook',
  step2:'Add your MP4s and select Test privately to check playback.',
  step3:'Paste your YouTube stream key into Connect YouTube. Review the stream before sending, then check YouTube Studio.',
  note:'YouTube tip: Direct YouTube playlist links cannot be imported—upload your own MP4 exports. Keep originals since YouTube may not archive streams longer than 12 hours.'},
 both:{tag:'TWITCH + YOUTUBE 24/7',title:'Multistream 24/7 to Twitch & YouTube',guide:'/guides/multistream-bandwidth',guideLabel:'Plan multistream bandwidth',
  step2:'Build one matching H.264 + AAC MP4 playlist (or public Twitch VODs), preview locally, and add both Twitch and YouTube keys.',
  step3:'Select Review stream and check both destinations. For a schedule, open Studio mode and choose Autopilot.',
  note:'Bandwidth note: Each destination uses its own outbound stream (~3.99 TB/mo for 2 outputs at 6 Mbps). If one platform drops, the other stays live.'},
 shield:{tag:'LIVE / IRL SHIELD',title:'Protect a live broadcast with Shield failover',guide:'/guides/live-stream-backup',guideLabel:'Open Shield failover guide',
  step2:'Upload a branded backup MP4 matching your live H.264/AAC settings and save your OBS or SRT/RTMP ingest read URL under Shield.',
  step3:'Enable optional decoded freeze/silence checks, run Rehearse privately, and unplug your test encoder to verify backup & return.',
  note:'Rehearsal rule: Test a disconnect and recovery against a private rehearsal before showtime so keyframes and audio settings match cleanly.'}
}
const runMeta={
 local:{tag:'LOCAL QUICK START',where:'on your computer',eta:'Free private demo',btn:'Download & run locally →',modal:'install',
  step1:'Choose your operating system and follow the setup steps to open Mission Control.'},
 hetzner:{tag:'SERVER OPTIONS',where:'on a hosted server',eta:'Compare providers',btn:'Compare hosting options ↗',href:'/deploy',
  step1:'Choose a host with enough space for your playlist and enough monthly transfer for each destination. Follow its setup guide.'},
 vps:{tag:'DOCKER + SSH SERVER',where:'on your Linux server',eta:'~3 min · Docker Compose',btn:'Read Docker server setup →',href:'/docs#server-setup',
  step1:'Extract 247ctrl on your Linux VPS, run docker compose up -d --build --wait, and open Mission Control via SSH tunnel on localhost:3247.'},
 ai:{tag:'AI ASSISTANT SETUP',where:'with your AI assistant',eta:'~2 min · copy prompt',btn:'Copy AI setup prompt →',modal:'agents',
  step1:'Copy the verified setup prompt into Claude Code, Codex, Gemini CLI, or Antigravity so your assistant installs and verifies a private dashboard.'}
}
if($('#openWorkspace')){
 runMeta.local={tag:'MISSION CONTROL',where:'on this instance',eta:'Already installed',btn:'Open Mission Control →',href:'/dashboard',
  step1:'Open Mission Control. Try the private demo to check playback without a stream key.'}
}
let wGoal='twitch',wRun='local'
function renderWizard(){
 const g=goalMeta[wGoal],r=runMeta[wRun]
 if(!$('#wizPlanTag'))return
 $('#wizPlanTag').textContent=g.tag+' · '+r.tag
 $('#wizPlanTitle').textContent=g.title+' '+r.where
 $('#wizPlanEta').textContent=r.eta
 $('#wizPlanSteps').innerHTML=[r.step1,g.step2,g.step3].map(s=>'<li>'+s+'</li>').join('')
 $('#wizPlanNote').innerHTML='<strong>Note:</strong> '+g.note
 const btn=$('#wizPrimaryBtn')
 btn.textContent=r.btn
 btn.onclick=()=>{
  if(r.modal){const d=$('#'+r.modal);if(d)d.showModal()}
  else if(r.href){location.href=wGoal==='shield'&&r.href==='/dashboard'?'/dashboard#shield':r.href}
 }
 const guide=$('#wizGuideLink')
 guide.href=g.guide;guide.textContent=g.guideLabel
}
function selectWizardGoal(goal,scroll=false){
 if(!goalMeta[goal])return
 wGoal=goal
 all('[data-wgoal]').forEach(b=>b.ariaPressed=String(b.dataset.wgoal===goal))
 renderWizard()
 if(scroll)$('#launch-wizard')?.scrollIntoView({behavior:'smooth'})
}
all('[data-wgoal]').forEach(b=>b.onclick=()=>selectWizardGoal(b.dataset.wgoal))
all('[data-wrun]').forEach(b=>b.onclick=()=>{
 wRun=b.dataset.wrun
 all('[data-wrun]').forEach(x=>x.ariaPressed=String(x===b))
 renderWizard()
})
all('[data-pick-goal]').forEach(a=>a.onclick=()=>selectWizardGoal(a.dataset.pickGoal,false))
syncGatewayPills()

// Live Clock & Bitrate Telemetry
let elapsed=4926
function tick(){
 const stamp=new Date(elapsed++*1000).toISOString().slice(11,19)
 if($('#clock'))$('#clock').textContent=stamp
 if($('#stationClock'))$('#stationClock').textContent=stamp
 if($('#rate'))$('#rate').lastChild.textContent=(6100+Math.floor(Math.random()*75)).toLocaleString('en-US')+' kbps'
}
tick();setInterval(tick,1000)

// Modals
all('[data-open]').forEach(b=>b.onclick=()=>{
 b.closest('dialog')?.close()
 const target=$('#'+b.dataset.open)
 if(target)target.showModal()
})
all('dialog').forEach(d=>{
 d.querySelector('.close').onclick=()=>d.close()
 d.onclick=e=>{
  if(e.target!==d)return
  const r=d.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()
 }
})

// Site Mode + Waitlist
fetch('/api/site').then(r=>r.json()).then(({hosted,coffee,twitchSupport})=>{
 if(coffee){
  const u=new URL(coffee)
  if(['buymeacoffee.com','www.buymeacoffee.com'].includes(u.hostname)&&u.protocol==='https:'&&!u.username&&!u.password){
   $('#coffee').href=u.href;$('#coffee').hidden=false
  }
 }
 if(twitchSupport&&$('#twitchSupport')){
  const t=new URL(twitchSupport)
  if(['twitch.tv','www.twitch.tv'].includes(t.hostname)&&t.protocol==='https:')$('#twitchSupport').href=t.href
 }
 if(!hosted){$('.local').hidden=false}
}).catch(()=>{})

if($('form'))$('form').onsubmit=async e=>{
 e.preventDefault()
 const submit=$('form button');submit.disabled=true
 try{
  const r=await fetch('/api/join',{method:'POST',headers:{'X-247':'1'},body:JSON.stringify({email:$('form input').value})})
  if(!r.ok)throw Error()
  $('form').hidden=true
  $('.reply').textContent=$('.local').hidden?'You’re on the list. We’ll invite you as soon as 247ctrl Cloud opens.':'Signup saved to the local waitlist.'
 }catch{
  $('.reply').textContent='Could not save your email. Check the address and retry.'
 }finally{submit.disabled=false}
}

// Interactive Economics & Savings Simulator
const hIn=$('#hours'),hRng=$('#hoursRange'),rIn=$('#bitrate'),rRng=$('#rateRange'),dIn=$('#destCount'),dRng=$('#destRange')
function updateEcon(){
 if(!hIn)return
 const hours=Math.max(0,+hIn.value||0)
 const rate=Math.max(0,+rIn.value||0)
 const n=Math.min(5,Math.max(1,Math.round(+dIn.value||1)))
 const gb=hours*(rate+.16)*.45
 const tb=(rate+.16)*.324*n
 if($('#hoursVal'))$('#hoursVal').textContent=Math.round(hours)+' hrs'
 if($('#rateVal'))$('#rateVal').textContent=rate.toFixed(1)+' Mbps'
 if($('#destVal'))$('#destVal').textContent=n+(n===1?' output':' outputs')
 if($('#storageOut'))$('#storageOut').textContent=gb>=1000?(gb/1000).toFixed(2)+' TB':gb.toFixed(1)+' GB'
 if($('#trafficOut'))$('#trafficOut').textContent=tb.toFixed(2)+' TB'
 if($('#estimate'))$('#estimate').textContent='At '+rate.toFixed(1)+' Mbps video + 160 kbps AAC across '+n+(n===1?' destination':' destinations')+', plan for ~'+gb.toFixed(1)+' GB storage and ~'+tb.toFixed(2)+' TB/month outbound traffic (allow ~10% headroom). Check your host’s transfer allowance.'

}
function bindPair(rng,num){
 if(!rng||!num)return
 rng.oninput=()=>{num.value=rng.value;updateEcon()}
 num.oninput=()=>{rng.value=Math.min(+rng.max,Math.max(+rng.min,+num.value||0));updateEcon()}
}
bindPair(hRng,hIn);bindPair(rRng,rIn);bindPair(dRng,dIn)
updateEcon()

// Mission Control Interactive Tour
{
 const tour=document.querySelector('.signalTour')
 tour?.querySelectorAll('[data-focus]').forEach(button=>{
  button.addEventListener('click',()=>{
   tour.querySelector('[aria-pressed="true"]').setAttribute('aria-pressed','false')
   button.setAttribute('aria-pressed','true')
   tour.dataset.view=button.dataset.focus
   tour.querySelector('p').textContent=button.dataset.caption
  })
 })
}

// Keep direct links and repeated clicks useful even after a panel is closed.
function revealPanel(hash){
 if(hash==='#launch-wizard'||hash==='#demo'){
  const panel=document.querySelector(hash)
  panel.open=true
  requestAnimationFrame(()=>panel.scrollIntoView({block:'start'}))
 }
}
const supportMenu=$('.supportMenu')
document.addEventListener('click',event=>{
 const link=event.target.closest('a')
 if(link)revealPanel(link.getAttribute('href'))
 if(!supportMenu.contains(event.target)||link)supportMenu.open=false
})
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&supportMenu.open){
  supportMenu.open=false
  supportMenu.querySelector('summary').focus()
 }
})
window.addEventListener('hashchange',()=>revealPanel(location.hash))
revealPanel(location.hash)


// Suggest a download without preventing users from choosing another computer.
const downloads={
 windows:['Windows ZIP','247-product.zip','Extract the entire ZIP to a folder you’ll keep.','Double-click Start 247.cmd in the extracted folder.','Approve any missing tools. Keep the window open while streaming.','First launch may download about 155 MB. No Docker or administrator account required for native setup.'],
 debian:['Linux package (.deb)','247ctrl-linux.deb','Open the .deb in your software installer and choose Install.','Launch 247ctrl from Applications.','If asked, press Y then Enter to download Node.js. Keep the terminal open.','The package installs FFmpeg through your system. On x64 and ARM64, setup can download Node.js for your user account.'],
 linux:['Linux ZIP','247-product.zip','Install FFmpeg and ffprobe using your software manager.','Extract the ZIP and open a terminal in the 247 folder.','Run sh "./Start 247.sh" and follow the prompts.','Use a recent Linux distribution with curl, xz and tar. Keep the terminal open while streaming.'],
 mac:['Mac ZIP','247-product.zip','Unzip the download and open the 247 folder.','Double-click Start 247.command.','Leave the terminal open for native playback.','Use Node.js 22+ and FFmpeg, Homebrew or running Docker Compose.']
}
const systemPicker=$('#computerOS')
function showDownload(){
 const [label,file,first,second,third,note]=downloads[systemPicker.value]
 $('#osDownload').textContent='Download '+label
 $('#osDownload').href='https://github.com/itsanderz/247ctrl/releases/download/v0.9.5/'+file
 $('#osSteps').replaceChildren(...[first,second,third].map(text=>{
  const li=document.createElement('li')
  li.textContent=text
  return li
 }))
 $('#osNote').textContent=note
}
const platform=navigator.userAgentData?.platform||navigator.platform||''
systemPicker.value=/^Win/i.test(platform)?'windows':/Linux/i.test(platform)?'debian':'mac'
systemPicker.onchange=showDownload
showDownload()
