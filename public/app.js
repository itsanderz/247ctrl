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

const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
function highlightChange(element){
 if(!reducedMotion.matches)element.animate(
  [{opacity:.55,transform:'translateY(4px)'},{opacity:1,transform:'none'}],
  {duration:220,easing:'ease-out'})
}
const encoreBtns=all('[data-encore]')
encoreBtns.forEach(btn=>btn.onclick=()=>{
 if(btn.ariaPressed==='true')return
 const live=btn.dataset.encore==='live'
 encoreBtns.forEach(b=>b.ariaPressed=String(b===btn))
 $('.replayDemo').classList.toggle('onAir',live)
 $('#episodeStatus').textContent=live?'Replays paused':'Replays are on'
 highlightChange($('.replayState'))
})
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
 zones.forEach(b=>b.onclick=()=>{
  if(b.ariaPressed==='true')return
  schedule(b)
  highlightChange($('.lineup'))
 })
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
function simulatorMessage(text){
 const active=dest.some(e=>e.ariaPressed==='true')
 $('#badge').textContent=mode==='live'?'CAMERA':mode==='replay'||mode==='swap'?'PLAYLIST':'BACKUP'
 $('#message').textContent=active?text:'No channels selected. Choose a channel to include it in this simulation.'
 highlightChange($('#message'))
 draw()
}
function setDemoState(nextMode){
 mode=nextMode
 const camera=mode==='live',outage=mode==='outage',frozen=mode==='freeze'
 const backup=outage||frozen
 sources.forEach((e,i)=>e.ariaPressed=String(i===Number(!camera)))
 $('#obs small').textContent=outage?'Disconnected':frozen?'Frozen':camera?'Playing':'Paused'
 $('#vod small').textContent=camera?'Ready as backup':backup?'Playing backup':mode==='swap'?'Playing list '+swapCount:'Repeating'
 $('#fallback').classList.toggle('show',backup)
 $('#fallbackTitle').textContent='Be right back'
 $('#fallbackSub').textContent=outage?'Camera disconnected · Backup playing':'Picture frozen for 8 seconds · Backup playing'
 $('#replay247Btn').ariaPressed=String(mode==='replay')
 $('#outage').ariaPressed=String(outage)
 $('#outage').lastChild.textContent=outage?'Reconnect camera':'Disconnect camera'
 $('#freezeBtn').ariaPressed=String(frozen)
 $('#freezeBtn').lastChild.textContent=frozen?'Resume video':'Freeze video'
 $('#swapBtn').ariaPressed=String(mode==='swap')
 const quality=$('#demoQuality')
 quality.classList.toggle('warn',backup)
 quality.lastChild.textContent=backup?'Backup playing':camera?'Camera ready':'Playlist playing'
 simulatorMessage(
  outage?'Shield switched to your backup video. Select Reconnect camera to return to the show.':
  frozen?'Shield detected a frozen picture and started your backup. Select Resume video to switch back.':
  mode==='swap'?'Playlist '+swapCount+' started when the previous video ended. Viewers can keep watching.':
  mode==='replay'?'The playlist repeats after the last video. Select Camera to return to the show.':
  'The camera is back in the preview. Your backup is ready.')
}
$('#obs').onclick=()=>setDemoState('live')
$('#vod').onclick=()=>setDemoState('replay')
$('#replay247Btn').onclick=()=>setDemoState(mode==='replay'?'live':'replay')
$('#outage').onclick=()=>setDemoState(mode==='outage'?'live':'outage')
$('#freezeBtn').onclick=()=>setDemoState(mode==='freeze'?'live':'freeze')
$('#swapBtn').onclick=()=>{swapCount++;setDemoState('swap')}
dest.forEach(d=>d.onclick=()=>{
 d.ariaPressed=String(d.ariaPressed!=='true')
 const names=dest.filter(e=>e.ariaPressed==='true').map(e=>e.textContent)
 simulatorMessage('Simulating a stream to '+new Intl.ListFormat('en').format(names)+'. Nothing goes live.')
})
$('#reset').onclick=()=>{
 swapCount=0
 dest.forEach(e=>e.ariaPressed=String(e.dataset.icon!=='kick'))
 setDemoState('live')
 $('#message').textContent='Simulation reset. Twitch and YouTube are selected for practice.'
}
if(!document.fullscreenEnabled)$('#expand').hidden=true
$('#expand').onclick=async()=>{
 try{
  if(document.fullscreenElement)await document.exitFullscreen()
  else await $('.workbench').requestFullscreen()
 }catch{$('#message').textContent='Full screen is unavailable in this browser.'}
}
document.addEventListener('fullscreenchange',()=>{
 $('#expand').ariaLabel=document.fullscreenElement?'Exit full screen':'Expand preview'
})

