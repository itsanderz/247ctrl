import fs from 'node:fs'
import path from 'node:path'
import {createCipheriv,createDecipheriv,createHash,randomBytes,randomUUID} from 'node:crypto'

// Keep temporary files separate from both other clients and state.json.tmp.
async function prepareState({file,committed},kind,payload){
 const temp=file+'.'+kind+'-'+randomUUID()
 const handle=await fs.promises.open(temp,'wx',0o600)
 let installed=false
 async function discard(){
  if(!installed)await fs.promises.unlink(temp).catch(()=>{})
 }
 try{
  try{
   await handle.writeFile(payload)
   await handle.sync()
  }finally{await handle.close()}
 }catch(error){await discard();throw error}
 return {discard,
  async rename(){
   await fs.promises.rename(temp,file)
   installed=true
  },
  promote(){
   fs.renameSync(temp,file)
   installed=true
   committed?.()
  }}
}

async function stageState(store,kind,payload,commit){
 const prepared=await prepareState(store,kind,payload)
 try{
  // Independent logs have one writer and need no synchronous commit gate.
  if(!commit)return await prepared.rename()
  return commit(prepared.promote)
 }finally{await prepared.discard()}
}

// Flush before the final media scan. Cancellation, a missed deadline or a
// newer save must never install an obsolete playlist or erase recent edits.
export async function prepareSwitch(store,serialize,signal){
 for(let attempt=0;attempt<4;attempt++){
  signal.throwIfAborted()
  const revision=store.revision()
  const prepared=await prepareState(store,'switch',serialize())
  if(signal.aborted||revision!==store.revision()){
   await prepared.discard()
   signal.throwIfAborted()
   continue
  }
  signal.addEventListener('abort',prepared.discard,{once:true})
  return ()=>{
   signal.throwIfAborted()
   if(revision!==store.revision())throw Error('Library changed during switch.')
   prepared.promote()
  }
 }
 throw Error('The library is changing. Try switching again.')
}

// Prepare durable state without blocking the shared reader on disk flush.
// The caller commits synchronously only if no other save changed the revision.
export async function withStateSnapshot(store,kind,serialize,commit){
 const stale=Symbol()
 for(let attempt=0;attempt<4;attempt++){
  const start=store.revision()
  const result=await stageState(store,kind,serialize(),promote=>store.revision()===start?commit(promote):stale)
  if(result!==stale)return result
 }
 throw Error('The library is changing. Try saving again.')
}

// Public link clicks and metadata edits can arrive faster than storage.
// Build immutable patches against the latest state, flushing once per batch.
// Rebuild the entire batch after a concurrent commit. Never expose a change
// or acknowledge its caller until the encrypted file has been promoted.
export function createStateEdits(store,state,serialize,publish){
 let queued=[],active=false
 async function drain(){
  active=true
  while(queued.length){
   const batch=queued
   queued=[]
   let draft,changes
   try{
    await withStateSnapshot(store,'edits',()=>{
     draft={...state}
     changes=batch.map(({prepare})=>{
      try{
       const edit=prepare(draft)
       Object.assign(draft,edit.patch)
       return edit
      }catch(error){return {error}}
     })
     if(changes.every(edit=>edit.error))throw changes[0].error
     return serialize(draft)
    },promote=>{
     promote()
     for(const edit of changes)if(!edit.error)Object.assign(state,edit.patch)
     publish(changes.flatMap(edit=>edit.change?[edit.change]:[]))
    })
    batch.forEach(({resolve,reject},i)=>{
     const {error,value}=changes[i]
     if(error)reject(error)
     else resolve(value)
    })
   }catch(error){
    batch.forEach(({reject},i)=>reject(changes?.[i]?.error||error))
   }
  }
  active=false
 }
 function edit(prepare){
  if(queued.length>=256)return Promise.reject(Error('Too many changes at once. Try again shortly.'))
  return new Promise((resolve,reject)=>{
   queued.push({prepare,resolve,reject})
   if(!active)void drain()
  })
 }
 return {edit,get pending(){return active}}
}

