// Public desktop clients use authorization code + PKCE. Only the operator
// dashboard can approve access. Never accept a dashboard password as a tool token.
import {randomBytes,createHash} from 'node:crypto'
import fs from 'node:fs'
import {rpc} from './diagnostic-tools.mjs'
const random=()=>randomBytes(32).toString('base64url')
const hash=s=>createHash('sha256').update(s).digest('base64url')
const ttl=30*86400
const clients=new Map(),pending=new Map(),codes=new Map()
function put(map,key,data,ms){
 if(map.size>=256)map.delete(map.keys().next().value)
 map.set(key,{...data,until:Date.now()+ms})
}
function take(map,key,consume=false){
 const item=map.get(key)
 if(consume)map.delete(key)
 return item?.until>Date.now()?item:null
}
function callback(uri){
 try{
  const u=new URL(uri)
  return !u.username&&!u.password&&!u.hash&&!u.search&&
   ((u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)&&u.port)||
    ['https://vscode.dev/redirect','https://insiders.vscode.dev/redirect'].includes(uri))
 }catch{return false}
}
async function read(req){
 let data=''
 req.setEncoding('utf8')
 for await(const chunk of req){
  data+=chunk
  if(data.length>16384)throw Error()
 }
 return data
}
export function assistant(dir,diagnostics,nativeCodex){
 const file=dir+'/assistant-grants.json'
 let grants=[]
 try{grants=JSON.parse(fs.readFileSync(file)).filter(g=>g.until>Date.now())}catch{}
 const store=next=>{
  fs.writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600})
  fs.renameSync(file+'.tmp',file)
  grants=next
 }
 return async(req,res,json,base,path,admin)=>{
  const resource=base+'/mcp',meta=base+'/.well-known/oauth-protected-resource/mcp'
  const post=req.method==='POST',get=req.method==='GET'
  const reject=(error='invalid_request',status=400)=>json({error},status)
  const deny=()=>{res.setHeader('WWW-Authenticate','Basic realm="247"');return reject('unauthorized',401)}
  const form=req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')
  const same=req.headers.origin===base
  res.setHeader('Referrer-Policy','same-origin')
  if(get&&['/.well-known/oauth-protected-resource/mcp','/.well-known/oauth-protected-resource'].includes(path))
   return json({resource,authorization_servers:[base],scopes_supported:['diagnostics']})
  if(get&&path==='/.well-known/oauth-authorization-server')
   return json({issuer:base,authorization_endpoint:base+'/oauth/authorize',registration_endpoint:base+'/oauth/register',
    token_endpoint:base+'/oauth/token',response_types_supported:['code'],grant_types_supported:['authorization_code'],
    token_endpoint_auth_methods_supported:['none'],code_challenge_methods_supported:['S256'],scopes_supported:['diagnostics']})
  if(path==='/api/assistants'){
   if(!admin)return deny()
   if(post&&same&&req.headers['x-247']==='1'){
    // Keep registration separate from access so cached desktop client IDs
    // can request fresh consent after revocation.
    for(const g of grants)put(clients,g.client,{base:g.base,uris:g.uris},ttl*1000)
    store([]);pending.clear();codes.clear()
   }else if(!get)return reject('forbidden',403)
   return json({nativeCodex,count:grants.filter(g=>g.until>Date.now()&&g.resource===resource).length})
  }
  if(path==='/mcp'){
   if(req.headers.origin&&!same)return reject('forbidden',403)
   const token=/^Bearer ([\w-]{43})$/i.exec(req.headers.authorization||'')?.[1]
   if(!token||!grants.some(g=>g.resource===resource&&g.until>Date.now()&&g.digest===hash(token))){
    res.setHeader('WWW-Authenticate','Bearer resource_metadata="'+meta+'"')
    return reject('unauthorized',401)
   }
   if(!post){res.setHeader('Allow','POST');return reject('method_not_allowed',405)}
   if(!req.headers['content-type']?.startsWith('application/json'))return reject('invalid_request',415)
   let request
   const text=await read(req)
   try{request=JSON.parse(text)}catch{return json(await rpc(undefined,diagnostics),400)}
   const reply=await rpc(request,diagnostics)
   if(!reply){res.writeHead(202);return res.end()}
   return json(reply)
  }
  if(post&&path==='/oauth/register'){
   const d=JSON.parse(await read(req)),uris=d?.redirect_uris
   if(!Array.isArray(uris)||!uris.length||uris.length>8||!uris.every(u=>typeof u==='string'&&u.length<512&&callback(u)))return reject('invalid_redirect_uri')
   const id=random()
   put(clients,id,{uris,base},ttl*1000)
   return json({client_id:id,redirect_uris:uris,token_endpoint_auth_method:'none',grant_types:['authorization_code'],response_types:['code']},201)
  }
  if(get&&path==='/oauth/authorize'){
   if(!admin)return deny()
   const q=Object.fromEntries(new URL(req.url,base).searchParams)
   const c=take(clients,q.client_id)||grants.find(g=>g.client===q.client_id&&g.resource===resource)
   if(!c||c.base!==base||!c.uris.includes(q.redirect_uri)||q.response_type!=='code'||
      q.code_challenge_method!=='S256'||!/^[-\w]{43}$/.test(q.code_challenge||'')||
      (q.resource&&q.resource!==resource)||(q.scope&&q.scope!=='diagnostics'))return reject()
   const nonce=random()
   put(pending,nonce,{q,base,uris:c.uris},300000)
   res.setHeader('Content-Type','text/html; charset=utf-8')
   res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' http://127.0.0.1:* http://localhost:* https://vscode.dev https://insiders.vscode.dev")
   return res.end(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>247ctrl · Connect assistant</title><link rel="stylesheet" href="/style.css"><main class="wrap dash"><section class="panel"><h2>Allow read-only access?</h2><p>Only approve a connection you just started. Check the return address below.</p><p><strong>${new URL(q.redirect_uri).origin}</strong></p><p>For 30 days this client can read playback health, recent event categories, retries and storage estimates. It cannot control streams or read keys.</p><form method="post" action="/oauth/approve"><input type="hidden" name="nonce" value="${nonce}"><div class="row"><button class="primary" name="decision" value="allow">Allow access</button><button name="decision" value="deny">Cancel</button></div></form></section></main></html>`)
  }
  if(post&&path==='/oauth/approve'){
   if(!admin||!same||!form)return reject('forbidden',403)
   const body=new URLSearchParams(await read(req)),item=take(pending,body.get('nonce'),true)
   if(!item||item.base!==base)return reject()
   const {q}=item,u=new URL(q.redirect_uri)
   if(body.get('decision')==='allow'){
    const code=random()
    put(codes,code,item,60000)
    u.searchParams.set('code',code)
   }else u.searchParams.set('error','access_denied')
   if(q.state)u.searchParams.set('state',q.state)
   res.writeHead(303,{location:u.href});return res.end()
  }
  if(post&&path==='/oauth/token'&&form){
   const b=Object.fromEntries(new URLSearchParams(await read(req)))
   const item=take(codes,b.code,true),q=item?.q
   if(!q||item.base!==base||b.grant_type!=='authorization_code'||b.client_id!==q.client_id||
    b.redirect_uri!==q.redirect_uri||(b.resource&&b.resource!==resource)||!/^[-\w.~]{43,128}$/.test(b.code_verifier||'')||
    hash(b.code_verifier)!==q.code_challenge)return reject('invalid_grant')
   const token=random()
   store([...grants.filter(g=>g.until>Date.now()).slice(-15),{digest:hash(token),resource,base,until:Date.now()+ttl*1000,client:q.client_id,uris:item.uris}])
   return json({access_token:token,token_type:'Bearer',expires_in:ttl,scope:'diagnostics'})
  }
  return reject('not_found',404)
 }
}
