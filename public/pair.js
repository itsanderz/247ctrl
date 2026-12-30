const $=id=>document.getElementById(id)
function deviceLabel(){
 const ua=navigator.userAgent||''
 if(/iPhone/i.test(ua))return 'iPhone Remote'
 if(/iPad/i.test(ua))return 'iPad Remote'
 if(/Android/i.test(ua))return 'Android Remote'
 if(/Mac/i.test(ua))return 'Mac Remote'
 return 'Mobile Remote'
}
async function post(url,body){
 const r=await fetch(url,{method:'POST',headers:{'X-247':'1','Content-Type':'application/json'},body:JSON.stringify(body||{})})
 const d=await r.json()
 if(!r.ok)throw Error(d.error||'Pairing failed')
 return d
}
async function waitForApproval(approvalId,code){
 $('pTitle').textContent='Confirm on Mission Control'
 $('pSub').textContent='Stream-Safe Mode is on. Click Approve on your host computer to finish pairing.'
 $('pCode').hidden=false
 $('pCode').textContent=code.slice(0,3)+' '+code.slice(3)
 for(let i=0;i<90;i++){
  await new Promise(r=>setTimeout(r,2000))
  const res=await post('/api/remote/poll',{approvalId})
  if(res.status==='approved'){location.replace('/remote');return}
  if(res.status==='denied'||res.status==='expired'){
   $('pTitle').textContent='Pairing not approved'
   $('pSub').textContent='Request was '+res.status+'. Scan a fresh QR code to retry.'
   $('pCode').hidden=true;$('codeForm').hidden=false
   return
  }
 }
}
async function claim(payload){
 try{
  const res=await post('/api/remote/claim',{...payload,label:deviceLabel()})
  if(res.status==='approved'){location.replace('/remote');return}
  if(res.status==='pending'){await waitForApproval(res.approvalId,res.code);return}
 }catch(e){
  $('pTitle').textContent='Enter 6-digit code'
  $('pSub').textContent=e.message
  $('codeForm').hidden=false
 }
}
// Read pairing secret strictly from URL fragment (#t=...) and scrub immediately from history.
const hash=new URLSearchParams(location.hash.replace(/^#/,''))
const query=new URLSearchParams(location.search)
const token=hash.get('t')||query.get('t')||''
if(location.hash||location.search)history.replaceState(null,'','/remote/pair')
if(token)claim({token})
else{
 $('pTitle').textContent='Pair Pocket Remote'
 $('pSub').textContent='Enter the 6-digit pairing code shown in Mission Control.'
 $('codeForm').hidden=false
}
$('codeForm').onsubmit=e=>{
 e.preventDefault()
 claim({code:$('codeInput').value.trim()})
}
