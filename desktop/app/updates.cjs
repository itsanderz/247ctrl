const fs=require('node:fs')
const path=require('node:path')
const {safeToStop}=require('./policy.cjs')
const modes=['auto','window','manual']
const version=/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/
function newer(candidate,installed){
 if(typeof candidate!=='string'||!version.test(candidate)||!version.test(installed))return false
 const prior=installed.split('.')
 for(const [i,n] of candidate.split('.').entries()){
  if(n!==prior[i])return Number(n)>Number(prior[i])
 }
 return false
}
function settings(value){
 if(!modes.includes(value?.mode)||!Number.isInteger(value.hour)||value.hour<0||value.hour>23)throw Error('Invalid update preferences')
 return {mode:value.mode,hour:value.hour}
}
function preferences(dir){
 const file=path.join(dir,'update-preferences.json')
 let value={mode:'auto',hour:3}
 try{value=settings(JSON.parse(fs.readFileSync(file,'utf8')))}
 catch(err){if(err.code!=='ENOENT')value.mode='manual'}
 return {
  get:()=>({...value}),
  save(change){
   const next=settings(change)
   fs.writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600,flush:true})
   fs.renameSync(file+'.tmp',file)
   value=next
  }
 }
}

// All installed updates use the native updater's signature verification.
// A release on GitHub alone must never opt an unsigned build into this channel.
function signedChannel({packaged,platform,store=false,file}){
 if(store||!packaged||!['win32','darwin'].includes(platform))return null
 try{
  const data=JSON.parse(fs.readFileSync(file,'utf8'))
  return data&&typeof data==='object'&&!Array.isArray(data)?data:null
 }catch{return null}
}

// Keep rollout assignment local. Electron uses a dedicated updater session,
// including for redirected feed requests and differential downloads.
function protectUpdateRequests(updater){
 try{
  updater.netSession.webRequest.onBeforeSendHeaders(({requestHeaders},reply)=>{
   for(const key of Object.keys(requestHeaders)){
    if(key.toLowerCase()==='x-user-staging-id')delete requestHeaders[key]
   }
   reply({requestHeaders})
  })
  return true
 }catch{return false}
}

// The final stop decision belongs to the service. A read-only state snapshot
// alone cannot exclude a scheduled start or an import racing the installer.
async function guardedStop({state,maintenance,snapshot,stop,clock=Date.now}){
 if(!safeToStop(await state()))return false
 const requested=clock()
 let stopped=false
 try{
  if(!await maintenance('prepare'))return false
  await snapshot()
  if(clock()-requested>=60000||clock()<requested)return false
  await stop()
  stopped=true
  return true
 }finally{
  if(!stopped)await maintenance('cancel').catch(()=>{})
 }
}

// Windows requests a quit on the next tick. macOS can still reject the
// signature asynchronously before quitting, so keep listening until then.
function handoff(app,updater,reopen){
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(fail,60000)
  function cleanup(){
   clearTimeout(timer)
   app.removeListener('before-quit',done)
   updater.removeListener('error',fail)
  }
  function done(){cleanup();resolve()}
  function fail(){cleanup();reject(Error('Installer unavailable'))}
  app.once('before-quit',done)
  updater.once('error',fail)
  updater.autoRunAppAfterInstall=reopen
  try{updater.quitAndInstall(true,reopen)}catch{fail()}
 })
}

function createUpdates({updater,installed,prefs,notify,install,blocked=()=>false,now=()=>new Date()}){
 let ready=null,downloading=null,checking=false,attempting=false
 let lastCheck=null,lastAttempt=null
 const status=(message)=>notify({updates:message,pending:ready||'',checking:!!(checking||downloading),preferences:prefs.get()})
 const failed=()=>{
  checking=false
  downloading=null
  status(ready?'Ready to install':'Couldn’t check for updates. Try again later.')
 }
 updater.autoDownload=false
 updater.autoInstallOnAppQuit=false
 updater.allowPrerelease=false
 updater.allowDowngrade=false
 updater.on('error',failed)
 updater.on('update-not-available',()=>{if(!ready&&!downloading)status('Up to date')})
 updater.on('download-progress',p=>{
  if(downloading&&Number.isFinite(p.percent))status('Downloading '+Math.round(p.percent)+'%')
 })
 updater.on('update-downloaded',info=>{
  if(!downloading||info.version!==downloading||blocked(info.version))return failed()
  ready=downloading
  downloading=null
  status('Version '+ready+' is ready')
 })
 async function check(explicit=false){
  if(checking||downloading||ready||attempting)return
  const at=now().getTime()
  if(!explicit&&(prefs.get().mode==='manual'||(lastCheck!==null&&at-lastCheck<6*3600000&&at>=lastCheck)))return
  checking=true
  lastCheck=at
  status('Checking for updates…')
  try{
   const result=await updater.checkForUpdates()
   checking=false
   const next=result?.updateInfo?.version
   if(!result?.isUpdateAvailable||!newer(next,installed))return status('Up to date')
   if(blocked(next))return status('Waiting for a corrected version')
   if(!explicit&&prefs.get().mode==='manual')return status('Check when you’re ready')
   downloading=next
   status('Downloading '+next)
   await updater.downloadUpdate()
  }catch{failed()}
 }
 async function apply(trigger){
  if(!ready||attempting||blocked(ready))return false
  const current=prefs.get(),date=now()
  if(trigger==='quit'&&current.mode!=='auto')return false
  if(trigger==='window'){
   if(current.mode!=='window'||date.getHours()!==current.hour)return false
   if(lastAttempt!==null&&date.getTime()-lastAttempt<300000&&date.getTime()>=lastAttempt)return false
   lastAttempt=date.getTime()
  }
  if(!['quit','window','button'].includes(trigger))return false
  attempting=true
  try{
   const started=await install(ready,trigger)
   if(!started)status('Update waiting for a safe restart')
   return started
  }catch{
   status('Update postponed. Your current version is still available.')
   return false
  }finally{attempting=false}
 }
 function configure(value){
  prefs.save(value)
  status(ready?'Ready to install':downloading?'Downloading…':value.mode==='manual'?'Check when you’re ready':'Automatic checks enabled')
  void check()
 }
 return {check,apply,configure,pending:()=>ready,automatic:()=>prefs.get().mode!=='manual',installOnQuit:()=>!!ready&&prefs.get().mode==='auto'}
}
module.exports={newer,preferences,signedChannel,protectUpdateRequests,guardedStop,handoff,createUpdates}
