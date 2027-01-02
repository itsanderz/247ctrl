// No iframe, thumbnail, preconnect or third-party script before the click.
let stopTutorial
for(const button of document.querySelectorAll('button[data-tutorial]')){
 const id=button.dataset.tutorial
 if(!/^[\w-]{11}$/.test(id))continue
 const panel=button.closest('.setupFilm')
 const hint=panel.querySelector('small')
 const label=button.textContent
 const close=()=>{
  if(stopTutorial===close)stopTutorial=undefined
  panel.querySelector('iframe')?.remove()
  panel.querySelector('a')?.remove()
  button.textContent=label
  button.setAttribute('aria-expanded','false')
  hint.hidden=false
 }
 button.onclick=()=>{
  if(panel.querySelector('iframe'))return close()
  stopTutorial?.()
  stopTutorial=close
  const player=document.createElement('iframe')
  player.title=button.textContent
  player.allow='autoplay; encrypted-media; picture-in-picture; fullscreen'
  player.referrerPolicy='strict-origin-when-cross-origin'
  player.src='https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&playsinline=1'
  button.textContent='Close video'
  button.setAttribute('aria-expanded','true')
  hint.hidden=true
  const link=document.createElement('a')
  link.href='https://www.youtube.com/watch?v='+id
  link.target='_blank'
  link.rel='noopener noreferrer'
  link.textContent='Open on YouTube ↗'
  panel.append(player,link)
 }
 const dialog=panel.closest('dialog')
 if(dialog){
  dialog.addEventListener('close',close)
  document.getElementById('computerOS').addEventListener('change',close)
 }
}
