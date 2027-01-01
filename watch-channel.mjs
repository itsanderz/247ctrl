// Run independently of the playout server, behind an HTTPS reverse proxy.
import http from 'node:http'
import {timingSafeEqual} from 'node:crypto'
import {pathToFileURL} from 'node:url'

export function observer(token,alert,clock=Date.now){
 if(!token||token.length<24)throw Error('Set a shared HEARTBEAT_TOKEN of at least 24 characters.')
 const expected=Buffer.from('Bearer '+token)
 let last=clock(),value=null,status='waiting',sent='waiting',pending=false
 async function check(){
  const age=clock()-last
  status=age>150000?'missing':!value?'waiting':value.sending<value.outputs?'interrupted':value.fallback?'fallback':value.outputs?'sending':'idle'
  if(pending||sent===status)return
  pending=true
  const update=status
  try{await alert({status:update,ageMs:age});sent=update}catch{console.error('Alert failed. Retrying.')}finally{pending=false}
 }
 const server=http.createServer(async(req,res)=>{
  const end=(code,text='')=>{res.writeHead(code,{'Cache-Control':'no-store'});res.end(text)}
  const key=Buffer.from(req.headers.authorization||'')
  if(key.length!==expected.length||!timingSafeEqual(key,expected))return end(403)
  if(req.url!=='/heartbeat')return end(404)
  if(req.method==='GET')return end(['missing','interrupted','waiting','fallback'].includes(status)?503:200,JSON.stringify({status,ageMs:clock()-last}))
  if(req.method!=='POST')return end(405)
  try{
   let body=''
   for await(const b of req){body+=b;if(body.length>128)return end(413)}
   const {sending,outputs,fallback=false}=JSON.parse(body)
   if(typeof fallback!=='boolean'||fallback&&!outputs)return end(400)
   if(!Number.isInteger(sending)||!Number.isInteger(outputs)||sending<0||sending>outputs||outputs>5)return end(400)
   last=clock();value={sending,outputs,fallback}
   void check()
   end(204)
  }catch{end(400)}
 })
 return {server,check}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const {HEARTBEAT_TOKEN,ALERT_URL}=process.env
 const {server,check}=observer(HEARTBEAT_TOKEN,async message=>{
  console.log(new Date().toISOString(),message.status)
  if(!ALERT_URL)return
  if(!ALERT_URL.startsWith('https://'))throw Error('HTTPS required.')
  const res=await fetch(ALERT_URL,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(message),signal:AbortSignal.timeout(8000)})
  if(!res.ok)throw Error('Alert unavailable.')
 })
 setInterval(check,10000).unref()
 server.listen(Number(process.env.PORT||3248),'127.0.0.1')
}
