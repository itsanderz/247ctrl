// A dashboard update is a complete signed set of assets for ONE engine
// version. It cannot replace the desktop shell, service or user files.
const fs=require('node:fs')
const path=require('node:path')
const {randomUUID,verify,createPublicKey}=require('node:crypto')
const maxBytes=2*1024*1024
function validate(bundle,publicKey,version){
 if(!bundle||typeof bundle.payload!=='string'||typeof bundle.signature!=='string')throw Error('Missing dashboard signature')
 const key=createPublicKey(publicKey)
 if(key.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(bundle.payload),key,Buffer.from(bundle.signature,'base64')))throw Error('Invalid dashboard signature')
 const p=JSON.parse(bundle.payload)
 if(p.component!=='dashboard'||p.version!==version||p.schema!==1||!Number.isSafeInteger(p.sequence)||p.sequence<1)throw Error('Unexpected dashboard version')
 return p.sequence
}

async function readBundle(response){
 if(!response.ok||Number(response.headers.get('content-length'))>maxBytes)throw Error('Unexpected update response')
 const chunks=[]
 let size=0
 for await(const chunk of response.body){
  size+=chunk.length
  if(size>maxBytes)throw Error('Update too large')
  chunks.push(chunk)
 }
 return JSON.parse(Buffer.concat(chunks))
}
function attach({app,base,publicKey,token,refresh,healthy,notify,automatic,changed=()=>{},request=fetch}){
 const version=app.getVersion()
 const dir=app.getPath('userData')
 const file=path.join(dir,'dashboard-'+version+'.json')
 const source='https://raw.githubusercontent.com/itsanderz/247ctrl/main/release/dashboard-'+version+'.json'
 let closed=false,busy=false,next=null,last=0,current=null,prior=null,invalid=false
 const abort=new AbortController()
 function persist(){
  const tmp=file+'.'+randomUUID()+'.tmp'
  try{
   fs.writeFileSync(tmp,JSON.stringify({last,current,prior}),{mode:0o600,flag:'wx',flush:true})
   fs.renameSync(tmp,file)
  }finally{fs.rmSync(tmp,{force:true})}
 }
 async function send(action,bundle){
  const value=token()
  if(closed||!value)throw Error('No local playback engine')
  const response=await request(base+'/api/maintenance',{
   method:'POST',redirect:'error',signal:AbortSignal.any([abort.signal,AbortSignal.timeout(10000)]),
   headers:{'X-247':'1','X-247-Maintenance':value},body:JSON.stringify({action,bundle})
  })
  if(!response.ok||!(await response.json()).ready)throw Error('Dashboard change rejected')
 }
 async function render(){
  await refresh()
  if(!await healthy())throw Error('Dashboard could not start')
 }
 async function rollback(){
  if(!current)return notify('You are already using the dashboard that came with the app.')
  await send('restore')
  current=prior
  prior=null
  persist()
  await render()
  notify('Previous dashboard restored. Playback stayed connected.')
 }
 async function apply(bundle){
  const sequence=validate(bundle,publicKey,version)
  if(sequence<=last)return
  // Record the attempt before navigation. On an unexpected exit this
  // sequence is quarantined and only the last known good version returns.
  last=sequence
  persist()
  await send('interface',bundle)
  try{await render()}
  catch{
   await send('restore')
   prior=null
   persist()
   await render()
   notify('The new dashboard could not open. The previous one is back.')
   return
  }
  prior=current
  current=bundle
  persist()
  notify('Dashboard updated. Playback stayed connected.')
 }
 async function check(){
  const response=await request(source,{redirect:'error',signal:AbortSignal.any([abort.signal,AbortSignal.timeout(12000)])})
  if(response.status===404)return
  const bundle=await readBundle(response)
  if(validate(bundle,publicKey,version)>last){
   next=bundle
   notify('A dashboard update is ready. Finish editing, then choose Reload dashboard.')
  }
 }
 async function guard(fn){
  if(closed||busy)return
  busy=true
  try{await fn()}
  catch{if(!closed)notify('The dashboard update could not be verified. You can keep working.')}
  finally{busy=false;if(!closed)changed({patchReady:!!next,canRestore:!!current})}
 }
 async function start(){
  if(fs.existsSync(file)){
   try{
    const data=JSON.parse(fs.readFileSync(file,'utf8'))
    if(!Number.isSafeInteger(data.last)||data.last<0)throw Error()
    last=data.last
    if(data.prior)validate(data.prior,publicKey,version)
    if(data.current&&validate(data.current,publicKey,version)>last)throw Error()
    current=data.current
    prior=data.prior
   }catch{invalid=true;throw Error('Damaged cache')}
   if(current){
    // The engine starts with its built-in dashboard. Load only a version
    // that already passed a previous explicit reload on this machine.
    if(prior)await send('interface',prior)
    await send('interface',current)
    try{await render()}catch{await rollback()}
   }
  }
  if(automatic())await check()
 }
 const ready=guard(start)
 const timer=setInterval(()=>{if(!invalid&&automatic())void guard(check)},6*3600000)
 timer.unref()
 return {
  ready,
  reload:()=>guard(async()=>{
   if(!next&&!invalid)await check().catch(()=>notify('Update check unavailable. Reloading your existing dashboard.'))
   if(!next)return render()
   const bundle=next
   next=null
   await apply(bundle)
  }),
  check:()=>guard(check),
  restore:()=>guard(rollback),
  recover:()=>{
   if(closed)return
   // A network check may still be in flight when the renderer crashes.
   // Reload the same local dashboard immediately in that case.
   if(busy)return render().catch(()=>notify('Reopen the dashboard from the tray.'))
   return guard(current?rollback:render)
  },
  close(){closed=true;clearInterval(timer);abort.abort()}
 }
}
module.exports={attach,readBundle,validate}
