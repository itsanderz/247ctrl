'use strict'
const $=id=>document.getElementById(id)
window.addEventListener('pagehide',()=>{document.getElementById('token').value='';document.getElementById('password').value=''})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
const api='https://api.hetzner.cloud/v1'
const name='stream-247'
const token=$('token'),price=$('price'),submit=$('launch'),confirmCost=$('confirm'),pw=$('password')
const statusText=s=>{$('feedback').textContent=s}
let rates=null,revision=0,debounce,busy=false,quoted=false
function randomPassword(){
 const bytes=crypto.getRandomValues(new Uint8Array(24))
 return btoa(String.fromCharCode(...bytes)).replaceAll('/','_').replaceAll('+','-')
}
async function request(path,key,body){
 const options={method:body?'POST':'GET',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',
  headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(body?60000:15000)}
 if(body){options.headers['Content-Type']='application/json';options.body=JSON.stringify(body)}
 const res=await fetch(api+path,options)
 if(!res.ok){
  const messages={401:'Hetzner rejected the token.',403:'Check project permissions and token access.',409:'A request is already running. Check the Console.',422:'Check project limits, server availability and the server name.',429:'Too many requests. Wait before trying again.'}
  throw Error(messages[res.status]||'Hetzner returned HTTP '+res.status+'. Check your project.')
 }
 return res.json()
}
function updateButton(){submit.disabled=busy||!quoted||!confirmCost.checked}
function quote(){
 quoted=false;confirmCost.checked=false;updateButton()
 if(!rates)return
 const get=(items,k,v)=>items.find(item=>item[k]===v)?.prices.find(p=>p.location===$('region').value)
 const server=get(rates.server_types,'name',$('plan').value)
 const ip=get(rates.primary_ips,'type','ipv4')
 if(!server||!ip){price.textContent='No price for that location. Choose another region or plan.';return}
 const monthly=Number(server.price_monthly.gross)+Number(ip.price_monthly.gross)
 const hourly=Number(server.price_hourly.gross)+Number(ip.price_hourly.gross)
 if(!Number.isFinite(monthly+hourly)||monthly<=0||hourly<=0)throw Error('No valid pricing available.')
 price.textContent=rates.currency+' '+monthly.toFixed(2)+' / month maximum · '+hourly.toFixed(5)+' / hour including IPv4. Traffic overage extra.'
 quoted=true;updateButton()
}
token.oninput=()=>{
 clearTimeout(debounce)
 const version=++revision
 rates=null;quote();statusText('')
 const key=token.value.trim()
 price.textContent='Enter a complete project token to load pricing.'
 if(!/^[A-Za-z0-9_-]{64}$/.test(key))return
 price.textContent='Checking account prices…'
 debounce=setTimeout(async()=>{
  try{
   const data=await request('/pricing',key)
   if(version===revision){rates=data.pricing;quote()}
  }catch{if(version===revision)price.textContent='Unable to load prices. Check the token and network, then paste it again.'}
 },400)
}
$('region').onchange=$('plan').onchange=quote
confirmCost.onchange=updateButton
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(pw.value);$('copy').textContent='Copied'}
 catch{pw.type='text';pw.select();$('copy').textContent='Select & copy'}
}
async function watch(ip,existing){
 if(!/^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip)||ip.split('.').some(n=>Number(n)>255))throw Error('Find the server IPv4 in Hetzner Console.')
 const host='https://'+ip
 $('deploy').hidden=true
 $('result').hidden=false
 $('dashboard').href=host+'/dashboard'
 $('dashboard').textContent='Open '+ip+' ↗'
 if(existing){
  statusText('Found an existing stream-247 server. No new server was requested. Use its original password, not the newly generated one.')
  return
 }
 statusText('Server created. You can turn off your computer now. Installation and HTTPS setup continue on Hetzner. Allow several minutes.')
 for(let i=0;i<60;i++){
  await new Promise(resolve=>setTimeout(resolve,15000))
  try{
   const r=await fetch(host+'/_ready',{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)})
   if(r.ok&&(await r.json()).ready===true){statusText('247 is ready. Open the dashboard and add your first video.');return}
  }catch{}
 }
 statusText('Setup is taking longer than expected. Check stream-247 in Hetzner Console. The server is billable even if setup failed.')
}
$('deploy').onsubmit=async event=>{
 event.preventDefault()
 if(!installerReady||!quoted||busy||!confirmCost.checked)return
 busy=true;updateButton()
 const digestInput=new TextEncoder().encode('247:'+pw.value)
 pw.value=''
 const key=token.value.trim(),location=$('region').value,server_type=$('plan').value
 token.value=''
 for(const x of [token,$('region'),$('plan'),confirmCost])x.disabled=true
 let sent=false
 try{
  statusText('Checking for a previous deployment…')
  const {servers}=await request('/servers?name='+name,key)
  if(servers.length){
   const prior=servers[0]
   if(prior.name!==name||prior.labels?.['app']!=='stream247')throw Error('The name stream-247 is taken. Use a dedicated project.')
   await watch(prior.public_net.ipv4.ip,true);return
  }
  const hash=await crypto.subtle.digest('SHA-256',digestInput)
  digestInput.fill(0)
  const digest=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
  const user_data=cloudInit.replace('__DIGEST__',digest)
  if(!cloudInit.includes('__DIGEST__')||new TextEncoder().encode(user_data).length>32768)throw Error('Invalid installer package.')
  sent=true
  statusText('Requesting one server. Keep this tab open until Hetzner confirms creation.')
  const {server}=await request('/servers',key,{name,location,server_type,image:'ubuntu-24.04',labels:{app:'stream247'},public_net:{enable_ipv4:true,enable_ipv6:true},user_data})
  await watch(server.public_net.ipv4.ip,false)
 }catch(e){
  statusText(e.message+(sent?' Check Hetzner Console for stream-247 before retrying. This page will not resubmit automatically.':' Reload to start over.'))
 }finally{digestInput.fill(0)}
}
if(!installerReady){
 token.disabled=submit.disabled=true
 $('deploy').hidden=true
 $('hetzner-installer').hidden=true
}else if(!window.isSecureContext||!crypto.subtle||location.protocol==='file:'){
 token.disabled=true;statusText('Open this page from the 247 dashboard or a trusted HTTPS site.')
}else pw.value=randomPassword()
