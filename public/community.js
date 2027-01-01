const $=s=>document.querySelector(s)
const form=$('#report'),send=form.querySelector('button[type="submit"], button.primary'),topic=form.elements.kind
const prompts={
 Feedback:'What worked well? Where did you get stuck?',
 Idea:'What would you like to do, and how do you do it today?',
 Bug:'What happened right before the issue or stream drop? Which device and streaming service were you using?',
 Sponsorship:'What would you like to support? Add an email if you’d like a reply.'
}
topic.onchange=()=>{form.elements.message.placeholder=prompts[topic.value]}
topic.onchange()
$('#support').onclick=()=>{topic.value='Sponsorship';topic.onchange();form.elements.message.focus()}

function receipt(text,state){
 const result=$('#receipt')
 result.dataset.state=state
 result.textContent=text
}
let isHosted=true
fetch('/api/site').then(r=>r.json()).then(({hosted,community,coffee,twitchSupport,sponsor,repo})=>{
 isHosted=Boolean(hosted)
 $('#where').textContent=hosted?'Your message goes privately to this site’s team. No GitHub account needed.':'This saves your message on this computer. Use the GitHub links below to post publicly.'
 if(!hosted){
  send.textContent='Save locally'
  if($('#diagWrap'))$('#diagWrap').hidden=false
  if($('#copyDiagBtn'))$('#copyDiagBtn').hidden=false
  if(community){$('#external').href=community;$('#external').hidden=false}
 }
 if(repo){$('#repo').href=repo;$('#repo').textContent='Contribute on GitHub ↗'}
 if(coffee&&$('#coffeeLink'))$('#coffeeLink').href=coffee
 if(twitchSupport&&$('#twitchLink'))$('#twitchLink').href=twitchSupport
 if(sponsor){$('#support').href=sponsor;$('#support').onclick=null;$('#support').textContent='Become a sponsor ↗'}

 $('#copyDiagBtn')?.addEventListener('click',async()=>{
  try{
   const r=await fetch('/api/crash-report')
   if(!r.ok)throw Error()
   const d=await r.json()
   await navigator.clipboard.writeText(JSON.stringify(d,null,2))
   receipt('Diagnostics copied. Review them before sharing.','success')
  }catch{receipt('Couldn’t copy diagnostics. Check your clipboard permissions and try again.','error')}
 })

 form.onsubmit=async e=>{
  e.preventDefault()
  send.disabled=true
  receipt(hosted?'Sending your feedback…':'Saving your message…','pending')
  try{
   const payload=Object.fromEntries(new FormData(form))
   if(!isHosted&&$('#attachDiag')?.checked){
    try{
     const r=await fetch('/api/crash-report')
     if(r.ok){
      const b=await r.json()
      const tag=`\n\n[Sanitized Diagnostics] v${b.version} · ${b.runtime.platform}/${b.runtime.arch} · Node ${b.runtime.node} · mode=${b.diagnostics.mode} · ffmpeg=${b.diagnostics.ready}`
      payload.message=(String(payload.message||'')+tag).slice(0,1500)
     }
    }catch{}
   }
   const r=await fetch('/api/feedback',{method:'POST',headers:{'X-247':'1'},body:JSON.stringify(payload)})
   const d=await r.json()
   if(!r.ok){receipt(d.error||'We couldn’t save your message. Please try again.','error');return}
   receipt((hosted?'Thanks for your feedback. Your reference is ':'Saved on this computer. Your reference is ')+d.id+'.','success')
   form.reset();topic.onchange()
  }catch{receipt('We couldn’t confirm delivery. Keep a copy and try again later.','error')}
  finally{send.disabled=false}
 }
 send.disabled=false
}).catch(()=>{$('#where').textContent='Inbox unavailable. Please reload.'})

function appendInlineMarkdown(el,text){
 const tokens=text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g)
 for(const tok of tokens){
  if(!tok)continue
  if(tok.startsWith('**')&&tok.endsWith('**')){const b=document.createElement('strong');b.style.color='#f3efff';b.textContent=tok.slice(2,-2);el.append(b)}
  else if(tok.startsWith('`')&&tok.endsWith('`')){const c=document.createElement('code');c.textContent=tok.slice(1,-1);el.append(c)}
  else if(tok.startsWith('*')&&tok.endsWith('*')){const em=document.createElement('em');em.textContent=tok.slice(1,-1);el.append(em)}
  else el.append(document.createTextNode(tok))
 }
}
function renderMarkdownInto(endpoint,containerId){
 fetch(endpoint).then(r=>r.ok?r.text():'').then(text=>{
  if(!text)return
  let list
  const target=$('#'+containerId)
  if(!target)return
  let first=true
  for(const line of text.split('\n')){
   if(line.startsWith('## ')){
    const group=document.createElement('details')
    group.open=first
    first=false
    const h=document.createElement('summary')
    h.textContent=line.replace(/^#+ /,'')
    list=document.createElement('ul')
    group.append(h,list)
    target.append(group)
   }else if(line.startsWith('- ')&&list){
    const li=document.createElement('li')
    appendInlineMarkdown(li,line.slice(2))
    list.append(li)
   }
  }
 }).catch(()=>{})
}
renderMarkdownInto('/known-issues','known-bugs')
renderMarkdownInto('/changes','changes')
renderMarkdownInto('/roadmap','roadmap')
