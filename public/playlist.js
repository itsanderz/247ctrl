/* Private Control room. Only the current page holds references to selected files. */
;(()=>{
 const player=document.querySelector('#heroStation')
 const find=selector=>player.querySelector(selector)
 const clips=[...player.querySelectorAll('#tracks button')]
 const outputs=[...player.querySelectorAll('.routes button')]
 const seek=find('#seek'),play=find('#togglePlay'),loop=find('#repeat')
 const hint=find('#demoHint'),picture=find('.sampleScene img')
 const video=find('#localPreview'),picker=find('#demoFiles'),list=find('#localTracks')
 const installDialog=document.querySelector('#install')
 const transfer=document.querySelector('#demoContinue'),message=document.querySelector('#handoffStatus')
 const previewPort=location.hostname==='127.0.0.1'&&Number(document.querySelector('meta[name="demo-preview-port"]')?.content)
 const desktop=document.querySelector('#openWorkspace')?location.origin:'http://127.0.0.1:'+(previewPort||3247)
 const library=[]
 const sampleNames=clips.map(b=>b.querySelector('span').firstChild.textContent)
 const destinations=()=>outputs.filter(b=>b.ariaPressed==='true').map(b=>b.textContent)
 let current=null
 const stamp=seconds=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
 const motion=matchMedia('(prefers-reduced-motion: reduce)')
 let index=0,playing=!motion.matches
 let hintTimer
 function announce(text,temporary=false){
  clearTimeout(hintTimer)
  find('#demoPrivacy').hidden=temporary
  hint.hidden=false
  hint.textContent=text
  if(temporary)hintTimer=setTimeout(()=>{
   hint.hidden=true
   find('#demoPrivacy').hidden=false
  },4200)
 }
 function caption(){
  const count=library.length||clips.length
  const position=current?library.indexOf(current):index
  const next=(position+1)%count
  const more=position<count-1||loop.ariaPressed==='true'
  find('#clipCount').textContent=count
  find('#currentTitle').textContent=current?.name||'Sample playlist'
  find('#nextTitle').textContent=!more?'Last video':count===1?'Repeats this video':
   'Up next · '+(current?library[next].name:sampleNames[next])
  find('#nextLocal').hidden=library.length<2
  find('#restoreSamples').hidden=!current
  find('#keepDemo').hidden=transfer.hidden=!current
  find('#tracks').hidden=!!current
  find('.sampleScene').hidden=!!current
  list.hidden=video.hidden=!current
 }
 function progress(){
  const elapsed=stamp(seek.valueAsNumber),duration=stamp(Number(seek.max))
  find('#stationClock').textContent=elapsed+' / '+duration
  seek.setAttribute('aria-valuetext',elapsed+' of '+duration)
  seek.style.setProperty('--progress',100*seek.valueAsNumber/seek.max+'%')
 }
 function status(){
  player.classList.toggle('paused',!playing)
  find('#stationBadge').textContent=!playing?'Paused':'Sample'
  play.setAttribute('aria-label',playing?'Pause preview':'Play preview')
  play.replaceChildren(Ico.el(playing?'pause':'play',20))
  runScene()
 }
 function select(next,start=0){
  const changed=next!==index
  index=next
  const clip=clips[index]
  clips.forEach(b=>b.ariaPressed=String(b===clip))
  find('#episodeNow').textContent=sampleNames[index]
  find('.particles').hidden=index!==0
  if(changed){
   picture.src=clip.querySelector('img').src
   if(!motion.matches)picture.animate([{opacity:.6},{opacity:1}],{duration:240,easing:'ease-out'})
  }
  seek.max=clip.dataset.duration
  seek.value=start
  sceneTime=start
  progress()
  status()
  caption()
 }
 const advance=()=>{
  playing=true
  select((index+1)%clips.length)
 }
 play.onclick=()=>{
  if(seek.value===seek.max){advance();return}
  playing=!playing
  status()
 }
 seek.oninput=()=>{
  sceneTime=seek.valueAsNumber
  progress()
  runScene()
 }
 find('#skip').onclick=advance
 clips.forEach((b,i)=>b.onclick=()=>{playing=true;select(i)})
 loop.onclick=()=>{
  const on=loop.ariaPressed!=='true'
  loop.ariaPressed=String(on)
  caption()
  announce(on?'Your playlist repeats after the last video.':'The preview will stop after the last video.',true)
 }
 outputs.forEach(b=>b.onclick=()=>{
  b.ariaPressed=String(b.ariaPressed!=='true')
  const names=destinations()
  announce(names.length?'Selected '+names.join(' and ')+' for this preview. Nothing goes live.':'No channels selected. You can still preview your playlist.',true)
 })
 const expand=find('#enlarge')
 expand.hidden=!document.fullscreenEnabled
 expand.onclick=async()=>{
  try{
   if(document.fullscreenElement)await document.exitFullscreen()
   else await find('.scene').requestFullscreen()
  }catch{announce('Full screen is unavailable in this browser.')}
 }
 document.addEventListener('fullscreenchange',()=>expand.setAttribute('aria-label',document.fullscreenElement?'Exit full screen':'Full screen'))
 document.querySelector('#tryPlaylist').onclick=()=>{
  if(!current){playing=true;status()}
  find('#addVideo').focus({preventScroll:true})
 }
 setInterval(()=>{
  if(current||!playing||document.hidden)return
  if(seek.valueAsNumber+1<Number(seek.max)){seek.stepUp();progress()}
  else if(index===clips.length-1&&loop.ariaPressed==='false'){
   seek.value=seek.max
   playing=false
   progress()
   status()
  }else advance()
 },1000)

 // A real media element handles audio, seeking, speed and full screen for local files.
 function playLocal(clip,autoplay=true){
  current=clip
  runScene()
  caption()
  for(const entry of library)entry.button.ariaPressed=String(entry===clip)
  video.src=clip.url
  if(autoplay)video.play().catch(error=>{
   if(clip===current&&error.name==='NotAllowedError')announce('Press play to start your private preview.')
  })
 }
 function nextLocal(){
  const next=library.indexOf(current)+1
  playLocal(library[next]||library[0])
 }
 find('#nextLocal').onclick=nextLocal
 video.onended=()=>{
  if(current&&(current!==library.at(-1)||loop.ariaPressed==='true'))nextLocal()
 }
 video.onerror=()=>{
  if(current)announce('Your browser can’t play this recording. Try another video or an H.264 MP4.')
 }
 function renderList(){
  list.replaceChildren(...library.map((clip,i)=>{
   clip.up.disabled=i===0
   clip.down.disabled=i===library.length-1
   clip.button.ariaPressed=String(clip===current)
   return clip.row
  }))
  caption()
 }
 function move(clip,offset){
  const from=library.indexOf(clip),to=from+offset
  library.splice(from,1)
  library.splice(to,0,clip)
  renderList()
  const control=offset<0?clip.up:clip.down
  const focusTarget=control.disabled?clip.button:control
  focusTarget.focus()
  announce('Moved '+clip.name+' to position '+(to+1)+'.',true)
 }
 function remove(clip){
  if(library.length===1){restore();return}
  const i=library.indexOf(clip)
  library.splice(i,1)
  const neighbor=library[i]||library[0]
  if(clip===current)playLocal(neighbor,!video.paused)
  URL.revokeObjectURL(clip.url)
  renderList()
  neighbor.button.focus()
  announce('Removed '+clip.name+' from this preview.',true)
 }
 function addClip(clip){
  const row=document.createElement('div'),button=document.createElement('button')
  const label=document.createElement('span'),length=document.createElement('small')
  label.textContent=clip.name
  length.textContent=stamp(Math.floor(clip.duration))
  label.append(length)
  button.append(clip.thumb,label)
  button.className='clipPick'
  button.title=clip.name
  button.onclick=()=>playLocal(clip)
  row.append(button)
  function action(icon,title,handler){
   const control=document.createElement('button')
   control.title=title
   control.setAttribute('aria-label',title+' · '+clip.name)
   control.append(Ico.el(icon,16))
   control.onclick=handler
   row.append(control)
   return control
  }
  clip.up=action('up','Move up',()=>move(clip,-1))
  clip.down=action('down','Move down',()=>move(clip,1))
  action('remove','Remove',()=>remove(clip))
  Object.assign(clip,{row,button})
  library.push(clip)
  list.append(row)
  if(!current)playLocal(clip)
  clip.button.ariaPressed=String(clip===current)
  clip.up.disabled=library.length===1
  clip.down.disabled=true
  if(library.length>1)library.at(-2).down.disabled=false
  caption()
 }

 // Check one file at a time so a large selection does not start dozens of decoders.
 let batch=null
 function inspect(file,signal){
  return new Promise(resolve=>{
   if(!file.size||(!file.type.startsWith('video/')&&!/\.(mp4|m4v|mov|webm|mkv|ogv)$/i.test(file.name)))return resolve(null)
   const probe=document.createElement('video'),url=URL.createObjectURL(file)
   const timeout=setTimeout(cancel,12000)
   function cancel(){finish(null)}
   function finish(result){
    clearTimeout(timeout)
    signal.removeEventListener('abort',cancel)
    probe.onloadeddata=probe.onerror=null
    probe.removeAttribute('src')
    probe.load()
    if(!result)URL.revokeObjectURL(url)
    resolve(result)
   }
   signal.addEventListener('abort',cancel,{once:true})
   probe.muted=true
   probe.playsInline=true
   probe.onerror=cancel
   probe.onloadeddata=()=>{
    if(!probe.videoWidth||!Number.isFinite(probe.duration)||probe.duration<=0)return cancel()
    const thumb=document.createElement('canvas')
    thumb.width=128
    thumb.height=72
    const scale=Math.max(128/probe.videoWidth,72/probe.videoHeight)
    const w=probe.videoWidth*scale,h=probe.videoHeight*scale
    thumb.getContext('2d')?.drawImage(probe,(128-w)/2,(72-h)/2,w,h)
    finish({file,name:file.name,url,duration:probe.duration,thumb})
   }
   probe.preload='auto'
   probe.src=url
  })
 }
 async function addFiles(files){
  if(!files.length||batch)return
  const controller=new AbortController()
  batch=controller
  find('#addVideo').disabled=true
  find('#keepDemo').disabled=true
  let failed=0
  try{
   for(const [i,file] of files.entries()){
    announce('Opening video '+(i+1)+' of '+files.length+'…')
    const clip=await inspect(file,controller.signal)
    if(controller.signal.aborted){
     if(clip)URL.revokeObjectURL(clip.url)
     return
    }
    if(clip)addClip(clip)
    else failed++
   }
   if(failed)announce('Couldn’t play '+failed+' of '+files.length+' files. Try an MP4 with H.264 video.')
   else announce(video.muted?'Preview muted. Use the speaker button to hear your videos.':'Playlist updated.',true)
  }finally{
   batch=null
   find('#addVideo').disabled=false
   find('#keepDemo').disabled=false
  }
 }
 function clearLocal(){
  batch?.abort()
  current=null
  video.pause()
  video.removeAttribute('src')
  video.load()
  video.muted=true
  for(const clip of library)URL.revokeObjectURL(clip.url)
  library.length=0
  list.replaceChildren()
  document.querySelector('#reviewTitle').textContent=''
  const name=document.querySelector('#demoName')
  name.textContent=name.title=document.querySelector('#demoSummary').textContent=''
  document.querySelector('#demoCover').getContext('2d')?.clearRect(0,0,128,72)
 }
 function restore(){
  clearLocal()
  select(0,952)
  announce('Local videos cleared. The sample playlist is back.',true)
  find('#addVideo').focus()
 }
 find('#restoreSamples').onclick=restore
 window.addEventListener('pagehide',event=>{if(!event.persisted)clearLocal()})
 find('#addVideo').onclick=()=>picker.click()
 picker.onchange=()=>{
  const files=[...picker.files]
  picker.value=''
  addFiles(files)
 }
 player.ondragover=event=>{
  if(!event.dataTransfer.types.includes('Files'))return
  event.preventDefault()
  player.classList.add('dropping')
 }
 player.ondragleave=event=>{
  if(!player.contains(event.relatedTarget))player.classList.remove('dropping')
 }
 player.ondrop=event=>{
  event.preventDefault()
  player.classList.remove('dropping')
  addFiles([...event.dataTransfer.files])
 }
 find('#reviewDemo').onclick=()=>{
  document.querySelector('#reviewKeep').hidden=!current||!!batch
  if(current)video.pause()
  const count=library.length||clips.length
  document.querySelector('#reviewCount').textContent=count+(count===1?' video':' videos')+(loop.ariaPressed==='true'?' · Loop on':' · Play once')
  document.querySelector('#reviewTitle').textContent=current?.name||sampleNames[index]
  document.querySelector('#reviewPlatforms').textContent=destinations().join(' and ')||'None selected'
  document.querySelector('#demoReview').showModal()
 }

 // A project stays in this tab until the creator explicitly transfers or saves it.
 const handoff=document.querySelector('#openDemoApp'),saveDemo=document.querySelector('#saveDemo')
 const codec=import('/demo-project.js')
 function describeDemo(){
  if(!current||!installDialog.open)return
  video.pause()
  message.textContent=''
  const bytes=library.reduce((n,clip)=>n+clip.file.size,0)
  const size=bytes>=1e9?(bytes/1e9).toFixed(2)+' GB':Math.ceil(bytes/1e6)+' MB'
  const name=document.querySelector('#demoName')
  name.textContent=name.title=current.name
  document.querySelector('#demoCover').getContext('2d')?.drawImage(current.thumb,0,0)
  document.querySelector('#demoSummary').textContent=library.length+(library.length===1?' video':' videos')+' · '+size+' · Resume at '+stamp(Math.floor(video.currentTime))
  if(previewPort||document.querySelector('#openWorkspace'))document.querySelector('#demoNext').textContent='Review your videos in the Control room before adding them to your library. Nothing goes live.'
  saveDemo.disabled=handoff.disabled=!!batch
 }
 const title=document.querySelector('#installTitle')
 function showPackages(){
  installDialog.classList.remove('continuing','installed')
  title.textContent='Get 247ctrl'
  installDialog.scrollTop=0
 }
 installDialog.addEventListener('close',showPackages)
 document.querySelector('#getDesktop').onclick=()=>{
  showPackages()
  installDialog.querySelector('#computerOSButton, #osDownload:not([hidden]), #downloadFallback a')?.focus()
 }
 function showTransfer(){
  installDialog.classList.add('continuing')
  installDialog.classList.toggle('installed',!!document.querySelector('#openWorkspace'))
  title.textContent='Keep your playlist'
  if(!installDialog.open)installDialog.showModal()
  else handoff.focus({preventScroll:true})
  describeDemo()
  installDialog.scrollTop=0
 }
 find('#keepDemo').onclick=showTransfer
 document.querySelector('#reviewKeep').onclick=event=>{
  event.preventDefault()
  document.querySelector('#demoReview').close()
  showTransfer()
 }
 document.querySelector('#returnToDemo').onclick=showTransfer
 new MutationObserver(describeDemo).observe(installDialog,{attributes:true,attributeFilter:['open']})
 async function project(){
  const {packDemo}=await codec
  if(!current||batch)throw Error('Wait for all videos to open first.')
  return packDemo(library.map(c=>c.file),{index:library.indexOf(current),seconds:video.currentTime,
   loop:loop.ariaPressed==='true',destinations:destinations()})
 }
 saveDemo.onclick=async()=>{
  try{
   const link=document.createElement('a')
   link.href=URL.createObjectURL(await project())
   link.download='My playlist.247demo'
   link.click()
   setTimeout(()=>URL.revokeObjectURL(link.href),60000)
   message.textContent='Wait for the project download to finish before closing this tab.'
  }catch(error){message.textContent=error.message}
 }
 handoff.onclick=()=>{
  if(!crypto.randomUUID){message.textContent='Save a project to continue in your local app.';return}
  const token=crypto.randomUUID()
  const url=desktop+'/dashboard#demo='+token+'&from='+encodeURIComponent(location.origin)
  const app=window.open(url,'_blank')
  if(!app){message.textContent='Allow pop-ups for this page or save a project instead.';return}
  handoff.disabled=true
  message.textContent='Waiting for the local Control room…'
  const timer=setTimeout(()=>finish('Open 247ctrl and try again. If your version doesn’t support saved projects yet, save a project for later.'),12000)
  function cancel(){finish('')}
  function finish(text){
   clearTimeout(timer)
   window.removeEventListener('message',ready)
   installDialog.removeEventListener('close',cancel)
   handoff.disabled=false
   message.textContent=text
  }
  async function ready(event){
   if(event.source!==app||event.origin!==desktop||event.data?.ready!==token)return
   try{
    const blob=await project()
    if(!installDialog.open)return
    app.postMessage({token,project:blob},desktop)
    finish('Review your playlist in the Control room tab. Keep this tab open until it finishes.')
   }catch(error){finish(error.message)}
  }
  installDialog.addEventListener('close',cancel)
  window.addEventListener('message',ready)
 }


 // Sample lighting uses the same 16:9 frame as the cover, even in full screen.
 const light=find('.sceneLight'),ctx=light.getContext('2d')
 const effects={rain,beacon,aurora}
 let sceneTime=0,sceneVisible=false,sceneFrame
 function runScene(){
  cancelAnimationFrame(sceneFrame)
  const draw=effects[clips[index].dataset.effect]
  light.hidden=!draw||!ctx||!!current||motion.matches||!picture.complete||!picture.naturalWidth
  if(light.hidden||document.hidden||!sceneVisible)return
  let last=performance.now()
  function paint(){
   ctx.clearRect(0,0,960,540)
   ctx.save()
   draw(sceneTime)
   ctx.restore()
  }
  function frame(now){
   if(now-last>=1000/30-1){
    sceneTime+=Math.min(100,now-last)/1000
    last=now
    paint()
   }
   sceneFrame=requestAnimationFrame(frame)
  }
  paint()
  if(playing)sceneFrame=requestAnimationFrame(frame)
 }
 new IntersectionObserver(([entry])=>{
  sceneVisible=entry.isIntersecting
  runScene()
 }).observe(picture)
 motion.addEventListener('change',runScene)
 document.addEventListener('visibilitychange',runScene)
 picture.addEventListener('load',runScene)

 // Longer, faster streaks close to the viewer, with small splashes on the wet rail.
 // Reuse the same scattered positions for raindrops and small water glints.
 const flecks=Array.from({length:255},()=>({
  x:Math.random()*1000,y:Math.random()*580,depth:Math.random()**2
 }))
 function rain(t){
  ctx.strokeStyle='#b1d7ff'
  const wind=.045+.022*Math.sin(t*.83)
  for(const d of flecks){
   const y=(d.y+t*(185+300*d.depth))%580-36
   const x=d.x-wind*y,len=7+d.depth*24
   ctx.globalAlpha=.22+.28*d.depth
   ctx.lineWidth=.9+.9*d.depth
   ctx.beginPath()
   ctx.moveTo(x,y)
   ctx.lineTo(x-wind*len,y+len)
   ctx.stroke()
  }
  ctx.fillStyle='#ffe2fd'
  for(let i=0;i<24;i++){
   const d=flecks[i],age=(t*(.85+d.depth)+d.y)%1
   if(age>.23)continue
   const x=355+.59*d.x,y=234+.215*x
   ctx.globalAlpha=.64*(1-age/.23)
   for(const side of [-1,1])ctx.fillRect(x+side*age*24,y-5*Math.sin(age*13),2,1.6)
  }
 }

 function glow(x,y,w,h,color){
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(w,h)
  const g=ctx.createRadialGradient(0,0,0,0,0,1)
  g.addColorStop(0,color)
  g.addColorStop(1,'transparent')
  ctx.fillStyle=g
  ctx.fillRect(-1,-1,2,2)
  ctx.restore()
 }
 function beacon(t){
  // Project the cone from the lantern to a moving patch of open sea.
  const phase=(t/9+.24)%1
  const x=424-500*phase,y=384-80*phase
  const strength=Math.min(1,1.45*Math.sin(Math.PI*phase))**2
  glow(730,69,38+22*strength,38+22*strength,'#ffab4e99')
  glow(730,69,19,19,'#ffefa1')
  ctx.save()
  ctx.translate(730,69)
  ctx.rotate(Math.atan2(y-69,x-730))
  const distance=Math.hypot(x-730,y-69)
  const beam=ctx.createLinearGradient(0,0,distance+48,0)
  beam.addColorStop(0,'#ffdf80c9')
  beam.addColorStop(.28,'#ffcd6b78')
  beam.addColorStop(.88,'#ffd57649')
  beam.addColorStop(1,'#ffdb7900')
  ctx.fillStyle=beam
  // Nested cones soften the edges without applying a blur to the artwork.
  ctx.globalAlpha=.16*strength
  for(let i=0;i<9;i++){
   const radius=distance*(.031+i*.006)
   ctx.beginPath()
   ctx.moveTo(0,-5)
   ctx.lineTo(distance+48,-radius)
   ctx.lineTo(distance+48,radius)
   ctx.lineTo(0,5)
   ctx.fill()
  }
  ctx.restore()
  ctx.globalAlpha=strength
  glow(x,y,113,27,'#ffb04daa')
  ctx.fillStyle='#ffe8a6'
  for(let i=0;i<130;i++){
   const d=flecks[i],dx=d.x%520-x,dy=d.y%106+299-y
   const falloff=Math.max(0,1-(dx/102)**2-(dy/24)**2)
   if(!falloff)continue
   ctx.globalAlpha=strength*falloff*(.46+.36*Math.sin(t*4+i))
   ctx.fillRect(x+dx+3*Math.sin(i+t*2),y+dy,3+14*d.depth,1.6)
  }
 }

 // Vertical light shafts along the two folds of the aurora. The lower edge
 // travels in waves while the ridgeline, cabin and trees stay still.
 const foldPaths=[
  [138,-12,195,108,527,47,529,117,528,145,437,146,385,161],
  [465,-14,634,10,690,13,701,84,702,125,560,149,484,180]
 ]
 const folds=foldPaths.map(path=>{
  const points=[]
  for(let i=0;i<2;i++){
   const j=i*6
   for(let k=0;k<180;k++){
    const u=k/180,v=1-u
    const at=n=>v**3*path[n]+3*v*v*u*path[n+2]+3*v*u*u*path[n+4]+u**3*path[n+6]
    points.push({x:at(j),y:at(j+1)})
   }
  }
  return points
 })
 function aurora(t){
  for(const [side,points] of folds.entries()){
   const color=side?'#3ce7ff':'#54ffac'
   const g=ctx.createLinearGradient(0,-104,0,6)
   g.addColorStop(0,'transparent')
   g.addColorStop(.75,color)
   g.addColorStop(.94,'#9dffdf')
   g.addColorStop(1,'transparent')
   ctx.fillStyle=g
   let previousX=points[0].x
   for(let i=0;i<points.length;i++){
    const p=points[i],phase=i*.038+t*.89+side
    const wave=Math.sin(phase)+.42*Math.cos(phase*2.4-t*.63)
    const taper=Math.sin(Math.PI*i/points.length)
    const x=p.x+18*wave*taper,y=p.y+taper*(12*Math.sin(phase*.77)+6*wave)
    const ripple=.5+.5*Math.cos(i*.72+t*1.3)
    // Narrow overlapping shafts as the curtain turns back on itself.
    const spacing=Math.abs(x-previousX)
    previousX=x
    ctx.globalAlpha=taper*Math.min(1,spacing*.56)*(.21+.11*wave+.12*ripple)
    ctx.setTransform(1,0,.07*Math.sin(phase),.76+.18*wave+.26*ripple,x,y)
    ctx.fillRect(-2,-104,4,110)
   }
   ctx.resetTransform()
  }
  // Broken turquoise reflections between the two banks.
  ctx.fillStyle='#45ffce'
  for(let i=0;i<94;i++){
   const d=flecks[i],x=150+d.x*.34,y=351+Math.sin(x*.019)*10+d.y*.055
   ctx.globalAlpha=.075*(1+Math.sin(t*1.7+x*.034+i*.23))
   ctx.fillRect(x+7*Math.sin(t+i),y,6+d.depth*19,1.5)
  }
 }

 // The night shift. Keep the transmitter and moon in the margins on wide
 // screens, and bring the skyline down below the copy on smaller ones.
 const sky=document.querySelector('.skyline')
 const skyMotion=document.querySelector('#skyMotion')
 let animate=!motion.matches,inView=false,drawSky,skyTimer,elapsed=0
 // Animate at a low frame rate to match the pixel grid. A single clock stops
 // on pause, on background tabs and when the hero scrolls out of view.
 function runSky(){
  clearInterval(skyTimer)
  if(!drawSky||!animate||!inView||document.hidden)return
  let last=performance.now()
  skyTimer=setInterval(()=>{
   const now=performance.now()
   elapsed+=Math.min(now-last,200)/1000
   last=now
   drawSky(elapsed)
  },80)
 }
 function setMotion(enabled){
  animate=enabled
  skyMotion.title=animate?'Pause skyline animation':'Play skyline animation'
  skyMotion.setAttribute('aria-label',skyMotion.title)
  skyMotion.replaceChildren(Ico.el(animate?'pause':'play',16))
  runSky()
 }
 skyMotion.onclick=()=>setMotion(!animate)
 setMotion(animate)
 motion.addEventListener('change',()=>setMotion(!motion.matches))
 document.addEventListener('visibilitychange',runSky)
 new IntersectionObserver(([entry])=>{
  inView=entry.isIntersecting
  runSky()
 }).observe(sky)
 function nightShift(){
  clearInterval(skyTimer)
  drawSky=null
  const width=sky.clientWidth,compact=width<=960,phone=width<=680
  if(!width||!sky.clientHeight)return
  const pixel=phone?1.5:Math.max(2,width/880)
  const w=sky.width=Math.round(width/pixel),h=sky.height=Math.round(sky.clientHeight/pixel)
  const ctx=sky.getContext('2d')
  if(!ctx)return
  const stars=[],rooms=[]
  let seed=247
  const rand=()=> (seed=seed*16807%2147483647)/2147483647
  const int=n=>Math.floor(rand()*n)
  const base=getComputedStyle(sky).getPropertyValue('--color-bg').trim()
  function box(x,y,cols,rows,color){
   ctx.fillStyle=color
   ctx.fillRect(Math.round(x),Math.round(y),cols,rows)
  }
  const horizon=h-(phone?12:compact?26:39)
  const mastX=Math.round(w*.112),mastY=Math.round(compact?h-(phone?54:94):h*.40)
  const moonX=Math.round(w*.895),moonY=Math.round(phone?h-48:compact?h-80:h*.32)
  const radius=phone?9:compact?12:16
  // Thin bands of twilight, with pixel clouds catching the last light.
  const dusk=ctx.createLinearGradient(0,compact?h-136:0,0,horizon-(phone?6:20))
  for(const [y,color] of [[0,base],[.32,'#181433'],[.6,'#352568'],[.81,'#6c4192'],[.94,'#b65a98'],[1,'#ff998d']])dusk.addColorStop(y,color)
  box(0,0,w,h,dusk)
  for(let i=0;i<w*.43;i++){
   const x=int(w),y=int(horizon*.87)
   ctx.globalAlpha=.18+rand()*.75
   if(!phone&&Math.min(x,w-x)<w*.17&&y<h*.37&&Math.hypot(x-moonX,y-moonY)>radius+6){
    stars.push({x,y})
    ctx.globalAlpha*=.45
   }
   box(x,y,1,1,'#d8ccff')
   if(i%24===0){
    box(x-1,y,3,1,'#c6a6ff')
    box(x,y-2,1,5,'#f8e3ff')
   }
  }
  ctx.globalAlpha=1
  for(let y=-radius;y<=radius;y++){
   const half=Math.round(Math.sqrt(radius*radius-y*y))
   box(moonX-half,moonY+y,half*2+1,1,y>radius*.4?'#ffa894':y>0?'#ffc19e':'#ffdcba')
  }
  for(let i=0;i<w/8;i++){
   const x=int(w),y=horizon-int(compact?38:h*.43),size=6+int(33)
   for(let j=0;j<4;j++){
    box(x+int(size)-size/2,y-j,Math.ceil(size/(1+j*.55)),1,j?'#7551aa66':'#ee92bf66')
   }
  }
  box(moonX-radius-6,moonY+3,radius+7,1,'#865292')
  box(moonX+1,moonY+7,radius+8,2,'#65438d')
  // Layered rooftops, mechanical penthouses, lit floors and antennae.
  const lights=['#ffab9f','#bc8df6','#8675de','#6cadcc']
  function block(x,y,b,depth){
   const wall=['#513777','#30265b','#1b1839',base][depth]
   const trim=['#8550a0','#654090','#463270','#272044'][depth]
   box(x,y,b,h-y,wall)
   box(x,y,b,1,trim)
   box(x+(x<w/2?b-2:0),y,2,h-y,trim)
   if(rand()<.73)box(x+2,y-3,Math.ceil(b*.45),3,wall)
   if(rand()<.38&&!phone){
    const antenna=5+int(11)
    box(x+4,y-antenna,1,antenna,wall)
    box(x+4,y-antenna,1,1,'#fe8297')
   }
   const step=depth<2?3:4,strip=rand()<.25
   const tint=lights[int(lights.length)]
   for(let j=y+3;j<h-5;j+=step){
    if(strip&&rand()<.25)box(x+2,j,b-4,1,trim)
    else for(let k=x+3;k<x+b-3;k+=step){
     if(rand()<.49){
      const color=rand()<.28?tint:trim
      const cols=step-2,rows=depth===2?2:1
      box(k,j,cols,rows,color)
      if(color===tint&&k>=0&&k+cols<=w&&(phone||Math.min(k,w-k)<w*.26)){
       rooms.push({x:k,y:j,cols,rows,color,wall})
      }
     }
    }
   }
  }
  for(let d=0;d<4;d++){
   for(let x=-6;x<w;){
    const b=7+d*4+int(9+d*2)
    const edge=Math.pow(Math.abs(1-2*x/w),1.65)
    const rise=(phone?14:compact?26:68)*edge*(.45+rand()*.82)
    const y=horizon+9*d-int(compact?10:19)-Math.floor(rise)
    if(y<h)block(x,y,b,d)
    x+=b-1
   }
  }
  const roofY=mastY+(phone?35:compact?46:72)
  block(mastX-13,roofY,28,2)
  // A lattice tower with two service platforms and an on-air lamp.
  for(let y=10;y<roofY-mastY;y++){
   const spread=1+Math.floor((y-10)/6)
   for(const side of [-1,1]){
    box(mastX+side*spread,mastY+y,2,1,'#171332')
    box(mastX+side*spread*(1-(y%12)/6),mastY+y,1,1,'#282049')
   }
  }
  box(mastX,mastY,1,20,'#c4a1ff')
  for(const [y,size] of [[phone?12:17,5],[phone?24:35,8]]){
   box(mastX-size,mastY+y,size*2+1,4,'#16132c')
   box(mastX-size,mastY+y,size*2+1,1,'#f691ab')
   box(mastX-size+2,mastY+y+2,size*2-3,1,'#8561cc')
  }
  // Discard windows hidden by a nearer roof or by the tower. Sample once,
  // before atmospheric shading changes the original window colors.
  const pixels=ctx.getImageData(0,0,w,h).data
  const visible=rooms.filter(({x,y,color})=>{
   const p=4*(y*w+x)
   return pixels[p]*65536+pixels[p+1]*256+pixels[p+2]===parseInt(color.slice(1),16)
  })
  // Keep the central copy on a quiet patch of sky at every line length.
  ctx.save()
  ctx.translate(w/2,phone?0:h*.28)
  ctx.scale(phone?w:Math.min(w*.39,252),phone?(h-20)/1.1:h*.86)
  const shade=ctx.createRadialGradient(0,0,.43,0,0,1.1)
  shade.addColorStop(0,base)
  shade.addColorStop(phone?.82:.42,base+'ed')
  shade.addColorStop(1,base+'00')
  ctx.fillStyle=shade
  ctx.fillRect(-2,-2,4,4)
  ctx.restore()
  if(phone){
   // Keep a few stars above the headline on narrow displays.
   for(let i=0;i<24;i++){
    const x=int(w),y=int(26)
    stars.push({x,y})
    box(x,y,1,1,i%4?'#51416e':'#9c85c9')
   }
  }
  const ground=ctx.createLinearGradient(0,h-27,0,h)
  ground.addColorStop(0,base+'00')
  ground.addColorStop(1,base)
  box(0,h-27,w,27,ground)
  // Cache all the static artwork. Stagger each light so the city never
  // switches in unison, and keep the active windows sparse on large screens.
  const city=document.createElement('canvas')
  city.width=w
  city.height=h
  city.getContext('2d').drawImage(sky,0,0)
  const windows=visible.filter(()=>rand()*visible.length<(phone?14:40))
  for(const star of stars){
   star.offset=rand()*Math.PI*2
   star.speed=.65+rand()*1.2
  }
  for(const room of windows){
   room.period=12+rand()*22
   room.offset=rand()*room.period
   room.dark=room.period*(.2+rand()*.38)
  }
  drawSky=time=>{
   ctx.drawImage(city,0,0)
   for(const star of stars){
    const light=(1+Math.sin(star.offset+time*star.speed))/2
    ctx.globalAlpha=.8*light**4
    box(star.x,star.y,1,1,'#f4edff')
   }
   for(const room of windows){
    const t=(time+room.offset)%room.period
    if(t>room.dark)continue
    ctx.globalAlpha=.92*Math.min(1,t*2,(room.dark-t)*2)
    box(room.x,room.y,room.cols,room.rows,room.wall)
   }
   const phase=time/2.6%1
   for(const side of [-1,1]){
    for(let band=0;band<3;band++){
     const r=(band+phase)*(phone?4:6)+4
     ctx.globalAlpha=.85*Math.sin((band+phase)*Math.PI/3)
     const half=Math.round(r*.66)
     for(let y=-half;y<=half;y++)box(mastX+side*Math.sqrt(r*r-y*y),mastY+y,1,1,'#c7acff')
    }
   }
   ctx.globalAlpha=.72+.28*Math.cos(phase*Math.PI*2)
   box(mastX-1,mastY-1,3,3,'#ff829f')
   ctx.globalAlpha=1
   box(mastX,mastY,1,1,'#fff5dd')
  }
  drawSky(elapsed)
  skyMotion.hidden=false
  runSky()
 }
 new ResizeObserver(nightShift).observe(sky)
 for(let i=0;i<18;i++){
  const flake=document.createElement('i')
  flake.style.left=(i*37%120)+'%'
  flake.style.animationDelay=-(i*.89)+'s'
  flake.style.animationDuration=(10+i%8)+'s'
  find('.particles').append(flake)
 }
 select(0,952)
})()
