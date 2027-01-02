import { questions } from './generated.mjs'
export const json = (data, status = 200) => Response.json(data,{status, headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}})

export async function deliver(env) {
  if (!env.EMAIL || !env.OWNER_INBOX) return;
  const { results } = await env.DB.prepare("SELECT email,attempts FROM notices WHERE next_attempt<=unixepoch() AND attempts<8 ORDER BY next_attempt LIMIT 20").all();
  for (const { email, attempts } of results) {
    const offer = await env.DB.prepare("UPDATE notices SET attempts=attempts+1,next_attempt=unixepoch()+? WHERE email=? AND attempts=? AND next_attempt<=unixepoch()").bind(Math.min(86400, 600 * 2 ** attempts), email, attempts).run();
    if (!offer.meta.changes) continue;
    try {
      const response = await env.EMAIL.send({ from: { email: "hello@get247ctrl.com", name: "247ctrl Cloud" }, to: env.OWNER_INBOX, subject: "New 247ctrl Cloud waitlist signup", text: "A creator requested a Cloud invitation.\n\nEmail: " + email + "\n\nThe address has not been verified. No invitation was sent." });
      if (response?.messageId && !response.errors?.length) await env.DB.prepare("DELETE FROM notices WHERE email=?").bind(email).run();
    } catch {
    }
  }
}


export async function submit(req, env, url, ctx) {
  if (req.method !== "POST" || req.headers.get("Origin") !== url.origin || req.headers.get("X-247") !== "1") return json({}, 403);
  if (!req.body || !req.headers.get("content-length") || Number(req.headers.get("content-length")) > 8192) return json({}, 413);
  if (!(await env.LIMIT.limit({ key: req.headers.get("cf-connecting-ip") || "local" })).success) return json({ error: "Try again in a minute." }, 429);
  const d = await req.json().catch(() => null);
  if (url.pathname === "/api/join") {
    const email = typeof d?.email === "string" ? d.email.trim().toLowerCase() : "";
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({}, 400);
    const added = await env.DB.prepare("INSERT INTO waitlist(email) VALUES (?) ON CONFLICT(email) DO NOTHING").bind(email).run();
    if (added.meta.changes) ctx.waitUntil(deliver(env));
    return json({ ok: true });
  }
  const id = crypto.randomUUID();
  if (!["Bug", "Idea", "Feedback", "Sponsorship"].includes(d?.kind) || typeof d.message !== "string" || !d.message.trim() || d.message.length > 1500) return json({ error: "Enter a message up to 1,500 characters." }, 400);
  await env.DB.prepare("INSERT INTO feedback(id,kind,message) VALUES (?,?,?)").bind(id, d.kind, d.message.trim()).run();
  return json({ ok: true, id });
}
const origin='https://get247ctrl.com'
const from={name:'247ctrl',email:"hello@get247ctrl.com"}
const hex=bytes=>Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('')
const hash=async data=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data))))
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)))
const link=(action,id,secret)=>origin+'/newsletter#'+action+'/'+id+'.'+secret
const ok=r=>r?.messageId&&!r.errors?.length

