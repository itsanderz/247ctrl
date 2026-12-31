'use strict'
;(()=>{
 const grid=document.getElementById('providerGrid')
 const disc=document.getElementById('affiliateBanner')
 const copyOneLine=document.getElementById('copyOneLineBtn')
 const oneLineEl=document.getElementById('oneLineText')
 if(!grid)return
 const status=document.getElementById('providerStatus')
 async function copyText(text,btn){
  btn.disabled=true
  const prev=btn.textContent
  try{
   await navigator.clipboard.writeText(text)
   btn.textContent='Copied'
  }catch{
   document.getElementById('manual').open=true
   oneLineEl.scrollIntoView({block:'center'})
   const range=document.createRange()
   range.selectNodeContents(oneLineEl)
   window.getSelection().removeAllRanges()
   window.getSelection().addRange(range)
   btn.textContent='Copy manually'
  }finally{setTimeout(()=>{btn.disabled=false;btn.textContent=prev},2400)}
 }
 if(copyOneLine&&oneLineEl){
  copyOneLine.onclick=()=>copyText(oneLineEl.textContent.trim(),copyOneLine)
 }

 function render(providers){
  grid.replaceChildren()
  let hasAffiliate=false
  for(const p of providers){
   if(p.deployType==='builtin')continue
   if(p.isAffiliate)hasAffiliate=true
   const card=document.createElement('article')
   card.className='provCard'

   const top=document.createElement('div');top.className='provTop'
   const h3=document.createElement('h3');h3.textContent=p.name
   const badge=document.createElement('span');badge.className='provBadge';badge.textContent=p.badge
   top.append(h3,badge)

   const desc=document.createElement('p');desc.textContent=p.summary

   const acts=document.createElement('div');acts.className='provActions'
   const a=document.createElement('a')
   a.className='button'
   a.href=p.deployUrl
   if(/^https:\/\//.test(p.deployUrl)){
    a.target='_blank'
    a.rel=p.isAffiliate?'noopener noreferrer sponsored':'noopener noreferrer'
   }
   a.textContent=p.cta+(a.target?' ↗':' →')
   acts.append(a)

   if(p.installCmd&&!document.getElementById('manual').hidden){
    const cmd=document.createElement('a');cmd.href='#manual';cmd.textContent='Install command'
    cmd.onclick=()=>{document.getElementById('manual').open=true}
    acts.append(cmd)
   }
   card.append(top,desc,acts)
   if(p.isAffiliate&&p.disclosure){
    const tag=document.createElement('small');tag.className='provAffNote';tag.textContent=p.disclosure
    card.append(tag)
   }
   grid.append(card)
  }
  if(disc)disc.hidden=!hasAffiliate
 }

 fetch('/api/providers').then(r=>r.ok?r.json():null).then(d=>{
  if(!d?.providers?.length)throw Error()
  render(d.providers)
  status.hidden=true
  if(d?.oneLineInstall&&oneLineEl)oneLineEl.textContent=d.oneLineInstall
 }).catch(()=>{status.textContent='Couldn’t load the host list. Reload this page to try again.'})
})()
