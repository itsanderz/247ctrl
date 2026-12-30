const button=document.querySelector('#action')
button.onclick=()=>window.desktop.run()
document.querySelector('#help').onclick=()=>window.desktop.help()
window.desktop.listen(state=>{
 for(const name of ['step','heading','message','media','service','action','updates']){
  document.getElementById(name).textContent=state[name]
 }
 button.disabled=state.busy
})
