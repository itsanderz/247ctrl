import fs from 'node:fs'
import path from 'node:path'
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto'

const PREFIX='enc:v1:'

// Machine-local AES-256-GCM secrets vault. Transparently upgrades legacy plaintext
// values on save so stream keys and OAuth tokens never rest in plaintext JSON.
export function createVault(dir,envKey=process.env.VAULT_KEY){
 const keyFile=path.join(dir,'.vault.key')
 let key
 if(envKey&&typeof envKey==='string'&&envKey.trim()){
  key=createHash('sha256').update(envKey.trim()).digest()
 }else if(fs.existsSync(keyFile)){
  const raw=fs.readFileSync(keyFile,'utf8').trim()
  if(/^[a-f0-9]{64}$/i.test(raw))key=Buffer.from(raw,'hex')
  else key=createHash('sha256').update(raw).digest()
 }else{
  key=randomBytes(32)
  fs.mkdirSync(dir,{recursive:true})
  fs.writeFileSync(keyFile,key.toString('hex')+'\n',{mode:0o600,flush:true})
 }

 function seal(value){
  if(typeof value!=='string'||!value)return value
  if(value.startsWith(PREFIX))return value
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  const ct=Buffer.concat([cipher.update(value,'utf8'),cipher.final()])
  const tag=cipher.getAuthTag()
  return PREFIX+iv.toString('base64url')+'.'+tag.toString('base64url')+'.'+ct.toString('base64url')
 }

 function open(value){
  if(typeof value!=='string'||!value.startsWith(PREFIX))return value
  const parts=value.slice(PREFIX.length).split('.')
  if(parts.length!==3)throw Error('Corrupted encrypted secret in state.')
  const [ivB64,tagB64,ctB64]=parts
  const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(ivB64,'base64url'))
  decipher.setAuthTag(Buffer.from(tagB64,'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(ctB64,'base64url')),decipher.final()]).toString('utf8')
 }

 function encryptState(state){
  const copy=structuredClone(state)
  if(copy.live)copy.live=seal(copy.live)
  if(Array.isArray(copy.outputs)){
   copy.outputs=copy.outputs.map(o=>({
    ...o,
    ...(o.url?{url:seal(o.url)}:{}),
    ...(o.monitor?{monitor:seal(o.monitor)}:{})
   }))
  }
  if(copy.integrations&&typeof copy.integrations==='object'){
   for(const [k,v] of Object.entries(copy.integrations)){
    if(!v||typeof v!=='object')continue
    copy.integrations[k]={
     ...v,
     ...(v.accessToken?{accessToken:seal(v.accessToken)}:{}),
     ...(v.refreshToken?{refreshToken:seal(v.refreshToken)}:{}),
     ...(v.clientSecret?{clientSecret:seal(v.clientSecret)}:{})
    }
   }
  }
  return copy
 }

 function decryptState(state){
  const copy=structuredClone(state)
  if(copy.live)copy.live=open(copy.live)
  if(Array.isArray(copy.outputs)){
   copy.outputs=copy.outputs.map(o=>({
    ...o,
    ...(o.url?{url:open(o.url)}:{}),
    ...(o.monitor?{monitor:open(o.monitor)}:{})
   }))
  }
  if(copy.integrations&&typeof copy.integrations==='object'){
   for(const [k,v] of Object.entries(copy.integrations)){
    if(!v||typeof v!=='object')continue
    copy.integrations[k]={
     ...v,
     ...(v.accessToken?{accessToken:open(v.accessToken)}:{}),
     ...(v.refreshToken?{refreshToken:open(v.refreshToken)}:{}),
     ...(v.clientSecret?{clientSecret:open(v.clientSecret)}:{})
    }
   }
  }
  return copy
 }

 return {seal,open,encryptState,decryptState,isSealed:v=>typeof v==='string'&&v.startsWith(PREFIX)}
}
