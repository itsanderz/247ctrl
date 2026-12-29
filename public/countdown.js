const $=id=>document.getElementById(id)
function settings(){
 return {label:$('caption').value.trim()||'Starting soon',seconds:Math.round(Math.min(180,Math.max(1,Number($('duration').value)||5))*60),color:$('accent').value}
}
// This function is also embedded in the independent, offline OBS source.
function clock(config){
 const end=Date.now()+config.seconds*1000
 const count=document.querySelector('#digits'),label=document.querySelector('#headline')
 label.textContent=config.label
 count.style.color=config.color
 function draw(){
  const left=Math.max(0,Math.ceil((end-Date.now())/1000))
  count.textContent=[Math.floor(left/60),left%60].map(n=>String(n).padStart(2,'0')).join(':')
  if(!left){label.textContent='';count.textContent='';clearInterval(id)}
 }
 const id=setInterval(draw,250)
 draw()
 return id
}
let timer
function restart(){clearInterval(timer);timer=clock(settings())}
$('creator').oninput=restart
$('restart').onclick=restart
$('creator').onsubmit=e=>{
 e.preventDefault()
 const safe=JSON.stringify(settings()).replaceAll('<','\\u003c')
 const html='<!doctype html><meta charset="utf-8"><title>247ctrl countdown</title><style>body{margin:0;height:100vh;display:grid;place-items:center;font:bold 4vw/1.1 system-ui;color:white;text-align:center;text-shadow:0 3px 24px #160629;letter-spacing:.08em}div{max-width:92vw;overflow-wrap:anywhere}strong{font-size:17vw;display:block;letter-spacing:-.05em;font-variant-numeric:tabular-nums}</style><div><span id="headline"></span><strong id="digits"></strong></div><script>('+clock.toString()+')('+safe+')</script>'
 const link=document.createElement('a')
 link.download='247ctrl-countdown.html'
 link.href=URL.createObjectURL(new Blob([html],{type:'text/html'}))
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),5000)
 $('exported').textContent='In OBS, add a Browser source, enable Local file and select 247ctrl-countdown.html.'
}
restart()
