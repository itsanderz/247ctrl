// Local desktop bootstrap. No credentials, telemetry or external listeners.
import {spawnSync,spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {createInterface} from 'node:readline/promises'
import {fileURLToPath} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'

process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const env=process.env, windows=process.platform==='win32'
const home=windows?env.LOCALAPPDATA:env.XDG_DATA_HOME||path.join(env.HOME,'.local','share')
const app=path.join(home,'247ctrl'), url='http://127.0.0.1:3247'
const say=text=>console.log('  '+text)
const fail=text=>{throw new Error(text)}
function run(cmd,args,visible=false){
 return spawnSync(cmd,args,{encoding:'utf8',stdio:visible?'inherit':'pipe',timeout:visible?900000:8000})
}
async function approve(question){
 if(env.SETUP_ACCEPT_DOWNLOADS==='1')return true
 const rl=createInterface({input:process.stdin,output:process.stdout})
 try{return /^y(es)?$/i.test((await rl.question('  '+question+' [y/N] then Enter: ')).trim())}
 finally{rl.close()}
}
async function ready(){
 let r
 try{r=await fetch(url+'/api/health',{redirect:'manual',signal:AbortSignal.timeout(2500)})}
 catch(e){
  if(e.cause?.code==='ECONNREFUSED')return false
  fail('Port 3247 is not responding. Wait a moment and try again. No other app was stopped.')
 }
 const state=await r.json().catch(()=>null)
 if(state?.app!=='247')fail('Another app is using port 3247. Close that app or ask your administrator for help.')
 if(!r.ok||!state.ready)fail('247ctrl is already running without its video tools. Stop that copy and reopen the launcher to repair setup.')
 return true
}
function openDashboard(){
 say('Ready  /  '+url+'/dashboard')
 say('On a new channel, choose a short video or select Play sample video.')
 say('Private tests run without a stream key and never send to destinations.')
 if(env.NO_BROWSER==='1')return
 const [cmd,...args]=windows?['rundll32.exe','url.dll,FileProtocolHandler']:['xdg-open']
 const child=spawn(cmd,[...args,url+'/dashboard'],{stdio:'ignore'})
 const fallback=()=>say('Open the dashboard link above in your browser.')
 child.on('error',fallback)
 child.on('exit',code=>{if(code)fallback()})
 child.unref()
}
function hasMedia(){
 return ['ffmpeg','ffprobe'].every(name=>run(name,['-version']).status===0)
}
async function media(){
 if(!windows){
  if(hasMedia())return true
  if(!fs.existsSync('/usr/bin/apt-get'))fail('Install FFmpeg with ffprobe in your software manager, then reopen 247ctrl.')
  if(!await approve('Install FFmpeg and ffprobe using your system package manager?'))return false
  say('Your system may ask for your password. No characters appear as you type.')
  if(run('sudo',['apt-get','install','-y','ffmpeg'],true).status!==0)fail('Install FFmpeg from your software manager, then reopen 247ctrl.')
  return true
 }
 const tools=path.join(app,'tools'), name='ffmpeg-9.1-essentials_build'
 env.PATH=path.join(tools,name,'bin')+path.delimiter+env.PATH
 if(hasMedia())return true
 say('FFmpeg prepares your videos and checks playback. Download size is about 120 MB.')
 if(env.SETUP_MEDIA_APPROVED!=='1'&&!await approve('Install FFmpeg for this user from GyanD on GitHub?'))return false
 fs.mkdirSync(tools,{recursive:true})
 const tmp=fs.mkdtempSync(path.join(tools,'setup-'))
 const zip=path.join(tmp,'video.zip')
 try{
  const source='https://github.com/GyanD/codexffmpeg/releases/download/9.1/'+name+'.zip'
  say('Downloading video tools. You can cancel with Ctrl+C.')
  if(run('curl.exe',['-fL#','--proto','=https','--connect-timeout','15','--retry','2','--max-time','600',source,'-o',zip],true).status!==0)
   fail('Download interrupted. Check your internet connection and try again.')
  say('Checking the download before installing...')
  const digest=createHash('sha256')
  for await(const chunk of fs.createReadStream(zip))digest.update(chunk)
  if(digest.digest('hex')!=='b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd')
   fail('Verification failed. The downloaded video tools were discarded. Retry on a trusted network.')
  if(run('tar.exe',['-xf',zip,'-C',tools],true).status!==0)fail('Could not extract the video tools. Check free space in your user folder and try again.')
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
 return true
}
async function start(){
 if(await ready()){say('Your dashboard is already running. Reopening it now.');openDashboard();return}
 const legacy=fs.existsSync('data/state.json')||fs.existsSync('data/.vault.key')
 const docker=run('docker',['compose','ps','-aq','stream'])
 const prior=docker.status===0&&docker.stdout.trim()
 if(env.SETUP_MODE==='docker'||(!env.SETUP_MODE&&!legacy&&prior)){
  say('2 of 3   Starting the existing Docker library...')
  if(run('docker',['compose','up','-d','--wait','--wait-timeout','90'],true).status!==0)
   fail('Start Docker with Compose and try again. Keep your existing media volume.')
  if(!await ready())fail('Docker is still starting. Wait a minute and try again.')
  say('3 of 3   Docker is ready. Use Docker Desktop or docker compose stop to stop playback.')
  openDashboard()
  return
 }
 const data=path.resolve(env.DATA_DIR||(legacy?'data':path.join(app,'data')))
 if(!legacy&&!env.SETUP_MODE&&!fs.existsSync(data)&&docker.status!==0&&!docker.error){
  say('Docker is installed but unavailable. If your videos are in Docker, start it and reopen 247ctrl.')
  if(!await approve('Continue with a separate native library?'))return
 }
 say('2 of 3   Checking video playback tools...')
 if(!await media()){say('Setup paused. Reopen 247ctrl to finish.');return}
 if(!hasMedia())fail('FFmpeg or ffprobe could not start. Reinstall FFmpeg and try again.')
 say('3 of 3   Starting your private dashboard...')
 say('Library: '+data)
 Object.assign(env,{DATA_DIR:data,BIND:'127.0.0.1',PORT:'3247',SITE_ONLY:'0',RESUME_BROADCAST:'0',OPEN_247:'0'})
 delete env.PUBLIC_ORIGIN
 await import('../server.js')
 for(let i=0;i<40;i++){
  if(await ready()){
   say('Keep this window open during playback. Press Ctrl+C here to stop.')
   openDashboard()
   return
  }
  await delay(250)
 }
 fail('Startup took longer than expected. Check disk space and restart the launcher.')
}
start().catch(e=>{
 const help={EACCES:'Your library folder is not writable. Check permissions and reopen 247ctrl.',EPERM:'Check folder permissions and try again.',ENOSPC:'Free some disk space and try again.'}
 say(help[e.code]||e.message)
 process.exit(1)
})
