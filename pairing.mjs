import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {randomBytes,randomInt,randomUUID,timingSafeEqual} from 'node:crypto'
import {qrSvg,qrTerminal} from './qr.mjs'

// T3 Code-inspired zero-trust Mobile Remote Pairing & Sharing/Access manager:
// 1. Pairing secrets travel ONLY in the URL fragment (#t=...) — never in query strings or proxy logs.
// 2. Auto-discovers LAN Wi-Fi, Tailscale MagicDNS/100.x, and Public/Tunnel endpoints.
// 3. Persists paired devices encrypted on disk via vault.mjs (survives restarts for 30 days).
// 4. Supports Stream-Safe Host Approval ("Require approval for new devices") so leaking a QR on stream
//    cannot grant control without explicit host approval.
// 5. Per-device Pause/Resume/Revoke + HttpOnly cookie OR Bearer token auth for proxy/tunnel resilience.

export function lanAddresses(){
 const out=[]
 const nets=os.networkInterfaces()
 for(const [iface,addrs] of Object.entries(nets)){
  for(const a of addrs||[]){
   if(a.family==='IPv4'&&!a.internal&&!a.address.startsWith('169.254.')){
    out.push({iface,address:a.address})
   }
  }
 }
 return out
}

export function detectTailscale(){
 try{
  const raw=execFileSync('tailscale',['status','--json'],{timeout:1500,stdio:['ignore','pipe','ignore']}).toString()
  const parsed=JSON.parse(raw)
  const self=parsed?.Self
  if(!self||parsed?.BackendState!=='Running')return null
  const dns=String(self.DNSName||'').replace(/\.$/,'')
  const ip=(self.TailscaleIPs||[]).find(x=>/^\d+\.\d+\.\d+\.\d+$/.test(x))||''
  if(!dns&&!ip)return null
  return {dns,ip}
 }catch{return null}
}

export function detectTopologies({origin='',baseUrl='',port=3247,bind='127.0.0.1'}={}){
 const list=[]
 const customBase=origin||baseUrl||process.env.REMOTE_BASE_URL||''
 if(customBase){
  list.push({id:'public',label:'Public / Tunnel',url:customBase.replace(/\/$/,''),reachable:true})
 }
 const ts=detectTailscale()
 if(ts){
  const tsUrl=ts.dns?`http://${ts.dns}:${port}`:`http://${ts.ip}:${port}`
  list.push({id:'tailscale',label:'Tailscale',url:tsUrl,httpsUrl:ts.dns?`https://${ts.dns}`:null,reachable:bind!=='127.0.0.1'||Boolean(origin)})
 }
 const lans=lanAddresses()
 if(lans[0]){
  list.push({id:'lan',label:'Wi-Fi (LAN)',url:`http://${lans[0].address}:${port}`,iface:lans[0].iface,reachable:bind!=='127.0.0.1'})
 }
 list.push({id:'local',label:'This Computer',url:`http://127.0.0.1:${port}`,reachable:true})
 return list
}

