'use strict'
;(()=>{
 const grid=document.getElementById('providerGrid')
 const disc=document.getElementById('affiliateBanner')
 const copyOneLine=document.getElementById('copyOneLineBtn')
 const oneLineEl=document.getElementById('oneLineText')
 if(!grid)return
 document.querySelector('.universalCmd').hidden=!installerReady
 document.getElementById('buildNotice').hidden=installerReady

 const COPY_LABEL='Copy 1-line install'
 async function copyText(text,btn){
  try{
   await navigator.clipboard.writeText(text)
   const prev=btn.textContent
   btn.textContent='Copied'
   setTimeout(()=>{btn.textContent=prev},1800)
  }catch{}
 }
 if(copyOneLine&&oneLineEl){
  copyOneLine.onclick=()=>copyText(oneLineEl.textContent.trim(),copyOneLine)
 }

 function render(providers){
  grid.replaceChildren()
  let hasAffiliate=false
  for(const p of providers){
   if(p.deployType==='builtin'&&!installerReady)continue
   if(p.isAffiliate)hasAffiliate=true
   const card=document.createElement('article')
   card.className='provCard'+(p.id==='railway'||p.id==='hetzner'?' featured':'')

   const top=document.createElement('div');top.className='provTop'
   const h3=document.createElement('h3');h3.textContent=p.name
   const badge=document.createElement('span');badge.className='provBadge';badge.textContent=p.badge
   top.append(h3,badge)

   const hl=document.createElement('div');hl.className='provHighlight';hl.textContent=p.id==='hetzner'?'See your account price before deploying':p.highlight
   const desc=document.createElement('p');desc.textContent=p.id==='hetzner'?'Create a dedicated server with HTTPS in your Hetzner account.':p.summary

   const acts=document.createElement('div');acts.className='provActions'
   const a=document.createElement('a')
   a.className='provBtn'+(p.deployType==='oneclick'||p.deployType==='builtin'?' primaryBtn':'')
   a.href=p.deployUrl
   if(/^https:\/\//.test(p.deployUrl)){
    a.target='_blank'
    a.rel=p.isAffiliate?'noopener noreferrer sponsored':'noopener noreferrer'
   }
   a.textContent=p.cta+(p.deployType==='builtin'?' ↓':' ↗')
   acts.append(a)

   if(p.installCmd&&installerReady){
    const cb=document.createElement('button');cb.type='button';cb.className='provBtn';cb.textContent=COPY_LABEL
    cb.onclick=()=>copyText(p.installCmd,cb)
    acts.append(cb)
   }

   card.append(top,hl,desc,acts)
   if(p.isAffiliate&&p.disclosure){
    const tag=document.createElement('small');tag.className='provAffNote';tag.textContent=p.disclosure
    card.append(tag)
   }
   grid.append(card)
  }
  if(disc)disc.hidden=!hasAffiliate
 }

 fetch('/api/providers').then(r=>r.ok?r.json():null).then(d=>{
  if(d?.providers)render(d.providers)
  if(d?.oneLineInstall&&oneLineEl)oneLineEl.textContent=d.oneLineInstall
 }).catch(()=>{})
})()