// 3-Click Personalized Launch Wizard
const goalMeta={
 twitch:{title:'Stream Twitch replays',guide:'/guides/twitch-vod-playlist',guideLabel:'Read the Twitch guide',
  step2:'Add a video from your computer or a past Twitch broadcast. Select Test privately to preview it.',
  step3:'Select Stop test. Connect Twitch under Destinations, then select Review stream and check the channel name.',
  note:'On Twitch, mark the stream as a rerun and add [Rerun] to the title and notification. Turn on Encore to pause replays during your live show.'},
 youtube:{title:'Stream on YouTube Live',guide:'/guides/youtube-24-7',guideLabel:'Read the YouTube guide',
  step2:'Select Choose & play privately to preview a video from your computer.',
  step3:'Select Stop test. Connect YouTube under Destinations, then select Review stream.',
  note:'Use your original video files. YouTube playlist links can’t be imported.'},
 both:{title:'Stream to Twitch and YouTube',guide:'/guides/multistream-bandwidth',guideLabel:'Check your upload speed',
  step2:'Select Choose & play privately to preview a recording. Select Stop test, then connect both platforms under Destinations.',
  step3:'Select Review stream and check that both channels are listed.',
  note:'Streaming to two channels at once uses about twice as much upload speed as streaming to one.'},
 shield:{title:'Set up a backup video',guide:'/guides/live-stream-backup',guideLabel:'Read the backup guide',
  step2:'Open Shield in Studio mode. Add your live feed and a backup video that matches its picture and sound settings.',
  step3:'Select Rehearse privately. Disconnect the test feed, then reconnect it to watch the switch in both directions.',
  note:'A backup works while 247ctrl is still connected. Run it on a separate server to cover an internet outage at home.'}
}
const runMeta={
 local:{tag:'On your computer',eta:'Free and open source',btn:'Choose a download →',modal:'install',
  step1:'In Mission Control, select Play sample video. Unmute to check sound, then select Done.'},
 hetzner:{tag:'Rent a server',eta:'Paid hosting',btn:'Set up with Hetzner →',href:'/deploy#hetzner-installer',
  step1:'Check the rental price and storage first. After setup, follow the guide to open Mission Control.'},
 vps:{tag:'Your Linux server',eta:'Free and open source',btn:'Open server guide →',href:'/docs#server-setup',
  step1:'Install 247ctrl on your Linux server with Docker Compose. Follow the guide to connect privately over SSH.'},
 ai:{tag:'With an AI assistant',eta:'Setup instructions',btn:'Choose an assistant →',modal:'agents',
  step1:'Choose an assistant and copy the setup instructions into it. Review the steps before approving the installation.'}
}
if($('#openWorkspace')){
 const launch=$('#heroLaunchBtn')
 launch.querySelector('span').textContent='Open Mission Control'
 launch.querySelector('i').dataset.sico='monitor'
 launch.href='/dashboard'
 $('.reassure').textContent='247ctrl is running · All features are free and open source'
 $('#setupMethod option[value="local"]').textContent='This installation'
 runMeta.local={tag:'Mission Control',eta:'Already installed',btn:'Open Mission Control →',href:'/dashboard',
  step1:runMeta.local.step1}
}else{
 const download=$('#heroLaunchBtn')
 download.setAttribute('aria-haspopup','dialog')
 download.onclick=e=>{
  e.preventDefault()
  $('#install').showModal()
 }
}
const copySteps=$('#copySteps')
let wGoal='twitch',copyTimer
function resetCopy(){
 clearTimeout(copyTimer)
 $('#copyHelp').hidden=true
 copySteps.classList.remove('copied')
 copySteps.replaceChildren(Ico.el('copy',16),'Copy steps')
}
copySteps.hidden=!navigator.clipboard?.writeText
copySteps.onclick=async()=>{
 const steps=all('#wizPlanSteps li')
 const text=[$('#wizPlanTitle').textContent+' · '+$('#wizPlanTag').textContent,
  ...steps.map((step,i)=>(i+1)+'. '+step.textContent),
  $('#wizPlanNote').textContent,$('#wizGuideLink').href].join('\n')
 resetCopy()
 try{
  await navigator.clipboard.writeText(text)
  if(!steps[0].isConnected)return
  copySteps.replaceChildren(Ico.el('check',16),'Copied')
  copySteps.classList.add('copied')
  copyTimer=setTimeout(resetCopy,2500)
 }catch{
  if(steps[0].isConnected)$('#copyHelp').hidden=false
 }
}
function renderWizard(){
 const wRun=$('#setupMethod').value
 const g=goalMeta[wGoal],r=runMeta[wRun]
 if(!$('#wizPlanTag'))return
 resetCopy()
 $('#wizPlanTag').textContent=r.tag
 $('#wizPlanTitle').textContent=g.title
 $('#wizPlanEta').textContent=r.eta
 $('#wizPlanSteps').replaceChildren(...[r.step1,g.step2,g.step3].map(s=>{
  const li=document.createElement('li')
  const parts=s.split(/(Play sample video|Done|Test privately|Stop test|Choose & play privately|Review stream|Rehearse privately)/)
  parts.forEach((part,i)=>{
   if(i%2){
    const label=document.createElement('strong')
    label.textContent=part
    li.append(label)
   }else li.append(part)
  })
  return li
 }))
 $('#wizPlanNote').textContent=g.note
 $('#wizHosts').hidden=!['hetzner','vps'].includes(wRun)
 const btn=$('#wizPrimaryBtn')
 btn.textContent=r.btn
 btn.onclick=()=>{
  if(r.modal){const d=$('#'+r.modal);if(d)d.showModal()}
  else if(r.href){location.href=wGoal==='shield'&&r.href==='/dashboard'?'/dashboard#protection':r.href}
 }
 const guide=$('#wizGuideLink')
 guide.href=g.guide;guide.textContent=g.guideLabel
 const context=$('#wizContext')
 const shield=wGoal==='shield'
 context.hidden=!shield && wGoal!=='both' && !['hetzner','vps'].includes(wRun)
 context.href=shield?'#demo':'#capacity'
 context.textContent=shield?'Try the backup simulator ↓':'Estimate storage and data use ↓'
 highlightChange($('#wizPlanSteps'))
}
function selectWizardGoal(goal){
 if(!goalMeta[goal])return
 wGoal=goal
 all('[data-wgoal]').forEach(b=>b.ariaPressed=String(b.dataset.wgoal===goal))
 renderWizard()
}
all('[data-wgoal]').forEach(b=>b.onclick=()=>selectWizardGoal(b.dataset.wgoal))
$('#setupMethod').onchange=renderWizard
selectWizardGoal('twitch')

