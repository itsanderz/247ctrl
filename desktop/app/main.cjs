const {app,Tray,Menu,BrowserWindow,ipcMain,shell,nativeImage,dialog,utilityProcess}=require('electron')
const path=require('node:path')
const fs=require('node:fs')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const {safeToStop,classify}=require('./policy.cjs')
const root=app.isPackaged?path.join(process.resourcesPath,'runtime'):path.resolve(__dirname,'../..')
const port=!app.isPackaged&&process.env.DESKTOP_SMOKE==='1'?'33877':'3247'
const base='http://127.0.0.1:'+port
const env=process.env
const home=app.getPath('home')
const support=process.platform==='win32'?env.LOCALAPPDATA:(env.XDG_DATA_HOME||path.join(home,'.local','share'))
const tools=path.join(support,'247ctrl','tools')
const runtimePath=[path.join(tools,'ffmpeg-9.1-essentials_build','bin'),'/opt/homebrew/bin','/usr/local/bin',env.PATH].join(path.delimiter)
const library=path.join(support,'247ctrl','data')
const config=path.join(app.getPath('userData'),'configured')
let view,tray,engine,quitting=false,stopping=false,updater,pending=false,connected=false
const ui={step:'PRIVATE SETUP',heading:'Let’s set up your channel.',message:'Check video tools and open your private dashboard. Existing Docker and Mac libraries stay in their original locations. Use their original launcher first to connect to them.',service:'Not checked',media:'Not checked',updates:'Manual for this build',action:'Check my computer →',busy:false}
function set(change){
 Object.assign(ui,change)
 if(view&&!view.isDestroyed())view.webContents.send('state',ui)
 if(!tray)return
 tray.setToolTip('247ctrl · '+ui.service)
 tray.setContextMenu(Menu.buildFromTemplate([
  {label:'247ctrl · '+ui.service,enabled:false},
  {label:'Open setup',click:show},
  {label:'Open Mission Control',enabled:connected,click:run},
  {label:'Check for updates',enabled:!!updater,click:checkUpdates},
  {type:'separator'},
  {label:pending?'Quit and update':'Quit 247ctrl',click:exitSafely}
 ]))
}
function show(){view.show();view.focus()}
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
 try{
  for(const name of ['ffmpeg','ffprobe'])await promisify(execFile)(name,['-version'],{env:{...env,PATH:runtimePath},windowsHide:true,timeout:8000})
  return true
 }catch{return false}
}
function retry(message){
 connected=false
 set({step:'SETUP PAUSED',heading:'One more step',service:'Check required',busy:false,action:'Check again →',message})
}
function startEngine(){
 const child=utilityProcess.fork(path.join(root,'server.js'),[],{cwd:root,serviceName:'247ctrl playback',stdio:'ignore',
  env:{...env,PATH:runtimePath,PORT:port,DATA_DIR:library,SITE_ONLY:'0',PUBLIC_ORIGIN:'',ADMIN_DIGEST:'',BIND:'127.0.0.1',OPEN_247:'0',RESUME_BROADCAST:'0'}})
 engine=child
 child.once('exit',()=>{
  if(engine===child)engine=null
  if(!stopping&&!quitting)retry('The playback service stopped. Check free disk space and retry. Your videos are still in your library.')
 })
}
async function run(){
 if(ui.busy||stopping)return
 set({step:'STEP 1 OF 2',heading:'Checking your computer…',message:'Looking for a running dashboard and video tools.',busy:true,action:'Checking…'})
 try{
  let status=await probe()
  if(status==='conflict')return retry('Another service is using port 3247. Close it only if you recognize it, then check again.')
  if(status==='missing')return retry('The existing dashboard needs FFmpeg. Close it, install FFmpeg with ffprobe, then restart.')
  if(status==='free'){
   if(!await toolsReady()){
    set({media:'FFmpeg required'})
    return retry('Install FFmpeg and ffprobe, then check again. Setup help includes instructions for your computer.')
   }
   set({step:'STEP 2 OF 2',heading:'Starting Mission Control…',media:'Ready',service:'Starting',message:'Opening a private connection on this computer.'})
   if(!engine)startEngine()
   for(let i=0;i<40&&engine;i++){
    await new Promise(r=>setTimeout(r,250))
    status=await probe()
    if(status!=='free')break
   }
   if(!engine||status!=='ready')return retry('Mission Control could not start. Check the app folder and available storage, then retry.')
  }
  connected=true
  fs.mkdirSync(path.dirname(config),{recursive:true})
  fs.writeFileSync(config,'ready')
  set({heading:'Your dashboard is ready.',step:'READY',media:'Ready',service:engine?'Running':'Connected to existing app',busy:false,action:'Open Mission Control →',
   message:engine?'Try private demo to check video and audio. The tray keeps playback running when you close this window.':'Keep your original launcher open. This window is connected to your existing dashboard.'})
  await shell.openExternal(base+'/dashboard')
 }catch{retry('Could not open the dashboard. Try http://127.0.0.1:3247/dashboard in your browser.')}
}
async function exitSafely(){
 if(stopping)return
 stopping=true
 try{
  if(engine){
   const state=await get('/api/state')
   if(!safeToStop(state))throw Error()
   const child=engine
   await new Promise((resolve,reject)=>{
    const timer=setTimeout(reject,8000)
    child.once('exit',()=>{clearTimeout(timer);resolve()})
    child.kill()
   })
  }
  quitting=true
  if(pending)updater.quitAndInstall()
  else app.quit()
 }catch{
  stopping=false
  dialog.showMessageBox({message:'Playback is protected',detail:'Stop playback, imports and scheduled jobs in Mission Control before quitting. If the dashboard is unavailable, check the connection first.'})
 }
}
function checkUpdates(){
 if(updater&&!pending)updater.checkForUpdates().catch(()=>set({updates:'Retry later'}))
}
function enableUpdates(){
 if(!app.isPackaged||!['darwin','win32'].includes(process.platform)||!fs.existsSync(path.join(__dirname,'signed-channel.json')))return
 updater=require('electron-updater').autoUpdater
 updater.autoDownload=true
 updater.autoInstallOnAppQuit=false
 updater.on('checking-for-update',()=>set({updates:'Checking…'}))
 updater.on('update-not-available',()=>set({updates:'Up to date'}))
 updater.on('download-progress',p=>set({updates:'Downloading '+Math.round(p.percent)+'%'}))
 updater.on('update-downloaded',()=>{pending=true;set({updates:'Ready when you quit'})})
 updater.on('error',()=>set({updates:'Retry later'}))
 checkUpdates()
 setInterval(checkUpdates,6*3600*1000).unref()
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
  ipcMain.on('loaded',()=>{set({});if(fs.existsSync(config))run()})
  ipcMain.on('run',run)
  ipcMain.on('help',()=>shell.openExternal('https://github.com/itsanderz/247ctrl/blob/main/docs/guide.md#local-setup'))
  view.loadFile(path.join(__dirname,'setup.html'))
  enableUpdates()
 })
}
