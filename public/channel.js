const byId=id=>document.getElementById(id)
const escapeHTML=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function viewer(){
 const video=document.querySelector('video'),list=[...document.querySelectorAll('button')]
 const title=document.querySelector('h1'),status=document.querySelector('[role=status]')
 let active
 function open(item){
  active=item
  list.forEach(b=>b.setAttribute('aria-pressed',String(b===item)))
  title.textContent=item.textContent
  status.textContent=''
  video.src='./'+encodeURIComponent(item.dataset.file)
  video.play().catch(()=>{status.textContent='Press play or check the MP4 is beside this page.'})
 }
 list.forEach(item=>item.onclick=()=>open(item))
 active=list[0]
 video.onended=()=>{const next=list[list.indexOf(active)+1];if(next)open(next)}
 video.onerror=()=>status.textContent='Check that the file is beside this page and your browser supports the video format.'
}
function build(){
 const files=[...byId('episodes').files]
 if(!files.length)throw Error('Choose at least one MP4.')
 if(files.some(f=>!/^.+\.mp4$/i.test(f.name)||/[\\/:?#%]/.test(f.name))||new Set(files.map(f=>f.name.toLowerCase())).size!==files.length)throw Error('Use unique MP4 filenames without special URL characters.')
 const name=escapeHTML(byId('show').value.trim()||'My channel')
 const accent=byId('tint').value
 const titles=files.map(f=>escapeHTML(f.name.slice(0,-4).replaceAll('_',' ')))
 const cards=files.map((f,i)=>'<button aria-pressed="'+(i===0)+'" data-file="'+escapeHTML(f.name)+'">'+titles[i]+'</button>').join('')
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>'+name+'</title><style>body{background:#0c0c11;color:#fff;font:17px system-ui;margin:4vw auto;padding:0 5vw;max-width:1140px;overflow-wrap:anywhere}header{font-size:24px;letter-spacing:-1px;font-weight:850;border-left:5px solid '+accent+';padding-left:12px}video{margin-top:30px;width:100%;aspect-ratio:16/9;max-height:62vh;background:black;border-radius:16px}h1{letter-spacing:-.04em}nav{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px}button{background:#191920;color:white;border:2px solid transparent;border-radius:14px;text-align:left;padding:26px 16px;font:inherit;cursor:pointer;overflow-wrap:anywhere}button:hover,button[aria-pressed=true]{border-color:'+accent+'}a{color:#ddd}</style><header>'+name+'</header><video controls playsinline preload="metadata" src="./'+escapeHTML(encodeURIComponent(files[0].name))+'"></video><h1>'+titles[0]+'</h1><p role="status"></p><nav aria-label="Episodes">'+cards+'</nav>'+(byId('credit').checked?'<p><a href="https://github.com/itsanderz/247ctrl">Made with 247ctrl</a></p>':'')+'<script>('+viewer.toString()+')()</script></html>'
}
byId('episodes').onchange=()=>{byId('selection').textContent=Array.from(byId('episodes').files,f=>f.name).join(' · ')}
byId('channel').onsubmit=e=>{
 e.preventDefault()
 try{
  const html=build()
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([html],{type:'text/html'}))
  a.download='index.html'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
  byId('result').textContent='Place index.html beside the selected MP4s and open it to preview. Publish only this folder.'
 }catch(err){byId('result').textContent=err.message}
}