// The clock only runs while the simulator is open.
let elapsed=0
const simulator=$('#demo').closest('details')
setInterval(()=>{
 if(simulator.open&&!document.hidden&&!reducedMotion.matches)
  $('#clock').textContent=new Date(++elapsed*1000).toISOString().slice(11,19)
},1000)

// Modals
all('[data-open]').forEach(b=>b.onclick=()=>{
 const target=$('#'+b.dataset.open)
 if(target)target.showModal()
})
$('#agentBack').onclick=()=>$('#agents').close()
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
}).catch(()=>{})

const cloudForm=$('#cloudForm')
if(cloudForm)cloudForm.onsubmit=async e=>{
 e.preventDefault()
 const submit=cloudForm.querySelector('button'),reply=$('#join .reply')
 submit.disabled=true
 reply.textContent='Saving your spot…'
 try{
  const r=await fetch('/api/join',{method:'POST',headers:{'X-247':'1','Content-Type':'application/json'},body:JSON.stringify({email:cloudForm.elements.email.value.trim()}),signal:AbortSignal.timeout(12000)})
  if(!r.ok||!(await r.json()).ok)throw Error()
  cloudForm.reset()
  cloudForm.hidden=true
  $('#joinHeading').textContent='You’re on the list.'
  reply.textContent='We’ll email you when 247ctrl Cloud opens. There’s nothing else to set up.'
 }catch{
  reply.textContent='We couldn’t confirm your spot. Check the address and try again in a moment.'
 }finally{submit.disabled=false}
}
if($('#join'))$('#join').addEventListener('close',()=>{
 cloudForm.hidden=false
 $('#joinHeading').textContent='Join the Cloud waitlist'
 $('#join .reply').textContent=''
})