export function createRemotePairing({dir=null,vault=null,requireApproval=false}={}){
 const storeFile=dir?path.join(dir,'.remote-sessions.json'):null
 const pending=new Map() // token -> {code, expiresAt, topology}
 const approvals=new Map() // approvalId -> {id, code, label, createdAt, expiresAt, sessionId?, status}
 const sessions=new Map() // secretToken -> {id, secret, label, createdAt, lastSeen, paused, topology}
 let hostApprovalRequired=Boolean(requireApproval)

 function load(){
  if(!storeFile||!fs.existsSync(storeFile))return
  try{
   const raw=JSON.parse(fs.readFileSync(storeFile,'utf8'))
   hostApprovalRequired=Boolean(raw.requireApproval??hostApprovalRequired)
   for(const rec of raw.sessions||[]){
    const secret=vault?vault.open(rec.secret):rec.secret
    if(secret&&Date.now()-rec.createdAt<30*86400000){
     sessions.set(secret,{...rec,secret})
    }
   }
  }catch{}
 }

 function persist(){
  if(!storeFile)return
  try{
   const payload={
    requireApproval:hostApprovalRequired,
    sessions:[...sessions.values()].map(s=>({...s,secret:vault?vault.seal(s.secret):s.secret}))
   }
   fs.writeFileSync(storeFile+'.tmp',JSON.stringify(payload),{mode:0o600,flush:true})
   fs.renameSync(storeFile+'.tmp',storeFile)
  }catch{}
 }

 load()

 function prune(){
  const now=Date.now()
  let changed=false
  for(const [k,v] of pending)if(v.expiresAt<=now)pending.delete(k)
  for(const [k,v] of approvals)if(v.expiresAt<=now)approvals.delete(k)
  for(const [k,v] of sessions)if(now-v.createdAt>30*86400000){sessions.delete(k);changed=true}
  if(changed)persist()
 }

 function createInvite({origin='',baseUrl='',port=3247,bind='127.0.0.1',topology='auto'}={}){
  prune()
  const token=randomBytes(18).toString('base64url')
  const code=String(randomInt(100000,999999))
  const expiresAt=Date.now()+5*60*1000
  const topologies=detectTopologies({origin,baseUrl,port,bind})
  const chosen=(topology&&topology!=='auto'?topologies.find(t=>t.id===topology):null)
   ||topologies.find(t=>t.id==='public')
   ||topologies.find(t=>t.id==='tailscale'&&t.reachable)
   ||topologies.find(t=>t.id==='lan'&&t.reachable)
   ||topologies.find(t=>t.id==='lan')
   ||topologies[0]
  pending.set(token,{code,expiresAt,topology:chosen.id})
  // Secret travels ONLY in the URL fragment (#t=...), never in query params or proxy logs.
  const url=`${chosen.url}/remote/pair#t=${token}`
  return {
   token,code,url,expiresAt,
   topology:chosen.id,
   topologies,
   requireApproval:hostApprovalRequired,
   loopbackOnly:!origin&&bind==='127.0.0.1',
   lanHint:topologies.find(t=>t.id==='lan')?.url||null,
   qr:qrSvg(url,{fg:'#100e1b',bg:'#ffffff',quiet:3,pixel:5}),
   asciiQr:qrTerminal(url,1)
  }
 }

 function mintSession(label,topology='remote'){
  const secret=randomBytes(24).toString('base64url')
  const rec={
   id:randomUUID().slice(0,8),
   secret,
   label:String(label||'Phone Remote').trim().slice(0,48)||'Phone Remote',
   topology,
   createdAt:Date.now(),
   lastSeen:Date.now(),
   paused:false
  }
  sessions.set(secret,rec)
  persist()
  return rec
 }

 function claim({token,code,label='Phone Remote'}={}){
  prune()
  let matchedKey=null,meta=null
  if(token&&pending.has(token)){
   matchedKey=token;meta=pending.get(token)
  }else if(code){
   const clean=String(code).replace(/\D/g,'')
   for(const [k,v] of pending){
    if(v.code.length===clean.length&&timingSafeEqual(Buffer.from(v.code),Buffer.from(clean))){
     matchedKey=k;meta=v;break
    }
   }
  }
  if(!matchedKey)throw Error('Pairing code expired or invalid. Generate a fresh QR code in Mission Control.')
  pending.delete(matchedKey)

  if(hostApprovalRequired){
   const approvalId=randomBytes(14).toString('base64url')
   const req={
    id:approvalId,
    code:meta.code,
    label:String(label||'Phone Remote').trim().slice(0,48)||'Phone Remote',
    topology:meta.topology,
    createdAt:Date.now(),
    expiresAt:Date.now()+3*60*1000,
    status:'pending',
    sessionSecret:null
   }
   approvals.set(approvalId,req)
   return {status:'pending',approvalId,code:req.code}
  }

  const rec=mintSession(label,meta.topology)
  return {status:'approved',id:rec.id,secret:rec.secret,label:rec.label}
 }

 function approve(approvalIdOrCode,allow=true){
  prune()
  let req=approvals.get(approvalIdOrCode)
  if(!req){
   const clean=String(approvalIdOrCode||'').replace(/\D/g,'')
   req=[...approvals.values()].find(a=>a.status==='pending'&&a.code===clean)
  }
  if(!req||req.status!=='pending')throw Error('Approval request not found or expired.')
  if(!allow){
   req.status='denied'
   return {status:'denied'}
  }
  const rec=mintSession(req.label,req.topology)
  req.status='approved'
  req.sessionSecret=rec.secret
  return {status:'approved',deviceId:rec.id,label:rec.label}
 }

 function pollApproval(approvalId){
  prune()
  const req=approvals.get(approvalId)
  if(!req)return {status:'expired'}
  if(req.status==='approved'){
   const secret=req.sessionSecret
   approvals.delete(approvalId)
   return {status:'approved',secret}
  }
  if(req.status==='denied'){
   approvals.delete(approvalId)
   return {status:'denied'}
  }
  return {status:'pending'}
 }

 function parseCookie(header=''){
  for(const part of String(header||'').split(';')){
   const [k,...rest]=part.trim().split('=')
   if(k==='247_remote')return rest.join('=')
  }
  return ''
 }

 function verifyRequest(req){
  prune()
  const cookieSecret=parseCookie(req?.headers?.cookie)
  const auth=String(req?.headers?.authorization||'')
  const bearer=/^Bearer\s+([A-Za-z0-9_-]{20,})$/i.exec(auth)?.[1]||''
  const secret=cookieSecret||bearer
  const rec=secret?sessions.get(secret):null
  if(!rec||rec.paused)return false
  rec.lastSeen=Date.now()
  return true
 }

 function verifyCookie(cookieHeader){
  return verifyRequest({headers:{cookie:cookieHeader}})
 }

 function togglePause(deviceId){
  const rec=[...sessions.values()].find(s=>s.id===deviceId)
  if(!rec)throw Error('Device not found.')
  rec.paused=!rec.paused
  persist()
  return {id:rec.id,paused:rec.paused}
 }

 function revokeDevice(deviceId){
  for(const [k,v] of sessions){
   if(v.id===deviceId){sessions.delete(k);persist();return true}
  }
  return false
 }

 function setRequireApproval(flag){
  hostApprovalRequired=Boolean(flag)
  persist()
  return hostApprovalRequired
 }

 function list(){
  prune()
  return [...sessions.values()].map(({secret,...pub})=>pub)
 }

 function pendingApprovals(){
  prune()
  return [...approvals.values()].filter(a=>a.status==='pending').map(({sessionSecret,...pub})=>pub)
 }

 function revokeAll(){
  pending.clear();approvals.clear();sessions.clear()
  persist()
 }

 return {
  createInvite,claim,approve,pollApproval,verifyRequest,verifyCookie,
  togglePause,revokeDevice,setRequireApproval,list,pendingApprovals,revokeAll,
  get requireApproval(){return hostApprovalRequired}
 }
}
