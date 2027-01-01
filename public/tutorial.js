// No iframe, thumbnail, preconnect or third-party script before the click.
for(const button of document.querySelectorAll('button[data-tutorial]')){
 const id=button.dataset.tutorial
 if(!/^[\w-]{11}$/.test(id))continue
 const panel=button.closest('.setupFilm')
 const hint=panel.querySelector('small')
 const label=button.textContent
 const close=()=>{
  panel.querySelector('iframe')?.remove()
  button.textContent=label
  button.setAttribute('aria-expanded','false')
  hint.hidden=false
 }
 button.onclick=()=>{
  if(panel.querySelector('iframe'))return close()
  const player=document.createElement('iframe')
  player.title=button.textContent
  player.allow='autoplay; encrypted-media; picture-in-picture; fullscreen'
  player.referrerPolicy='strict-origin-when-cross-origin'
  player.src='https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&playsinline=1'
  button.textContent='Close video'
  button.setAttribute('aria-expanded','true')
  hint.hidden=true
  panel.append(player)
 }
 const dialog=panel.closest('dialog')
 if(dialog){
  dialog.addEventListener('close',close)
  document.getElementById('computerOS').addEventListener('change',close)
 }
}