const sliders=all('.sliders input')
function updateEcon(){
 const [hours,rate,n]=sliders.map(input=>input.valueAsNumber)
 const gb=hours*(rate+.16)*.45
 const tb=(rate+.16)*.324*n
 const values=[hours+(hours===1?' hr':' hrs'),rate.toFixed(1)+' Mbps',n+(n===1?' channel':' channels')]
 sliders.forEach((input,i)=>{
  input.previousElementSibling.textContent=values[i]
  input.setAttribute('aria-valuetext',values[i])
  input.style.setProperty('--fill',100*(input.valueAsNumber-input.min)/(input.max-input.min)+'%')
 })
 $('#storageOut').textContent=gb>=1000?(gb/1000).toFixed(2)+' TB':gb.toFixed(1)+' GB'
 $('#trafficOut').textContent=tb.toFixed(2)+' TB'
 $('#estimate').textContent='Allow '+(Math.ceil(tb*110)/100).toFixed(2)+' TB for a 10% cushion.'
}
sliders.forEach(input=>input.addEventListener('input',updateEcon))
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
   highlightChange(tour.querySelector('p'))
  })
 })
}

// Keep keyboard focus on the menu trigger when dismissing a menu.
const menus=all('header details')
const toggle=$('.menuToggle'),nav=$('#navigation')
function showNav(open){
 toggle.ariaExpanded=String(open)
 nav.classList.toggle('visible',open)
}
toggle.onclick=()=>showNav(toggle.ariaExpanded!=='true')
document.addEventListener('click',event=>{
 const link=event.target.closest('a')
 for(const menu of menus)if(link||!menu.contains(event.target))menu.open=false
 if(link||!event.target.closest('#navigation,.menuToggle'))showNav(false)
})
document.addEventListener('keydown',event=>{
 if(event.key!=='Escape')return
 const open=menus.find(menu=>menu.open)
 if(open){
  open.open=false
  open.querySelector('summary').focus()
 }else if(toggle.ariaExpanded==='true'){
  showNav(false)
  toggle.focus()
 }
})

// Existing guide links can point straight into a collapsed Studio tool.
function revealTool(){
 const target=document.getElementById(location.hash.slice(1))
 const tool=target?.closest('details.extra')
 if(tool&&!tool.open){
  tool.open=true
  target.scrollIntoView()
 }
}
window.addEventListener('hashchange',revealTool)
revealTool()

