import {randomBytes,createHmac,timingSafeEqual} from 'node:crypto'
import {join} from 'node:path'
import {chmodSync} from 'node:fs'

// Only the public website loads this module. The dashboard, Cloud waitlist
// and desktop client never open the database or send these messages.
const day=86400000
const address=value=>typeof value==='string'&&value.length<=254&&
 /^[a-z0-9_+%.-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value)
const invalid={status:400,body:{ok:false}}
const accepted={status:202,body:{ok:true}}
const busy={status:429,body:{ok:false}}
const unavailable={status:503,body:{ok:false}}
export const questions={
 platform:['YouTube','Twitch','Kick','Facebook','TikTok','My own site','Several platforms','Other','Still deciding'],
 content:['Gaming','Music','Talk shows or podcasts','Education','Sports','Events','Community programming','Mixed','Other','Still deciding'],
 viewers:['Not live yet','0–9','10–49','50–199','200–999','1,000+']
}
export function subscriptionLink(config,id,action){
 const mac=createHmac('sha256',config.key).update(action+'/'+id).digest('hex')
 return config.origin+'/newsletter#'+action+'/'+id+'.'+mac
}

export function settings(env){
 if(env.SITE_ONLY!=='1'||env.NEWSLETTER_ENABLED!=='1')return null
 const {SITE_URL,NEWSLETTER_FROM:from,NEWSLETTER_CONTACT:contact,NEWSLETTER_ADDRESS:postal,
  RESEND_API_KEY:apiKey,NEWSLETTER_KEY:key,NEWSLETTER_PRIVACY:privacy}=env
 const site=new URL(SITE_URL),notice=new URL(privacy)
 if(site.protocol!=='https:'||site.href!==site.origin+'/'||notice.protocol!=='https:'||
    notice.username||notice.password||!address(from)||!address(contact)||!apiKey||
    !/^[a-f0-9]{64}$/.test(key||'')||!postal?.trim()||/[\r\n]/.test(postal))
  throw Error('Check the hosted newsletter configuration in docs/newsletter.md.')
 return {origin:site.origin,privacy:notice.href,from,contact,postal,apiKey,key}
}

async function sendConfirmation(config,email,id){
 const confirm=subscriptionLink(config,id,'confirm'),leave=subscriptionLink(config,id,'leave')
 const text=[
  'Confirm your subscription to 247ctrl updates',
  'You requested occasional release news and streaming tips from The Absurd Company. Confirm within 24 hours. You can skip all the questions.',
  confirm,
  'If you didn’t request this email, ignore it. We remove unconfirmed requests after 24 hours.',
  'Cancel or unsubscribe at any time\n'+leave,
  'Privacy\n'+config.privacy,
  'The Absurd Company\n'+config.postal+'\n'+config.contact
 ].join('\n\n')
 const r=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',
  signal:AbortSignal.timeout(8000),
  headers:{Authorization:'Bearer '+config.apiKey,'Content-Type':'application/json'},
  body:JSON.stringify({from:'247ctrl <'+config.from+'>',to:[email],reply_to:config.contact,
   subject:'Confirm your 247ctrl subscription',text})})
 if(!r.ok||!(await r.json()).id)throw Error('Confirmation unavailable')
}

export async function openNewsletter(dir,config,{send=sendConfirmation,now=Date.now}={}){
 const {DatabaseSync}=await import('node:sqlite')
 const file=join(dir,'newsletter.sqlite')
 const db=new DatabaseSync(file)
 chmodSync(file,0o600)
 db.exec('PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS subscribers ('+
  'id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, requested INTEGER NOT NULL, confirmed INTEGER, '+
  'notice TEXT NOT NULL, platform TEXT, content TEXT, viewers TEXT) STRICT')
 const purge=()=>db.prepare('DELETE FROM subscribers WHERE (confirmed IS NULL AND requested<=?) OR confirmed<=?')
  .run(now()-day,now()-365*day)
 purge()
 const timer=setInterval(()=>{
  try{purge()}catch{console.warn('Newsletter cleanup failed. Check database access.')}
 },3600000)
 timer.unref()
 let attempts=[]
 async function handle(input){
  if(!input||typeof input!=='object'||Array.isArray(input))return invalid
  const {action,token}=input
  const only=(...allowed)=>Object.keys(input).every(k=>allowed.includes(k))
  const at=now()
  if(action==='subscribe'){
   if(!only('action','email')||!address(input.email))return invalid
   const email=input.email.toLowerCase()
   attempts=attempts.filter(t=>at-t<60000)
   if(attempts.length>=20)return busy
   attempts.push(at)
   // A repeat request must not invalidate an unexpired link or send another
   // message to someone else's inbox. Expired subscriptions start fresh.
   const id=randomBytes(16).toString('hex')
   const inserted=db.prepare(`INSERT INTO subscribers(id,email,requested,notice) VALUES(?,?,?,?)
    ON CONFLICT(email) DO UPDATE SET id=excluded.id,requested=excluded.requested,notice=excluded.notice,
     confirmed=NULL,platform=NULL,content=NULL,viewers=NULL
    WHERE (confirmed IS NULL AND requested<=?) OR confirmed<=?`).run(id,email,at,'news-v1',at-day,at-365*day)
   if(!inserted.changes)return accepted
   try{await send(config,email,id)}
   catch{
    db.prepare('DELETE FROM subscribers WHERE id=? AND confirmed IS NULL').run(id)
    return unavailable
   }
   return accepted
  }
  if(!['confirm','leave'].includes(action)||typeof token!=='string'||!(/^[a-f0-9]{32}\.[a-f0-9]{64}$/).test(token))return invalid
  const id=token.slice(0,32)
  const expected=subscriptionLink(config,id,action).split('/').at(-1)
  if(!timingSafeEqual(Buffer.from(expected),Buffer.from(token)))return invalid
  if(action==='leave'){
   if(!only('action','token'))return invalid
   db.prepare('DELETE FROM subscribers WHERE id=?').run(id)
  }else{
   if(!only('action','token',...Object.keys(questions)))return invalid
   for(const [key,values] of Object.entries(questions))
    if(key in input&&input[key]!==''&&!values.includes(input[key]))return invalid
   const changed=db.prepare('UPDATE subscribers SET confirmed=?,platform=?,content=?,viewers=? WHERE id=? AND confirmed IS NULL AND requested>?')
    .run(at,input.platform||null,input.content||null,input.viewers||null,id,at-day)
   if(!changed.changes&&!db.prepare('SELECT 1 FROM subscribers WHERE id=? AND confirmed>?').get(id,at-365*day))return invalid
   return {status:200,body:{ok:true,leave:subscriptionLink(config,id,'leave')}}
  }
  return {status:200,body:{ok:true}}
 }
 return {handle,origin:config.origin,contact:config.contact,privacy:config.privacy,questions,purge,
  close(){clearInterval(timer);db.close()}}
}
