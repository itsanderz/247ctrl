const button=document.querySelector('#action')
const $=id=>document.getElementById(id)
const clock=hour=>new Date(2020,0,1,hour).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})
for(let i=0;i<24;i++)$('hour').add(new Option(clock(i)+' – '+clock(i+1),String(i)))
const save=()=>window.desktop.update('preferences',{mode:$('mode').value,hour:Number($('hour').value)})
$('mode').onchange=save
$('hour').onchange=save
$('reload').onclick=()=>window.desktop.update('reload')
$('check').onclick=()=>window.desktop.update('check')
$('install').onclick=()=>window.desktop.update('install')
button.onclick=()=>window.desktop.run()
document.querySelector('#help').onclick=()=>window.desktop.help()
window.desktop.listen(state=>{
 for(const name of ['step','heading','message','media','service','action','updates']){
  document.getElementById(name).textContent=state[name]
 }
 button.disabled=state.busy
 $('reload').hidden=!state.patchReady||!state.managed
 $('version').textContent='247ctrl '+state.version
 for(const key of ['notice','recovered']){
  $(key).hidden=!state[key]
  $(key).textContent=state[key]
 }
 $('updateSettings').hidden=!state.signed||!state.preferences
 if(state.preferences){
  const {mode,hour}=state.preferences
  $('mode').value=mode
  $('hour').value=String(hour)
  $('schedule').hidden=mode!=='window'
  $('check').hidden=!!state.pending
  $('check').disabled=state.checking
  $('install').hidden=!state.pending||!state.managed||state.switching
  $('explain').textContent=state.switching?'Updates will wait until your selected library opens.':state.managed?{
   auto:'We’ll download updates in the background and install when you quit. Closing the dashboard keeps playback running.',
   window:'Close both app windows to let 247ctrl restart during this hour. If your channel is busy or a show starts soon, the update waits.',
   manual:'Check here to download an available update. You decide when to restart.'
  }[mode]:'To update the desktop app, open it using its own playback service. The connected service updates separately.'
 }
})