// Keep the native select as the value source and fallback. The same picker
// serves setup choices and the packages available for this release.
function choiceMenu(select,packages,detected){
 const wrap=document.createElement('div'),button=document.createElement('button'),list=document.createElement('div')
 const label=select.labels[0],options=[...select.options].filter(option=>option.value)
 const icons={windows:'room',mac:'monitor',debian:'shapeCircle',linux:'stack',local:'monitor',hetzner:'globe',vps:'stack',ai:'spark'}
 wrap.className='choiceMenu'
 list.id=select.id+'List'
 list.role='listbox'
 list.ariaLabel=label.textContent
 button.id=select.id+'Button'
 button.setAttribute('aria-haspopup','listbox')
 button.setAttribute('aria-controls',list.id)
 const close=()=>{
  list.hidden=true
  button.ariaExpanded='false'
 }
 function fill(row,option,trigger=false){
  const id=option.value,item=packages?.[id]
  const title=document.createElement('span')
  title.textContent=option.textContent
  if(item){
   const info=document.createElement('small')
   info.textContent=[item.format,item.size,item.signed?'Signed':'Unsigned'].join(' · ')
   title.append(info)
  }
  row.replaceChildren(Ico.el(icons[id]||'monitor',20),title)
  if(id===detected&&id){
   const hint=document.createElement('em')
   hint.textContent='Detected'
   row.append(hint)
  }
  row.append(Ico.el(trigger?'right':'check',17))
 }
 function update(){
  fill(button,select.selectedOptions[0],true)
  button.ariaLabel=label.textContent+', '+select.selectedOptions[0].textContent
  options.forEach((opt,i)=>list.children[i].ariaSelected=String(opt.selected))
  close()
 }
 function open(index){
  list.hidden=false
  button.ariaExpanded='true'
  const option=list.children[(index+options.length)%options.length]
  option.focus({preventScroll:true})
  list.scrollIntoView({block:'nearest',behavior:'instant'})
  option.scrollIntoView({block:'nearest',behavior:'instant'})
 }
 options.forEach((option,i)=>{
  const row=document.createElement('div')
  row.role='option'
  row.tabIndex=-1
  fill(row,option)
  row.onclick=()=>{
   select.value=option.value
   select.dispatchEvent(new Event('change',{bubbles:true}))
   button.focus({preventScroll:true})
  }
  list.append(row)
 })
 const selected=()=>Math.max(0,options.findIndex(option=>option.selected))
 button.onclick=()=>list.hidden?open(selected()):close()
 wrap.onkeydown=e=>{
  const i=list.hidden?selected():[...list.children].indexOf(e.target)
  if(e.key==='Escape'&&!list.hidden){close();button.focus()}
  else if(e.key==='Home')open(0)
  else if(e.key==='End')open(options.length-1)
  else if(['ArrowUp','ArrowDown'].includes(e.key))open(list.hidden?i:i+(e.key==='ArrowUp'?-1:1))
  else if(!list.hidden&&['Enter',' '].includes(e.key))list.children[i].click()
  else if(e.key.length===1&&/[a-z]/i.test(e.key)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   const match=options.findIndex(o=>o.textContent.toLowerCase().startsWith(e.key.toLowerCase()))
   if(match>=0)open(match)
  }else return
  e.preventDefault()
  e.stopPropagation()
 }
 document.addEventListener('pointerdown',e=>{if(!wrap.contains(e.target))close()})
 wrap.onfocusout=e=>{if(!wrap.contains(e.relatedTarget))close()}
 select.addEventListener('change',update)
 select.closest('dialog')?.addEventListener('close',close)
 label.htmlFor=button.id
 wrap.append(button,list)
 select.after(wrap)
 select.hidden=true
 select.refresh=update
 update()
}
choiceMenu($('#setupMethod'))