async function clearNews(env){
 await env.DB.prepare('DELETE FROM news_subscribers WHERE (confirmed IS NULL AND requested<=unixepoch()-86400) OR confirmed<=unixepoch()-31536000').run()
}
async function notifyOwner(env,id){
 if(!env.OWNER_INBOX||!env.EMAIL)return
 const row=await env.DB.prepare('UPDATE news_subscribers SET attempts=attempts+1,retry_at=unixepoch()+900 WHERE id=? AND confirmed>unixepoch()-31536000 AND notified IS NULL AND attempts<12 AND retry_at<=unixepoch() RETURNING email,confirmed,platform,content,viewers,attempts').bind(id).first()
 if(!row)return
 const text=['New confirmed 247ctrl newsletter subscription',row.email,new Date(row.confirmed*1000).toISOString(),
 row.platform&&'Preferred platform: '+row.platform,row.content&&'Content: '+row.content,row.viewers&&'Average viewers: '+row.viewers,
 'Private notification. Use the current subscription database for mailing and remove this copy when no longer needed.'].filter(Boolean).join('\n')
 let response
 try{response=await env.EMAIL.send({from,to:env.OWNER_INBOX,subject:'247ctrl • New confirmed subscriber',text})}catch{}
 if(ok(response))await env.DB.prepare('UPDATE news_subscribers SET notified=unixepoch() WHERE id=?').bind(id).run()
 else console.warn('Private newsletter alert could not be delivered')
}
export async function maintainNews(env){
 await clearNews(env)
 const {results}=await env.DB.prepare('SELECT id FROM news_subscribers WHERE confirmed IS NOT NULL AND notified IS NULL AND retry_at<=unixepoch() AND attempts<12 ORDER BY retry_at LIMIT 10').all()
 for(const {id} of results)await notifyOwner(env,id)
}
export async function news(req,env,ctx){
 const bad=()=>json({ok:false},400)
 if(req.method!=='POST'||req.headers.get('Origin')!==origin||req.headers.get('X-247')!=='1')return json({},403)
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')||'')||!req.body||!(Number(req.headers.get('Content-Length'))>0&&Number(req.headers.get('Content-Length'))<=2048))return json({},413)
 if(!(await env.LIMIT.limit({key:'news:'+ (req.headers.get('cf-connecting-ip')||'local')})).success)return json({},429)
 const d=await req.json().catch(()=>null)
 if(!d||typeof d!=='object'||Array.isArray(d))return bad()
 const only=(...keys)=>Object.keys(d).every(k=>keys.includes(k))
 if(d.action==='subscribe'){
  if(!only('action','email')||typeof d.email!=='string'||d.email.length>254||!/^[a-z0-9_+%.-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(d.email))return bad()
  const email=d.email.toLowerCase(),id=random(16),secret=random(32),leave=await hash('leave/'+secret)
  const ack=()=>json({ok:true},202)
  // Keep room for Cloud waitlist notifications and retries within the provider quota.
  const inserted=await env.DB.prepare("INSERT INTO news_subscribers(id,email,requested,notice,confirm_hash,leave_hash) SELECT ?,?,unixepoch(),'cf-news-v1',?,? WHERE (SELECT count(*) FROM news_subscribers WHERE requested>unixepoch()-86400)<80 ON CONFLICT(email) DO UPDATE SET id=excluded.id,requested=excluded.requested,notice=excluded.notice,confirm_hash=excluded.confirm_hash,leave_hash=excluded.leave_hash,confirmed=NULL,notified=NULL,attempts=0,retry_at=0,platform=NULL,content=NULL,viewers=NULL WHERE (confirmed IS NULL AND requested<=unixepoch()-86400) OR confirmed<=unixepoch()-31536000").bind(id,email,await hash(secret),await hash(leave)).run()
  if(!inserted.meta.changes){
   const limit=await env.DB.prepare('SELECT count(*) AS n FROM news_subscribers WHERE requested>unixepoch()-86400').first()
   return limit.n>=80?json({},429):ack()
  }
  let sent
  try{
   sent=await env.CONFIRM.send({from,to:email,replyTo:'hello@get247ctrl.com',subject:'Confirm your 247ctrl subscription',
    text:['Confirm your request for occasional 247ctrl news and streaming tips from The Absurd Company. Open this link and choose Confirm subscription within 24 hours.',link('confirm',id,secret),'If you didn’t ask to subscribe, ignore this email. We remove unconfirmed requests after 24 hours.','Cancel or unsubscribe at any time',link('leave',id,leave),'Privacy and contact',origin+'/newsletter-privacy','hello@get247ctrl.com'].join('\n\n')})
  }catch{}
  if(!ok(sent)){
   await env.DB.prepare('DELETE FROM news_subscribers WHERE id=? AND confirmed IS NULL').bind(id).run()
   return json({ok:false},503)
  }
  return ack()
 }
 if(!['confirm','leave'].includes(d.action)||typeof d.token!=='string'||!/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(d.token))return bad()
 const [id,secret]=d.token.split('.')
 if(d.action==='leave'){
  if(!only('action','token'))return bad()
  await env.DB.prepare('DELETE FROM news_subscribers WHERE id=? AND leave_hash=?').bind(id,await hash(secret)).run()
  return json({ok:true})
 }
 if(!only('action','token',...Object.keys(questions)))return bad()
 for(const [key,choices] of Object.entries(questions))if(key in d&&d[key]!==''&&!choices.includes(d[key]))return bad()
 const digest=await hash(secret)
 const row=await env.DB.prepare('UPDATE news_subscribers SET confirmed=unixepoch(),platform=?,content=?,viewers=? WHERE id=? AND confirm_hash=? AND confirmed IS NULL AND requested>unixepoch()-86400').bind(d.platform||null,d.content||null,d.viewers||null,id,digest).run()
 if(row.meta.changes)ctx.waitUntil(notifyOwner(env,id))
 else if(!await env.DB.prepare('SELECT 1 AS active FROM news_subscribers WHERE id=? AND confirm_hash=? AND confirmed>unixepoch()-31536000').bind(id,digest).first())return bad()
 return json({ok:true,leave:link('leave',id,await hash('leave/'+secret))})
}
