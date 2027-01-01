// Email links carry a secret in the fragment. Opening a link never changes a subscription.
;(()=>{
 const get=id=>document.getElementById(id)
 const signup=get('newsForm'),form=signup||get('manageNews'),status=get('newsStatus')
 let action='subscribe',token
 function manage(fragment){
  const match=/^#(confirm|leave)\/([a-f0-9]{32}\.[a-f0-9]{64})$/.exec(fragment)
  if(!match)return
  ;[,action,token]=match
  status.textContent=''
  get('leaveLink').hidden=true
  get('newsIntro').hidden=false
  const leave=action==='leave'
  get('newsTitle').textContent=leave?'Unsubscribe from 247ctrl':'One last step'
  get('newsIntro').textContent=leave?'This removes your newsletter subscription and any answers you shared. Your Cloud waitlist status won’t change.':'Confirm to receive occasional 247ctrl release news and streaming tips from The Absurd Company.'
  get('questions').hidden=leave
  get('newsAction').textContent=leave?'Unsubscribe':'Confirm subscription'
  form.hidden=false
 }
 if(!signup){
  manage(location.hash)
  history.replaceState(null,'',location.pathname)
 }
 const button=form.querySelector('button')
 form.onsubmit=async event=>{
  event.preventDefault()
  if(button.disabled)return
  button.disabled=true
  status.textContent=signup?'Requesting confirmation…':'Saving your choice…'
  const data={action,token}
  if(signup)data.email=form.elements.email.value.trim()
  else if(action==='confirm'&&get('questions').open)
   for(const [key,value] of new FormData(form))if(value)data[key]=value
  try{
   const response=await fetch('/api/newsletter',{method:'POST',headers:{'Content-Type':'application/json','X-247':'1'},
    body:JSON.stringify(data),signal:AbortSignal.timeout(12000)})
   if(response.status===429){status.textContent='Please wait a minute before trying again.';return}
   if(response.status===400){
    status.textContent=signup?'Check your email address and try again.':'This link is invalid or has expired. Request a new one on the homepage or contact us below.'
    return
   }
   if(!response.ok)throw Error()
   const result=await response.json()
   if(!result.ok)throw Error()
   form.reset()
   form.hidden=true
   if(signup){
    status.textContent='Check your inbox. If you’re new, use the link within 24 hours to confirm. Already subscribed? You’re all set.'
   }else{
    get('newsIntro').hidden=true
    get('newsTitle').textContent=action==='leave'?'You’re unsubscribed':'You’re subscribed'
    status.textContent=action==='leave'?'You won’t receive any more newsletters.':'Thanks for joining. You can unsubscribe from any issue.'
    if(action==='confirm'){
     get('leaveLink').href=result.leave
     get('leaveLink').hidden=false
     get('leaveLink').onclick=e=>{
      e.preventDefault()
      manage(new URL(result.leave).hash)
      button.focus()
     }
    }
   }
  }catch{
   status.textContent='We couldn’t save that request. Try again in a moment.'
  }finally{button.disabled=false}
 }
})()