// The approved record names files. Installation guidance follows the package format.
function desktopDownloads(record){
 if(record?.schema!==1||!/^\d+\.\d+\.\d+$/.test(record.version)||typeof record.version!=='string')return {}
 const details={
  windows:{
   zip:['Right-click the ZIP and choose Extract All.','Open the 247 folder and double-click Start 247.cmd.','Press Y to approve missing tools. Leave the window open.'],
   nsis:['Open the downloaded installer.','247ctrl opens automatically. You can reopen it from the Start menu.']
  },
  mac:{
   zip:['Double-click the ZIP and open the 247 folder.','Double-click Start 247.command.','Leave the window open while your channel is running.'],
   dmg:['Open the downloaded disk image.','Drag 247ctrl into Applications, then open it from there.']
  },
  debian:{deb:['Open the .deb file and choose Install.','Open 247ctrl from Applications.']},
  linux:{
   zip:['Install FFmpeg and ffprobe with your software manager.','Extract the ZIP and open a terminal in the 247 folder.','Run sh "./Start 247.sh" and leave the window open.'],
   appimage:['Open the file’s properties and allow it to run as a program.','Double-click the AppImage to open 247ctrl.']
  }
 }
 const formats={zip:'ZIP',deb:'.deb',nsis:'Installer',dmg:'.dmg',appimage:'AppImage'}
 details.windowsZip={zip:details.windows.zip}
 const systems={windows:'Windows',windowsZip:'Windows (ZIP)',debian:'Ubuntu or Debian',linux:'Linux',mac:'Mac'}
 const result={}
 for(const [id,options] of Object.entries(details)){
  const item=record.downloads?.[id]
  if(!item||!Object.hasOwn(options,item.kind)||typeof item.kind!=='string')continue
  const {file,bytes,kind,sha256,signed}=item
  if(id==='windowsZip'&&(result.windows?.format!=='Installer'||file!=='247ctrl-windows.zip'||signed!==false))continue
  if(typeof file!=='string'||!/^[\w-]+[\w.-]*$/i.test(file)||!file.toLowerCase().endsWith('.'+(kind==='nsis'?'exe':kind)))continue
  if(!Number.isSafeInteger(bytes)||bytes<=0||typeof signed!=='boolean'||typeof sha256!=='string'||!/^[a-f\d]{64}$/i.test(sha256))continue
  if(!signed&&['nsis','dmg'].includes(kind))continue
  const size=bytes<1000000?Math.ceil(bytes/1000)+' KB':Math.ceil(bytes/1000000)+' MB'
  const steps=options[kind].slice()
  let note=''
  if(id.startsWith('windows')&&kind==='zip')note='Windows 10 or 11, x64. First launch may download about 155 MB of playback tools.'
  if(id==='mac'&&kind==='zip')note='Requires Node.js 22+ and FFmpeg, Homebrew or Docker Compose.'
  if(id==='debian'&&!signed)steps.push('Approve the Node.js download if prompted. Keep the window open.')
  if(kind==='nsis'||kind==='dmg')note='Playback tools are included. No separate setup is needed.'
  result[id]={label:systems[id],steps,note,format:formats[kind],size,signed,bytes,sha256,
   href:'https://github.com/itsanderz/247ctrl/releases/download/v'+record.version+'/'+file}
 }
 return result
}

