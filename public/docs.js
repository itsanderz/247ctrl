const q=document.querySelector('#query')
const sections=[...document.querySelectorAll('main section')]
const links=[...document.querySelectorAll('#links a')]
const matches=document.querySelector('#matches')
if(!/Mac|iPhone|iPad/.test(navigator.platform))document.querySelector('kbd').textContent='Ctrl K'
function select(){
 let current=sections.filter(s=>!s.hidden&&s.getBoundingClientRect().top<=125).at(-1)
 if(innerHeight+scrollY>=document.documentElement.scrollHeight-2)current=sections.filter(s=>!s.hidden).at(-1)
 links.forEach(a=>{
  if(a.hash==='#'+current?.id)a.setAttribute('aria-current','location')
  else a.removeAttribute('aria-current')
 })
}
function search(){
 const words=q.value.toLowerCase().trim().split(/\s+/)
 let n=0
 sections.forEach((s,i)=>{
  const text=s.textContent.toLowerCase()
  links[i].hidden=s.hidden=!words.every(w=>text.includes(w))
  if(s.hidden)s.querySelector('[data-tutorial][aria-expanded="true"]')?.click()
  if(!s.hidden)n++
 })
 matches.textContent=!q.value?'':n?n+' matching '+(n===1?'guide':'guides'):'No matches. Try “Twitch” or “playlist”.'
 select()
}
q.addEventListener('input',search)
document.addEventListener('keydown',e=>{
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();q.focus();q.select()}
 if(e.key==='Escape'&&q===document.activeElement){q.value='';search()}
 if(e.key==='Enter'&&q===document.activeElement)links.find(a=>!a.hidden)?.click()
})
function reset(){q.value='';search()}
document.querySelectorAll('a[href^="#"]').forEach(a=>a.addEventListener('click',reset))
window.addEventListener('hashchange',reset)
window.addEventListener('scroll',select,{passive:true})
fetch('/api/site').then(r=>r.json()).then(s=>{if(s.hosted===false)document.querySelector('#openDash').hidden=false}).catch(()=>{})
search()
document.querySelector('#copyMcp').onclick=async()=>{
 const status=document.querySelector('#mcpStatus')
 try{
  await navigator.clipboard.writeText('node mcp.mjs --codex')
  status.textContent='Copied. Run it in your extracted 247 folder.'
 }catch{status.textContent='Run node mcp.mjs --codex in your extracted 247 folder.'}
}