// A single active write plus the newest queued snapshot. Receiver and
// delivery logs are independent files so even their renames can yield.
// History and playheads must not be restored by a late write after a full
// save or pause, so their promotion is guarded by a cancellation generation.
export function createCheckpoint(file,kind,saved=true,warn){
 const guarded=kind==='playhead'||kind==='history'
 let generation=0,active=false,queued,latest
 async function drain(){
  active=true
  while(queued){
   const {payload,resolve}=queued,start=generation
   queued=null
   try{
    await stageState({file},kind,payload,guarded?promote=>{
     if(start===generation)promote()
    }:null)
    if(start===generation)saved=true
    resolve(start===generation?true:null)
   }catch{
    if(start===generation){saved=false;warn?.()}
    resolve(start===generation?false:null)
   }
  }
  active=false
  latest=null
 }
 function write(payload){
  queued??=Promise.withResolvers()
  latest=queued.payload=payload
  const {promise}=queued
  if(!active)void drain()
  return promise
 }
 function cancel(){
  generation++
  queued?.resolve(null)
  latest=null
  queued=null
 }
 return {write,cancel:guarded?cancel:undefined,get pending(){return active},get latest(){return latest},get saved(){return saved}}
}

// History is already visible in memory. Flush one checkpoint at a time,
// keeping only the latest queued boundary if the disk falls behind. An
// ordinary full-state commit includes all history seen so far and supersedes
// both writes. Failed saves must not discard the previous good checkpoint.
export function createHistoryWriter(file,warn){
 const disk=createCheckpoint(file,'history',true,warn)
 return {write:disk.write,supersede:disk.cancel,get pending(){return disk.pending}}
}

// Playback and failure handlers publish notes immediately. Snapshot at most
// once per completed write, even when many publishers report the same outage.
export function createActivityLog(file){
 let events=[],active=null,dirty=false,saved=true
 if(file&&fs.existsSync(file)){
  try{events=JSON.parse(fs.readFileSync(file)).slice(0,200).filter(e=>Number.isFinite(e?.at)&&typeof e.message==='string')}
  catch{saved=false}
 }
 async function flush(){
  dirty=false
  const snapshot=events.slice()
  try{
   await stageState({file},'activity',JSON.stringify(snapshot))
   saved=true
  }catch{saved=false}
  active=dirty?flush():null
  return snapshot
 }
 function note(message,level='info'){
  events.unshift({message,level,at:Date.now()})
  events.length=Math.min(events.length,200)
  if(!file)return
  if(active)dirty=true
  else active=flush()
 }
 // Cover every event present at request time without waiting for a quiet
 // period. On a storage failure the same snapshot is available in memory.
 async function snapshot(){
  if(!active)return events.slice()
  const queued=dirty
  const result=await active
  return queued&&active?active:result
 }
 return {events,note,snapshot,get saved(){return saved},get pending(){return !!active}}
}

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

 function transform(copy,convert){
  if(copy.live)copy.live=convert(copy.live)
  if(Array.isArray(copy.outputs)){
   copy.outputs=copy.outputs.map(o=>({
    ...o,
    ...(o.url?{url:convert(o.url)}:{}),
    ...(o.monitor?{monitor:convert(o.monitor)}:{})
   }))
  }
  if(copy.integrations&&typeof copy.integrations==='object'){
   for(const [k,v] of Object.entries(copy.integrations)){
    if(!v||typeof v!=='object')continue
    copy.integrations[k]={
     ...v,
     ...(v.accessToken?{accessToken:convert(v.accessToken)}:{}),
     ...(v.refreshToken?{refreshToken:convert(v.refreshToken)}:{}),
     ...(v.clientSecret?{clientSecret:convert(v.clientSecret)}:{})
    }
   }
  }
  return copy
 }

 function encryptState(state){return transform(structuredClone(state),seal)}
 function decryptState(state){return transform(structuredClone(state),open)}

 // On disk saves only the sealed fields need new objects. Serialize immediately
 // so no mutable reference to the live library can escape through this API.
 function serializeState(state){
  const copy={...state}
  if(copy.integrations&&typeof copy.integrations==='object'){
   copy.integrations=Array.isArray(copy.integrations)?copy.integrations.slice():{...copy.integrations}
  }
  return JSON.stringify(transform(copy,seal))
 }

 return {seal,open,encryptState,decryptState,serializeState,isSealed:v=>typeof v==='string'&&v.startsWith(PREFIX)}
}