const systemPicker=$('#computerOS')
const install=$('#install')
const hero=$('#heroLaunchBtn')
// A suggestion only. Never request high-entropy device data or assume ChromeOS runs Linux packages.
const platform=navigator.userAgentData?.platform||navigator.platform||''
const agent=navigator.userAgent||''
const mobile=navigator.userAgentData?.mobile||/Android|iPad|iPhone|iPod|\biOS\b|Windows Phone/i.test(platform+' '+agent)||(/^Mac/i.test(platform)&&navigator.maxTouchPoints>1)
function suggestedSystem(){
 if(mobile||/CrOS|Chrome ?OS/i.test(platform+' '+agent))return ''
 if(/^Win/i.test(platform))return 'windows'
 if(/^Mac/i.test(platform))return 'mac'
 if(/Ubuntu|Debian/i.test(platform+' '+agent))return 'debian'
 if(/^Linux/i.test(platform))return 'linux'
 if(!platform){
  if(/Windows NT/i.test(agent))return 'windows'
  if(/Macintosh/i.test(agent))return 'mac'
  if(/\bLinux\b/i.test(agent))return 'linux'
 }
 return ''
}
const detected=suggestedSystem()
let downloads={}
let zipCheck=0
function windowsHelp(item){
 const input=$('#checkZip'),status=$('#checkResult')
 $('#windowsHelp').hidden=!item||!systemPicker.value.startsWith('windows')
 $('#linuxHelp').hidden=!item||systemPicker.value!=='linux'
 $('#verifyZip').hidden=$('#windowsHelp').hidden||item?.format!=='ZIP'||!globalThis.crypto?.subtle
 $('#verifyZip').open=false
 input.value=''
 status.textContent=''
 zipCheck++
 input.onchange=async()=>{
  const file=input.files[0],run=++zipCheck
  if(!file){status.textContent='';return}
  status.textContent='Checking the ZIP…'
  try{
   const match=file.size===item.bytes&&file.size<=256*1024*1024&&
    Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('')===item.sha256.toLowerCase()
   if(run===zipCheck)status.textContent=match?'Matches the published ZIP. This checks the file, not the publisher.':'This file doesn’t match the current ZIP. Leave it closed and download the current version above.'
  }catch{if(run===zipCheck)status.textContent='Couldn’t check this file. See Windows setup for help.'}
 }
}
function showDownload(){
 const item=downloads[systemPicker.value]
 windowsHelp(item)
 systemPicker.refresh?.()
 $('.installSteps').hidden=true
 $('#installTitle').textContent='Get 247ctrl'
 $('#afterDownload').hidden=$('#osDownload').hidden=!item
 $('#osSteps').replaceChildren()
 if(!item){
  $('#osDownload').removeAttribute('href')
  $('#osNote').textContent=mobile?'Open this page on the computer that will run your channel. You can check the steps here first.':'Choose your computer above to see the right download and setup steps.'
  return
 }
 $('#downloadAction').textContent='Download for '+item.label
 $('#osDownload').href=item.href
 $('#osSteps').replaceChildren(...item.steps.map(text=>{
  const li=document.createElement('li')
  li.textContent=text
  return li
 }))
 $('#osNote').textContent=item.note
}
function showNextSteps(){
 $('#installTitle').textContent='Open your download'
 $('#downloadAction').textContent='Download again'
 $('.installSteps').hidden=false
 if(!install.open)install.showModal()
 install.scrollTop=0
}
async function loadDownloads(){
 const shortcut=$('header a[href="#launch-wizard"].light')
 shortcut.textContent='Download'
 shortcut.setAttribute('aria-haspopup','dialog')
 shortcut.onclick=hero.onclick
 systemPicker.disabled=true
 $('#osNote').textContent='Checking available downloads…'
 let record
 try{
  const response=await fetch('/release.json',{cache:'no-cache',signal:AbortSignal.timeout(6000)})
  if(!response.ok)throw Error()
  record=await response.json()
  downloads=desktopDownloads(record)
  if(!Object.keys(downloads).length)throw Error()
 }catch{
  $('#downloadFallback').hidden=false
  $('#osNote').textContent=''
  systemPicker.hidden=true
  $('label[for="computerOS"]').hidden=true
  return
 }
 $('#downloadVersion').textContent='Free and open source · v'+record.version
 if(record.version==='0.11.0'){
  $('#projectVersion').hidden=false
  $('#demoNext').textContent='To continue now, open the preview app. If you have v0.11.0, save your project for the next release.'
 }
 $('#releaseNotes').href='https://github.com/itsanderz/247ctrl/releases/tag/v'+record.version
 for(const option of [...systemPicker.options])if(option.value&&!downloads[option.value])option.remove()
 systemPicker.disabled=false
 const recommended=downloads[detected]
 systemPicker.value=recommended?detected:''
 if(systemPicker.options.length)choiceMenu(systemPicker,downloads,detected)
 systemPicker.onchange=showDownload
 install.addEventListener('close',showDownload)
 showDownload()
 $('#osDownload').onclick=showNextSteps
 if(!recommended)return
 $('#downloadOptions').hidden=false
 $('#downloadFacts').textContent=[recommended.format,recommended.size,recommended.signed?'Signed':'Unsigned'].join(' · ')
 hero.querySelector('span').textContent='Download for '+recommended.label
 for(const link of [hero,shortcut]){
  link.href=recommended.href
  link.onclick=()=>{
   systemPicker.value=detected
   showDownload()
   showNextSteps()
  }
 }
}
if($('#openWorkspace')){
 for(const button of all('[data-open="install"]')){
  button.textContent='Open Mission Control'
  button.onclick=()=>location.href='/dashboard'
 }
}else loadDownloads()
