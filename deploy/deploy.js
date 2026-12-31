'use strict'
const $=id=>document.getElementById(id)
window.addEventListener('pagehide',()=>{clearSecrets();clearTimeout(poll)})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
const api='https://api.hetzner.cloud/v1'
const name='stream-247'
const token=$('token'),price=$('price'),submit=$('launch'),confirmCost=$('confirm'),pw=$('password')
const statusText=s=>{$('feedback').textContent=s}
function randomPassword(){
 const bytes=crypto.getRandomValues(new Uint8Array(24))
 return btoa(String.fromCharCode(...bytes)).replaceAll('/','_').replaceAll('+','-')
}
async function request(path,key,body){
 const options={method:body?'POST':'GET',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',
  headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(body?60000:15000)}
 if(body){options.headers['Content-Type']='application/json';options.body=JSON.stringify(body)}
 const res=await fetch(api+path,options).catch(()=>{throw Error('Couldn’t reach Hetzner. Check your connection.')})
 if(!res.ok){
  const messages={401:'Hetzner rejected the token.',403:'Check project permissions and token access.',409:'A request is already running. Check the Console.',422:'Check project limits, server availability and the server name.',429:'Too many requests. Wait before trying again.'}
  throw Error(messages[res.status]||'Hetzner returned HTTP '+res.status+'. Check your project.')
 }
 return res.json().catch(()=>{throw Error('Hetzner returned an unreadable response. Check your project.')})
}
const standalone=document.body.dataset.standalone==='true'
const available=typeof installerReady!=='undefined'&&installerReady
const secure=available&&window.isSecureContext&&crypto.subtle&&location.protocol!=='file:'
const check=$('check'),project=$('project'),review=$('deploy')
let checking=null,busy=false,rates,projectKey='',quoted='',lookupOnly=false,poll,attempts=0
function step(n){
 $('requestTitle').hidden=true
 project.hidden=n!==1
 review.hidden=n!==2
 $('result').hidden=n!==3
 for(let i=1;i<=3;i++){
  const item=$('step'+i)
  if(i===n)item.setAttribute('aria-current','step')
  else item.removeAttribute('aria-current')
 }
 const title=$(['','connectTitle','reviewTitle','resultTitle'][n])
 title.focus({preventScroll:true})
 window.scrollTo(0,0)
}
function mask(){
 pw.type='password'
 $('reveal').textContent='Show'
}
function clearSecrets(){
 token.value=pw.value=projectKey=quoted=''
 rates=null
 confirmCost.checked=false
 mask()
}
function route(){
 const guided=available&&(standalone||location.hash==='#hetzner-installer')
 $('choices').hidden=guided
 $('hetzner-installer').hidden=!guided
 if(!guided&&checking){checking=null;resetProject()}
 if(!guided&&!busy&&!review.hidden)resetProject()
 if(!guided&&!busy)token.value=''
 if(!standalone&&!guided&&['#providers','#manual'].includes(location.hash)){
  const details=$(location.hash.slice(1))
  details.open=true
  details.scrollIntoView()
 }else{
  if(!guided&&location.hash==='#choices')$('choose').focus()
  window.scrollTo(0,0)
 }
}
function updateButton(){
 submit.disabled=busy||!quoted||!confirmCost.checked
}
function lock(state){
 busy=state
 for(const x of [token,check,$('region'),$('plan'),$('change'),confirmCost,$('copy'),$('reveal')])x.disabled=state||!secure
 updateButton()
}
function resetProject(message=''){
 clearSecrets()
 statusText(message)
 check.textContent=lookupOnly?'Find existing server':'Check project →'
 lock(false)
 step(1)
}
function selection(){return $('plan').value+'@'+$('region').value}
function quote(){
 quoted='';confirmCost.checked=false;updateButton()
 const get=(items,k,v)=>items.find(item=>item[k]===v)?.prices?.find(p=>p.location===$('region').value)
 const server=get(rates.server_types,'name',$('plan').value)
 const ip=get(rates.primary_ips,'type','ipv4')
 if(!server||!ip){price.textContent='No price for that location. Choose another region or plan.';return}
 const total=unit=>{
  const values=[server,ip].map(p=>Number(p[unit]?.gross))
  if(!values.every(v=>Number.isFinite(v)&&v>0))throw Error('Hetzner returned incomplete prices. Check the project again.')
  return values[0]+values[1]
 }
 const monthly=total('price_monthly'),hourly=total('price_hourly')
 price.textContent=rates.currency+' '+monthly.toFixed(2)+' / month maximum · '+hourly.toFixed(5)+' / hour including IPv4. Traffic overage extra.'
 quoted=selection();updateButton()
}
async function findServer(key){
 const {servers}=await request('/servers?name='+name,key)
 if(!Array.isArray(servers))throw Error('Could not verify the project. Check again.')
 if(!servers.length)return null
 const [prior]=servers
 if(servers.length!==1||prior?.name!==name||prior.labels?.app!=='stream247')throw Error('The name stream-247 is taken. Choose a dedicated project.')
 return prior
}
project.onsubmit=async event=>{
 event.preventDefault()
 if(!secure||busy||project.hidden)return
 const key=token.value.trim()
 if(!/^[A-Za-z0-9_-]{64}$/.test(key)){
  statusText('Paste the full 64-character API token from Hetzner Console.')
  token.focus();return
 }
 clearSecrets()
 lock(true)
 const lookup={}
 checking=lookup
 statusText('Looking for stream-247…')
 try{
  const prior=await findServer(key)
  if(checking!==lookup)return
  if(prior){watch(prior,true);return}
  if(lookupOnly)throw Error('No server found yet. Verify the original project in Hetzner Console before starting over.')
  statusText('Checking account prices…')
  const data=await request('/pricing',key)
  if(checking!==lookup)return
  rates=data?.pricing
  if(!rates?.currency||!Array.isArray(rates.server_types)||!rates.server_types.length||!Array.isArray(rates.primary_ips)||!rates.primary_ips.length)
   throw Error('Hetzner returned incomplete prices. Check the project again.')
  projectKey=key
  quote()
  pw.value=randomPassword()
  $('save').textContent='Save this password now. You’ll need it to sign in and can’t recover it here.'
  statusText('')
  lock(false)
  step(2)
 }catch(e){if(checking===lookup)resetProject(e.message)}
 finally{if(checking===lookup)checking=null}
}
$('change').onclick=()=>resetProject()
$('region').onchange=$('plan').onchange=()=>{
 if(!busy&&rates)try{quote()}catch(e){resetProject(e.message)}
}
confirmCost.onchange=updateButton
$('reveal').onclick=()=>{
 if(pw.type==='text')mask()
 else{pw.type='text';$('reveal').textContent='Hide';pw.select()}
}
pw.onblur=event=>{if(event.relatedTarget!==$('reveal'))mask()}
window.addEventListener('blur',mask)
$('copy').onclick=async()=>{
 mask()
 try{await navigator.clipboard.writeText(pw.value);$('save').textContent='Password copied. Save it with username 247 before continuing.'}
 catch{$('save').textContent='Clipboard access is blocked. Select Show to copy the password manually.'}
}
function watch(server,existing){
 const ip=server?.public_net?.ipv4?.ip
 if(typeof ip!=='string'||!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip)||ip.split('.').some(n=>Number(n)>255))
  throw Error('Find the server IPv4 in Hetzner Console.')
 const host='https://'+ip
 clearSecrets()
 $('address').textContent=host+'/dashboard'
 $('account').textContent=existing?'Found stream-247. No new server was requested. Sign in with username 247 and your original password.':'Server created. Sign in with username 247 and the password you saved.'
 step(3)
 const retry=$('retry')
 async function probe(){
  clearTimeout(poll)
  const manual=document.activeElement===retry
  retry.disabled=true
  statusText('Checking HTTPS… Installation can take several minutes. Billing continues until you delete the server.')
  try{
   const r=await fetch(host+'/_ready',{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(5000)})
   if(r.ok&&(await r.json()).ready===true){
    $('resultTitle').textContent='Your dashboard is ready'
    $('dashboard').href=host+'/dashboard'
    $('ready').hidden=false
    retry.hidden=true
    statusText('HTTPS verified.')
    if(manual)$('dashboard').focus()
    return
   }
  }catch{}
  retry.hidden=retry.disabled=false
  if(++attempts<60){
   statusText('Waiting for HTTPS. Checking again in 15 seconds. Billing continues even if setup fails.')
   poll=setTimeout(probe,15000)
  }else statusText('Still waiting for HTTPS. Check stream-247 in Hetzner Console. Billing continues even if setup failed.')
 }
 retry.onclick=probe
 probe()
}
review.onsubmit=async event=>{
 event.preventDefault()
 if(!secure||busy||review.hidden||!projectKey||!pw.value||quoted!==selection()||!confirmCost.checked)return
 lock(true)
 const digestInput=new TextEncoder().encode('247:'+pw.value)
 const key=projectKey,location=$('region').value,server_type=$('plan').value
 clearSecrets()
 review.hidden=true
 $('requestTitle').hidden=false
 $('requestTitle').focus()
 window.scrollTo(0,0)
 let sent=false
 try{
  statusText('Checking for a previous deployment…')
  const prior=await findServer(key)
  if(prior){watch(prior,true);return}
  const hash=await crypto.subtle.digest('SHA-256',digestInput)
  digestInput.fill(0)
  const digest=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
  const user_data=cloudInit.replace('__DIGEST__',digest)
  if(!cloudInit.includes('__DIGEST__')||new TextEncoder().encode(user_data).length>=32768)throw Error('Invalid installer package.')
  sent=true
  statusText('Requesting one server. Keep this tab open until Hetzner confirms creation.')
  const {server}=await request('/servers',key,{name,location,server_type,image:'ubuntu-24.04',labels:{app:'stream247'},public_net:{enable_ipv4:true,enable_ipv6:true},user_data})
  watch(server,false)
 }catch(e){
  if(!sent){resetProject(e.message+' Check the project again and save the new password.');return}
  lookupOnly=true
  $('requestTitle').textContent='Check your server status'
  $('recovery').hidden=false
  statusText(e.message+' Check for stream-247 before starting over. No automatic retries. Keep the password you saved.')
 }finally{digestInput.fill(0)}
}
$('find').onclick=()=>{
 $('recovery').hidden=true
 resetProject('Paste a token from the same project. This check cannot create a server.')
}
if(!standalone)$('guided').hidden=!available
$('buildNotice').hidden=available
if(!standalone)$('manual').hidden=!available
if(!secure){
 token.disabled=submit.disabled=true
 review.hidden=true
 statusText('Open this page from the local 247 dashboard or a trusted HTTPS site.')
}else lock(false)
window.addEventListener('hashchange',route)
route()
