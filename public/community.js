const $=s=>document.querySelector(s)
const form=$('#report'),send=$('button'),topic=form.elements.kind
const prompts={Feedback:'What worked well? Where did you get stuck?',Idea:'What would you like to do, and how do you do it today?',Bug:'What did you do? What happened instead? Include your device and setup.',Sponsorship:'What would you like to support? Add an email if you’d like a reply.'}
topic.onchange=()=>{form.elements.message.placeholder=prompts[topic.value]}
topic.onchange()
$('#support').onclick=()=>{topic.value='Sponsorship';topic.onchange();form.elements.message.focus()}
fetch('/api/site').then(r=>r.json()).then(({hosted,community,sponsor,repo})=>{
 $('#where').textContent=hosted?'Your message goes privately to this site’s team. No GitHub account needed.':'Saved only on this installation. Project maintainers won’t receive it.'
 if(!hosted){
  send.textContent='Save locally'
  if(community){$('#external').href=community;$('#external').hidden=false}
 }
 if(repo){$('#repo').href=repo;$('#repo').textContent='Contribute on GitHub ↗'}
 if(sponsor){$('#support').href=sponsor;$('#support').onclick=null;$('#support').textContent='Become a sponsor ↗'}
 form.onsubmit=async e=>{
  e.preventDefault()
  send.disabled=true
  try{
   const r=await fetch('/api/feedback',{method:'POST',headers:{'X-247':'1'},body:JSON.stringify(Object.fromEntries(new FormData(form)))})
   const d=await r.json()
   if(!r.ok){$('#receipt').textContent=d.error||'Could not save feedback.';return}
   $('#receipt').textContent=(hosted?'Received. Reference ':'Saved locally. Reference ')+d.id
   form.reset();topic.onchange()
  }catch{$('#receipt').textContent='Could not confirm delivery. Keep a copy and try again later.'}
  finally{send.disabled=false}
 }
 send.disabled=false
}).catch(()=>{$('#where').textContent='Inbox unavailable. Please reload.'})
for(const section of ['changes','roadmap'])fetch('/'+section).then(r=>r.text()).then(text=>{
 let list
 for(const line of text.split('\n')){
  if(line.startsWith('##')){
   const h=document.createElement('h3')
   h.textContent=line.replace(/^#+ /,'')
   list=document.createElement('ul')
   $('#'+section).append(h,list)
  }else if(line.startsWith('- ')&&list){
   const li=document.createElement('li');li.textContent=line.slice(2);list.append(li)
  }
 }
})
