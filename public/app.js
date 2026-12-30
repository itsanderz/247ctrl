const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)]
const icons={
 code:'M8 6l-6 6 6 6m8-12 6 6-6 6M14 4l-4 16',upRight:'M5 19 19 5M6 5h13v13',arrow:'M4 12h16m-6-6 6 6-6 6',terminal:'M4 5l7 7-7 7m9 0h7',cloud:'M6 19a5 5 0 0 1-1-10 7 7 0 0 1 13.5 1A4.5 4.5 0 1 1 18 19Z',close:'M6 6l12 12M6 18 18 6',workflow:'M3 3h6v6H3zM15 15h6v6h-6ZM6 9v6q0 3 3 3h6',unplug:'M4 20l4-4m8-8 4-4M6 11l7 7-2 2H7l-3-3v-4zM11 6l7 7 2-2V7l-3-3h-4zM4 4l2 2m12 12 2 2',expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',film:'M3 4h18v16H3zM7 4v16m10-16v16M3 9h4m10 0h4M3 15h4m10 0h4M7 12h10',obs:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M11 4a5 5 0 1 0 8 6M20 15a5 5 0 1 0-10 4M6 17a5 5 0 1 0 1-10',monitor:'M2 4h20v13H2zm10 13v3m-4 0h8',signal:'M4 20v-3m5 3v-7m5 7V9m5 11V4',reset:'M3 11a9 9 0 1 1 2 7M3 4v7h7',shield:'M12 2 3 6v6q0 6 9 10 9-4 9-10V6zM8 12l3 3 5-6'}
const logos={twitch:'<path fill="#a970ff" d="M3 1h20v14l-6 6h-5l-4 3v-3H2V5z"/><path fill="#fff" d="M6 3h15v11l-4 4h-5l-3 3v-3H6z"/><path stroke="#9146ff" stroke-width="2" d="M12 7v6m5-6v6"/>',youtube:'<rect y="4" width="24" height="16" rx="5" fill="#ff0935"/><path fill="white" d="M10 8v8l7-4z"/>',kick:'<path fill="#53fc18" d="M2 2h7v5h3V4h3V2h7v7h-3v2h-3v2h3v2h3v7h-7v-3h-3v-3H9v6H2z"/>'}
all('[data-icon]').forEach(e=>{const k=e.dataset.icon;e.insertAdjacentHTML('afterbegin','<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none">'+(logos[k]||'<path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="'+icons[k]+'"/>')+'</svg>')})
const dest=all('.destination'),sources=all('.sourceNode')
dest.forEach(d=>d.insertAdjacentHTML('beforeend','<i class="port"></i><b></b>'))
function draw(){
 const svg=$('#wires'),box=svg.getBoundingClientRect(),vertical=matchMedia('(max-width:760px)').matches
 const pt=e=>{let r=e.getBoundingClientRect();return [r.left+r.width/2-box.left,r.top+r.height/2-box.top]}
 svg.innerHTML=[...sources,...dest].map(e=>{
 const input=sources.includes(e),p=pt(e.querySelector('.port')),q=pt($(input?'.in':'.out'))
 const [[x,y],[u,v]]=input?[p,q]:[q,p],a=(x+u)/2,b=(y+v)/2
 const curve=vertical?[x,b,u,b]:[a,y,a,v],on=e.ariaPressed==='true'
 return '<path d="M'+x+' '+y+' C'+curve.join(' ')+' '+u+' '+v+'" stroke="'+(on?'#a586ff':'#46444f')+'" stroke-width="2" fill="none" '+(on?'':'stroke-dasharray="5 5"')+'/>'
 }).join('')
}
new ResizeObserver(draw).observe($('.board'));document.fonts.ready.then(draw)
function update(backup,failed=false){
 sources.forEach((e,i)=>e.ariaPressed=String(i===Number(backup)))
 $('#obs small').textContent=failed?'Disconnected':backup?'Ready':'Live input'
 $('#vod small').textContent=backup?'Playing':'Standby'
 $('#fallback').classList.toggle('show',backup)
 $('#outage').lastChild.textContent=failed?'Restore OBS':'Simulate outage'
 $('#message').textContent=failed?'OBS disconnected. Backup playlist on air.':backup?'Playing the VOD playlist.':'OBS connected. Live input on air.'
 draw()
}
$('#obs').onclick=()=>update(false);$('#vod').onclick=()=>update(true)
$('#outage').onclick=()=>{const fail=$('#obs small').textContent!=='Disconnected';update(fail,fail)}
dest.forEach(d=>d.onclick=()=>{d.ariaPressed=String(d.ariaPressed!=='true');const count=dest.filter(e=>e.ariaPressed==='true').length;$('#message').textContent=count+' of 3 destinations enabled';$('#badge').textContent=count?'● LIVE':'PREVIEW';draw()})
$('#reset').onclick=()=>{dest.forEach(e=>e.ariaPressed='true');$('#badge').textContent='● LIVE';update(false)}
if(!document.fullscreenEnabled)$('#expand').hidden=true
$('#expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('.workbench').requestFullscreen()
let elapsed=4926
function tick(){$('#clock').textContent=new Date(elapsed++*1000).toISOString().slice(11,19);$('#rate').lastChild.textContent=(6100+Math.floor(Math.random()*75)).toLocaleString('en-US')+' kbps'}
tick();setInterval(tick,1000)
all('[data-open]').forEach(b=>b.onclick=()=>$('#'+b.dataset.open).showModal())
all('dialog').forEach(d=>{d.querySelector('.close').onclick=()=>d.close();d.onclick=e=>{if(e.target===d&&e.target.getBoundingClientRect().top>e.clientY)d.close()}})
fetch('/api/site').then(r=>r.json()).then(({hosted,coffee})=>{
 if(coffee){
  const u=new URL(coffee)
  if(['buymeacoffee.com','www.buymeacoffee.com'].includes(u.hostname)&&u.protocol==='https:'&&!u.username&&!u.password){
   $('#coffee').href=u.href;$('#coffee').hidden=false
  }
 }
 if(!hosted){$('.local').hidden=false}})
if($('form'))$('form').onsubmit=async e=>{
 e.preventDefault();const submit=$('form button');submit.disabled=true
 try{const r=await fetch('/api/join',{method:'POST',headers:{'X-247':'1'},body:JSON.stringify({email:$('form input').value})});if(!r.ok)throw Error();$('form').hidden=true;$('.reply').textContent=$('.local').hidden?'You’re on the list. Thanks for joining!':'Signup saved to the local waitlist.'}
 catch{$('.reply').textContent='Could not save your email. Check the address and retry.'}finally{submit.disabled=false}
}
function estimate(){
 const [hours,rate,count]=all('#calc input').map(i=>Math.max(0,+i.value))
 const n=Math.min(5,Math.max(1,Math.round(count)))
 $('#estimate').textContent=(hours*(rate+.16)*.45).toFixed(1)+' GB of storage and '+((rate+.16)*.324*n).toFixed(2)+' TB sent over 30 days at '+n+' destinations. Includes 160 kbps audio. Allow extra for network overhead.'
}
$('#calc').oninput=estimate;estimate()

{
  const tour = document.querySelector('.signalTour')
  tour?.querySelectorAll('[data-focus]').forEach(button => {
    button.addEventListener('click', () => {
      tour.querySelector('[aria-pressed="true"]').setAttribute('aria-pressed', 'false')
      button.setAttribute('aria-pressed', 'true')
      tour.dataset.view = button.dataset.focus
      tour.querySelector('p').textContent = button.dataset.caption
    })
  })
}
