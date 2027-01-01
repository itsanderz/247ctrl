// Keep one previously running playback runtime. The OS installer owns the
// desktop shell. Never replace a library, its vault key, or media files.
const fs=require('node:fs'),path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {newer}=require('./updates.cjs')
const hash=data=>createHash('sha256').update(data).digest('hex')
const regular=file=>{
 if(!fs.lstatSync(file).isFile())throw Error('Unexpected file type')
 return fs.readFileSync(file)
}
function atomic(file,data){
 const tmp=file+'.'+randomUUID()+'.tmp'
 fs.writeFileSync(tmp,data,{mode:0o600,flag:'wx',flush:true})
 try{fs.renameSync(tmp,file)}finally{fs.rmSync(tmp,{force:true})}
}
async function fingerprint(root){
 if(!fs.lstatSync(root).isDirectory())throw Error('Missing playback copy')
 const digest=createHash('sha256')
 for(const file of fs.readdirSync(root,{recursive:true}).sort()){
  const full=path.join(root,file)
  const stat=fs.lstatSync(full)
  if(stat.isDirectory())continue
  if(!stat.isFile()||stat.nlink!==1)throw Error('Invalid recovery entry')
  digest.update(JSON.stringify([file,stat.size]))
  for await(const data of fs.createReadStream(full))digest.update(data)
 }
 return digest.digest('hex')
}
function recovery(userData,storage){
 const base=path.join(userData,'playback-recovery')
 const record=path.join(base,'checkpoint')
 const privateWrite=(name,value)=>{
  if(!storage.isEncryptionAvailable())throw Error('Secure storage unavailable')
  atomic(name,storage.encryptString(JSON.stringify(value)))
 }
 const privateRead=name=>JSON.parse(storage.decryptString(regular(name)))
 const read=()=>{
  if(!fs.existsSync(record))return null
  const m=privateRead(record)
  if(!/^[a-f0-9-]{36}$/.test(m.id)||!newer(m.to,m.from)||!['ready','testing','failed'].includes(m.phase))throw Error('Invalid recovery record')
  return m
 }
 const dir=m=>path.join(base,m.id)
 const metadata=library=>{
  const file=path.join(library,'state.json')
  const bytes=fs.existsSync(file)?regular(file):null
  if(bytes)JSON.parse(bytes)
  return bytes
 }
 const identity=library=>{
  const key=path.join(library,'.vault.key')
  return hash(JSON.stringify([fs.realpathSync(library),fs.existsSync(key)?hash(regular(key)):null]))
 }
 async function stage(runtime,to){
  const from=JSON.parse(regular(path.join(runtime,'package.json'))).version
  if(!newer(to,from))throw Error('Expected a newer playback release')
  fs.mkdirSync(base,{recursive:true,mode:0o700})
  if(!fs.lstatSync(base).isDirectory())throw Error('Invalid recovery folder')
  const id=randomUUID(),folder=path.join(base,id)
  const copy=path.join(folder,'runtime')
  fs.mkdirSync(folder,{mode:0o700})
  let saved=false,prior=null
  function abandon(){
   if(saved){
    if(read()?.id!==id)return
    if(prior)privateWrite(record,prior)
    else fs.unlinkSync(record)
   }
   fs.rmSync(folder,{recursive:true,force:true})
  }
  try{
   // Keep the expensive copy outside the service maintenance lock.
   await fs.promises.cp(runtime,copy,{recursive:true,force:false,errorOnExist:true,filter:file=>{
    const stat=fs.lstatSync(file)
    if(!stat.isDirectory()&&!stat.isFile())throw Error('Unexpected runtime entry')
    return true
   }})
   const digest=await fingerprint(copy)
   if(digest!==await fingerprint(runtime))throw Error('Incomplete recovery copy')
   return {
    save(library){
     prior=read()
     const state=metadata(library)
     const copyState=path.join(folder,'settings')
     privateWrite(copyState,{state:state?.toString('base64')??null})
     const m={from,to,id,digest,identity:identity(library),settings:hash(regular(copyState)),phase:'ready'}
     // An installer can fail after its caller has exited. Keep the active
     // fallback reachable until the newer shell has actually started.
     if(prior){
      const {previous,...last}=prior
      m.previous=last
     }
     privateWrite(record,m)
     saved=true
    },
    abandon
   }
  }catch(err){abandon();throw err}
 }
 function begin(version,library){
  let m=read()
  if(m?.phase==='ready'&&m.to!==version&&m.previous?.to===version&&m.previous.phase==='failed'){
   const interrupted=m
   privateWrite(record,interrupted.previous)
   m=read()
   if(interrupted.id!==m.id)fs.rm(dir(interrupted),{recursive:true,force:true},()=>{})
  }
  if(!m||version!==m.to)return 'normal'
  if(m.identity!==identity(library))throw Error('Library changed')
  if(m.phase!=='ready')return 'recover'
  if(m.previous&&/^[a-f0-9-]{36}$/.test(m.previous.id)&&m.previous.id!==m.id){
   fs.rm(dir(m.previous),{recursive:true,force:true},()=>{})
   delete m.previous
  }
  privateWrite(record,{...m,phase:'testing'})
  return 'test'
 }
 function success(version){
  const m=read()
  if(!m||m.to!==version||m.phase!=='testing')return
  fs.unlinkSync(record)
  fs.rm(dir(m),{recursive:true,force:true},()=>{})
 }
 async function restore(version,library,confirm){
  const m=read()
  if(!m||m.to!==version||m.phase==='ready'||identity(library)!==m.identity)throw Error('Wrong recovery station')
  const folder=dir(m),runtime=path.join(folder,'runtime'),settings=path.join(folder,'settings')
  if(!fs.lstatSync(folder).isDirectory()||await fingerprint(runtime)!==m.digest||hash(regular(settings))!==m.settings)throw Error('Recovery check failed')
  // Only a failed first launch may offer to restore changed settings. Later
  // launches of the fallback must preserve edits made since recovery.
  if(m.phase!=='failed'){
   const backup=privateRead(settings).state
   if(backup!==null){
    const file=path.join(library,'state.json')
    const before=fs.existsSync(file)?regular(file).toString('base64'):null
    if(before!==backup){
     if(!await confirm())throw Error('Recovery needs approval')
     const after=fs.existsSync(file)?regular(file).toString('base64'):null
     if(before!==after||identity(library)!==m.identity)throw Error('Library changed')
     if(before!==null)privateWrite(path.join(folder,'new-settings-'+randomUUID()),{state:before})
     atomic(file,Buffer.from(backup,'base64'))
    }
   }
   privateWrite(record,{...m,phase:'failed'})
  }
  return {runtime,version:m.from}
 }
 return {stage,begin,success,restore}
}
module.exports={recovery}
