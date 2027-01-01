const {app,Tray,Menu,BrowserWindow,ipcMain,shell,nativeImage,dialog,utilityProcess,safeStorage}=require('electron')
const path=require('node:path')
const fs=require('node:fs')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const {classify,safeToStop,playbackPool,serviceWatch}=require('./policy.cjs')
const {randomBytes}=require('node:crypto')
const {createUpdates,preferences,signedChannel,protectUpdateRequests,guardedStop,handoff}=require('./updates.cjs')
const {recovery}=require('./recovery.cjs')
const {selectLibrary}=require('./libraries.cjs')
const root=app.isPackaged?path.join(process.resourcesPath,'runtime'):path.resolve(__dirname,'../..')
const isSmoke=!app.isPackaged&&process.env.DESKTOP_SMOKE==='1'
const port=isSmoke?'33877':'3247'
const base='http://127.0.0.1:'+port
const env=process.env
const home=(process.platform==='win32'&&env.USERPROFILE)||app.getPath('home')
const support=process.platform==='win32'?env.LOCALAPPDATA:(env.XDG_DATA_HOME||path.join(home,'.local','share'))
const tools=path.join(support,'247ctrl','tools')
// Windows removes virtualized AppData on MSIX uninstall. Keep the library
// with the user's files so a reinstall can pick up the same channel.
const store=app.isPackaged&&process.platform==='win32'&&process.windowsStore===true
const library=store?path.join(home,'.247ctrl','data'):path.join(support,'247ctrl','data')
const userData=app.getPath('userData')
const signing=signedChannel({packaged:app.isPackaged,platform:process.platform,store,file:path.join(__dirname,'signed-channel.json')})
const backup=signing?recovery(userData,safeStorage):null
const version=app.getVersion()
const crash=require(path.join(root,'src/crash.cjs'))
let dashboard,view,tray,engine,quitting=false,stopping=false,updater,updates,connected=false
let selected,maintenanceToken,patches,activeRoot=root,starting=false,choosing=false,crashes=[]
let lastRecovery=-Infinity
crash.monitor(()=>selected||userData,version,'desktop',()=>starting?'startup':'unknown')
async function reviewCrashes(){
 const events=crash.history(userData)
 if(selected&&selected!==userData)events.push(...crash.history(selected))
 const report=events.map(({group,repeats,mode,exitCode})=>
  group+' · '+mode+' · '+repeats+' occurrence(s)'+(exitCode===null?'':' · exit '+exitCode)).join('\n')
 const result=await dialog.showMessageBox({title:'247ctrl beta',type:'info',message:'Recent crash reports',
  detail:report||'No crashes recorded in the last 14 days.',buttons:report?['Close','Copy report']:['Close'],cancelId:0})
 if(result.response===1)require('electron').clipboard.writeText(report)
}
function serviceEnv(){
 const search=[...(app.isPackaged?[path.join(activeRoot,'media')]:[]),path.join(tools,'ffmpeg-9.1-essentials_build','bin'),'/opt/homebrew/bin','/usr/local/bin',env.PATH]
 return {...Object.fromEntries(Object.entries(env).filter(([k])=>k.toUpperCase()!=='PATH')),PATH:search.join(path.delimiter)}
}
const ui={step:'OPENING YOUR CHANNEL',heading:'Getting your dashboard ready',message:'Checking playback on this computer. Nothing goes live during setup.',service:'Checking',media:'Checking',updates:'Manual updates',action:'Opening…',busy:true}
Object.assign(ui,{version,signed:!!signing,managed:false,pending:'',checking:false,recovered:'',notice:''})
if(store)ui.updates=fs.existsSync(path.resolve(process.resourcesPath,'../../PrivatePreview.txt'))?'Private preview':'Managed by Microsoft Store'
function set(change){
 Object.assign(ui,change)
 if(view&&!view.isDestroyed())view.webContents.send('state',ui)
 if(!tray)return
 const onQuit=updates?.installOnQuit()&&ui.managed&&!ui.switching
 tray.setToolTip('247ctrl · '+ui.service)
 tray.setContextMenu(Menu.buildFromTemplate([
  {label:'247ctrl · '+ui.service,enabled:false},
  {label:'App status',click:showStatus},
  {label:'Review crash reports',click:reviewCrashes},
  {label:'Open Mission Control',enabled:connected,click:show},
  {label:ui.patchReady?'Reload dashboard to update':'Reload dashboard',enabled:connected&&!stopping,click:()=>patches?patches.reload():dashboard?.webContents.reload()},
  {label:'Restore previous dashboard',enabled:connected&&!!patches&&ui.canRestore===true,click:()=>patches?.restore()},
  {label:'Choose a library for next launch…',enabled:!stopping&&!ui.busy&&!ui.recovered,click:pickLibrary},
  ...(store?[]:[{label:'Check for updates',enabled:!!updates&&!ui.checking&&!ui.pending,click:checkUpdates}]),
  ...(ui.pending&&!ui.switching?[{label:'Restart and update',enabled:ui.managed&&!stopping,click:()=>updates.apply('button')}]:[]),
  {type:'separator'},
  ...(onQuit?[{label:'Quit without updating',click:()=>exitSafely(true)}]:[]),
  {label:onQuit?'Quit and update':'Quit 247ctrl',click:()=>exitSafely()}
 ]))
}
function showStatus(){view.show();view.focus()}
function show(){
 if(!connected||!dashboard||dashboard.isDestroyed())return showStatus()
 if(dashboard.isMinimized())dashboard.restore()
 dashboard.show()
 dashboard.focus()
}
function openLink(raw){
 const link=URL.parse(raw)
 if(!link||link.username||link.password)return
 if(link.origin===base||link.protocol==='https:')shell.openExternal(link.href).catch(()=>{})
}
function healthy(){
 return dashboard?.webContents.executeJavaScript("document.readyState==='complete'&&!!document.getElementById('cmFirstPick')")
}
async function openDashboard(){
 if(!dashboard||dashboard.isDestroyed()){
  // The dashboard never receives the setup window's desktop bridge.
  dashboard=new BrowserWindow({width:1390,height:900,minWidth:760,minHeight:520,show:false,
   icon:path.join(__dirname,'icon.png'),backgroundColor:'#0c0b10',autoHideMenuBar:true,
   webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
  dashboard.webContents.setWindowOpenHandler(({url})=>{openLink(url);return {action:'deny'}})
  dashboard.webContents.on('will-navigate',(e,url)=>{
   if(new URL(url).origin!==base||new URL(url).pathname!=='/dashboard'){
    e.preventDefault()
    openLink(url)
   }
  })
  dashboard.webContents.on('will-redirect',e=>e.preventDefault())
  dashboard.webContents.on('render-process-gone',(_,details)=>{
   if(quitting||stopping||starting)return
   if(details?.reason!=='clean-exit')crash.capture(selected||userData,version,'renderer',details?.reason,{exitCode:details?.exitCode})
   crashes=crashes.filter(t=>Date.now()-t<60000)
   crashes.push(Date.now())
   if(crashes.length>2)return retry('The dashboard closed unexpectedly. Your playback service is still running. Try reopening the dashboard.')
   // A renderer crash never stops or replaces the playback process.
   if(patches)patches.recover()
   else dashboard.webContents.reload()
  })
  dashboard.on('close',e=>{
   if(!quitting){
    e.preventDefault()
    dashboard.hide()
    if(!isSmoke&&tray&&process.platform==='win32'&&!tray.isDestroyed())tray.displayBalloon({title:'247ctrl is still running',content:'Reopen 247ctrl from the tray. To close it completely, choose Quit 247ctrl.',noSound:true})
   }
  })
 }
 await dashboard.loadURL(base+'/dashboard')
 if(engine&&!await healthy())throw Error('Dashboard did not initialize')
 patches?.close()
 patches=engine&&signing?.updatePublicKey&&activeRoot===root?require('./interface.cjs').attach({
  app,base,changed:set,token:()=>engine?maintenanceToken:null,
  publicKey:signing.updatePublicKey,automatic:()=>updates?.automatic()??false,
  refresh:()=>dashboard.loadURL(base+'/dashboard'),healthy,notify:message=>set({notice:message})
 }):null
 connected=true
 set({managed:!!engine,busy:false})
 view.hide()
 show()
}

async function get(route){
 const r=await fetch(base+route,{redirect:'error',signal:AbortSignal.timeout(3000)})
 if(!r.ok&&r.status!==503)throw Error('Unavailable')
 return r.json()
}
async function probe(){
 try{return classify(await get('/api/health'))}
 catch(e){return e.cause?.code==='ECONNREFUSED'?'free':'conflict'}
}
async function toolsReady(){
 const bundled=path.join(activeRoot,'media')
 if(app.isPackaged&&!['ffmpeg','ffprobe'].every(f=>fs.existsSync(path.join(bundled,f+(process.platform==='win32'?'.exe':'')))))return false
 try{
  for(const name of ['ffmpeg','ffprobe'])await promisify(execFile)(name,['-version'],{env:serviceEnv(),windowsHide:true,timeout:8000})
  return true
 }catch{return false}
}
function retry(message){
 connected=false
 if(view&&!view.isDestroyed())showStatus()
 set({step:'SETUP PAUSED',heading:'Couldn’t open your dashboard',service:'Paused',busy:false,action:'Try again',message})
}
function startEngine(){
 maintenanceToken=randomBytes(32).toString('hex')
 const child=utilityProcess.fork(path.join(__dirname,'engine.cjs'),[],{cwd:activeRoot,serviceName:'247ctrl playback',stdio:'ignore',
  env:{...serviceEnv(),...playbackPool(env),PORT:port,DATA_DIR:selected,SITE_ONLY:'0',PUBLIC_ORIGIN:'',ADMIN_DIGEST:'',BIND:'127.0.0.1',OPEN_247:'0',RESUME_BROADCAST:'0',
   DESKTOP_MAINTENANCE_TOKEN:maintenanceToken,DESKTOP_UPDATE_PUBLIC_KEY:signing?.updatePublicKey||''}})
 engine=child
 const watch=serviceWatch()
 let recovering=false
 child.on('message',m=>{
  if(m?.type==='service-heartbeat')watch.heartbeat(m.automatic)
 })
 const monitor=setInterval(()=>{
  const now=performance.now()
  if(engine!==child||!connected||quitting||starting||stopping||recovering||now-lastRecovery<300000){
   watch.heartbeat(false)
   return
  }
  const metric=app.getAppMetrics().find(m=>m.pid===child.pid)
  if(!watch.stalled(metric,now))return
  // Never terminate a process by numeric PID. Wait for this specific
  // utility to exit before the normal startup and authorization checks.
  recovering=true
  lastRecovery=now
  if(!child.kill()){
   recovering=false
   set({notice:'Playback is unresponsive. Check the channel before restarting the app.'})
  }
 },5000)
 child.once('exit',exitCode=>{
  clearInterval(monitor)
  if(engine!==child)return
  if(!stopping&&!quitting)crash.capture(selected||userData,version,'service',recovering?'watchdog':'exit',{exitCode})
  patches?.close()
  patches=null
  engine=null
  maintenanceToken=null
  connected=false
  set({managed:false,patchReady:false,canRestore:false})
  if(recovering&&!stopping&&!quitting&&!starting){
   set({busy:false,notice:'Playback stopped responding. Reopening your saved channel.'})
   void run()
   return
  }
  if(!stopping&&!quitting&&!starting)retry('The playback service stopped. Check free disk space and retry. Your videos are still in your library.')
 })
}
function choose(forcePick){
 return selectLibrary({library,userData,home,dialog,parent:view,isSmoke,forcePick})
}
async function pickLibrary(){
 if(stopping||ui.busy||choosing||ui.recovered)return
 choosing=true
 try{
  const picked=await choose(true)
  if(!picked)return
  if(!engine&&!connected){
   selected=picked
   return run()
  }
  set({switching:picked!==selected,notice:picked===selected?'This library is already open.':'Your selected library will open next time. Quit 247ctrl before reopening it.'})
  showStatus()
 }catch{set({notice:'Couldn’t save that library. Check the folder and try again.'});showStatus()}
 finally{choosing=false}
}
async function launchManaged(candidate){
 if(!await toolsReady())throw Error('Missing playback tools')
 set({step:'STEP 2 OF 2',heading:'Starting Mission Control…',media:'Ready',service:'Starting',message:'Opening a private connection on this computer.'})
 startEngine()
 const started=engine
 for(let i=0;i<60&&engine===started;i++){
  await new Promise(r=>setTimeout(r,250))
  const status=await probe()
  if(status==='ready'&&started===engine){
   if(candidate){
    const state=await get('/api/state')
    if(!Array.isArray(state.videos)||!Array.isArray(state.jobs))throw Error('Library unavailable')
   }
   return
  }
  if(status!=='free')break
 }
 throw Error('Service unavailable')
}
async function restore(){
 if(engine&&!await stopManaged())throw Error('Playback is active')
 if(await probe()!=='free')throw Error('Port in use')
 const previous=await backup.restore(version,selected,async()=>{
  const result=await dialog.showMessageBox(view,{type:'question',message:'Restore the settings from before this update?',
   detail:'The new version couldn’t start. Your settings changed after the update. We’ll keep a private copy of those changes and leave your recordings in place.',
   buttons:['Restore settings','Cancel'],defaultId:1,cancelId:1})
  return result.response===0
 })
 activeRoot=previous.runtime
 await launchManaged(false)
 set({recovered:'Restored playback version '+previous.version+'. Your recordings are still in place. We’ll wait for a newer update.'})
}
async function run(){
 if(ui.busy||stopping||starting)return
 if(connected){view.hide();return show()}
 starting=true
 set({step:'STEP 1 OF 2',heading:'Checking your computer…',message:'Looking for a running dashboard and video tools.',busy:true,action:'Checking…'})
 try{
  const status=await probe()
  if(status==='conflict')return retry('Another service is using port 3247. Close it only if you recognize it, then check again.')
  if(status==='missing')return retry('The existing dashboard needs FFmpeg. Close it, install FFmpeg with ffprobe, then restart.')
  let testing=false
  if(status==='free'){
   if(engine)return retry('The playback service is still starting. Give it a moment and try again.')
   selected=selected||await choose(false)
   if(!selected)return retry('Choose your existing library to continue. Your files stay where they are.')
   const phase=backup?.begin(version,selected)||'normal'
   testing=phase==='test'
   if(phase==='recover')await restore()
   else{
    try{await launchManaged(testing)}
    catch(err){
     if(!testing)throw err
     await restore()
     testing=false
    }
   }
  }
  try{await openDashboard()}
  catch(err){
   if(!testing)throw err
   await restore()
   testing=false
   await openDashboard()
  }
  if(testing)backup.success(version)
  set({heading:'Your dashboard is ready.',step:'READY',media:'Ready',service:engine?'Running':'Connected to existing app',busy:false,action:'Open Mission Control',
   message:engine?'Choose Play sample video to check picture and sound before adding a stream key.':'Keep your original launcher open. This window is connected to your existing dashboard.'})
 }catch{
  retry('We couldn’t open your channel. Check that your library drive is connected and has free space. Your original recordings stay in place.')
 }finally{starting=false}
}
async function stopManaged(snapshot=()=>{}){
 const child=engine,token=maintenanceToken
 if(!child||!token)return false
 return guardedStop({
  state:()=>get('/api/state'),
  maintenance:async action=>{
   if(engine!==child)return false
   const response=await fetch(base+'/api/maintenance',{method:'POST',headers:{'X-247':'1','X-247-Maintenance':token},
    body:JSON.stringify({action}),redirect:'error',signal:AbortSignal.timeout(5000)})
   return response.ok&&(await response.json()).ready===true
  },
  snapshot,
  stop:()=>new Promise((resolve,reject)=>{
   if(engine!==child)return reject(Error('Engine changed'))
   const timer=setTimeout(reject,8000)
   child.once('exit',()=>{clearTimeout(timer);resolve()})
   child.kill()
  })
 })
}
function protectedMessage(){
 dialog.showMessageBox({message:'Your channel is protected',detail:'Stop playback and finish media work before quitting. Pause Autopilot and check for upcoming shows. You can keep the app in the tray while you wait.'})
}
async function install(next,trigger){
 if(stopping||starting||choosing||ui.switching||!engine||!connected||!backup)return false
 const scheduled=trigger==='window'
 const canRestart=()=>!scheduled||(!dashboard?.isVisible()&&!view?.isVisible()&&ui.preferences.mode==='window'&&new Date().getHours()===ui.preferences.hour)
 if(!canRestart())return false
 stopping=true
 let checkpoint,started=false
 try{
  const child=engine
  if(!safeToStop(await get('/api/state'))){
   if(!scheduled)protectedMessage()
   return false
  }
  checkpoint=await backup.stage(activeRoot,next)
  if(child!==engine||!canRestart()||!await stopManaged(()=>{
   if(!canRestart())throw Error('Window closed')
   checkpoint.save(selected)
  })){
   if(!scheduled)protectedMessage()
   return false
  }
  quitting=true
  await handoff(app,updater,trigger!=='quit')
  started=true
  return true
 }catch{
  quitting=false
  if(!scheduled)dialog.showMessageBox({message:'Update postponed',detail:'We couldn’t prepare a safe update. Check free disk space and try again. You can still use your current version.'})
  return false
 }finally{
  if(!started){
   stopping=false
   try{checkpoint?.abandon()}catch{set({notice:'The recovery copy was kept on this computer.'})}
   if(!engine&&!quitting)void run()
  }
 }
}
async function exitSafely(skipUpdate=false){
 if(stopping||starting||choosing)return
 if(!skipUpdate&&!ui.switching&&engine&&connected&&updates?.installOnQuit())return updates.apply('quit')
 stopping=true
 try{
  if(engine&&!await stopManaged())throw Error('Channel busy')
  quitting=true
  app.quit()
 }catch{
  stopping=false
  protectedMessage()
 }
}
function checkUpdates(){
 showStatus()
 void updates?.check(true)
 void patches?.check()
}
function enableUpdates(){
 if(!signing)return
 updater=require('electron-updater').autoUpdater
 if(!protectUpdateRequests(updater)){
  set({updates:'Update checks paused',notice:'The private update check couldn’t start. Reopen the app to try again.'})
  return
 }
 const prefs=preferences(userData)
 updates=createUpdates({updater,prefs,installed:version,notify:set,install})
 set({preferences:prefs.get(),updates:prefs.get().mode==='manual'?'Check when you’re ready':'Checking…'})
 void updates.check()
 setInterval(()=>{
  if(!stopping&&!quitting){
   void updates.check()
   void updates.apply('window')
  }
 },60000).unref()
}
if(!app.requestSingleInstanceLock())app.quit()
else{
 app.on('second-instance',()=>view&&show())
 app.on('activate',()=>view&&show())
 app.on('before-quit',e=>{if(!quitting){e.preventDefault();exitSafely()}})
 app.whenReady().then(()=>{
  const icon=nativeImage.createFromPath(path.join(__dirname,'icon.png'))
  tray=new Tray(icon.resize({width:20,height:20}))
  tray.on('click',show)
  view=new BrowserWindow({width:570,height:725,minWidth:440,minHeight:560,backgroundColor:'#0c0b10',autoHideMenuBar:true,icon,
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
  view.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  view.webContents.on('will-navigate',e=>e.preventDefault())
  view.on('close',e=>{if(!quitting){e.preventDefault();view.hide()}})
  ipcMain.on('loaded',e=>{if(e.sender===view.webContents){set({busy:false});run()}})
  ipcMain.on('run',e=>{if(e.sender===view.webContents)run()})
  ipcMain.on('update', (e,action,value)=>{
   if(e.sender!==view.webContents||!updates||stopping)return
   if(action==='check')checkUpdates()
   else if(action==='reload'&&engine&&ui.patchReady)void patches?.reload().then(show)
   else if(action==='install'&&engine)void updates.apply('button')
   else if(action==='preferences'){
    try{updates.configure(value);set({notice:'Update preference saved.'})}
    catch{set({notice:'Couldn’t save the update preference. Your previous choice still applies.'})}
   }
  })
  ipcMain.on('help',e=>e.sender===view.webContents&&shell.openExternal('https://github.com/itsanderz/247ctrl/blob/main/docs/guide.md#local-setup'))
  view.webContents.session.setPermissionRequestHandler((contents,permission,reply)=>reply(false))
  view.loadFile(path.join(__dirname,'setup.html'))
  enableUpdates()
 })
}
