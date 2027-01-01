// Run on an isolated host with no existing 247ctrl service.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
// Only the smoke harness can substitute this entry point. Simulate the last
// authorized heartbeat on a disposable service with no destinations.
if(process.parentPort&&process.env.DESKTOP_WATCH_TEST==='1'){
 process.parentPort.on('message',({data})=>{
  if(data!=='pause'&&data!=='freeze')return
  process.parentPort.postMessage({type:'service-heartbeat',automatic:true})
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,data==='pause'?68000:115000)
  process.parentPort.postMessage({type:'resumed'})
 })
 require('./engine.cjs')
 return
}
// Only the parent owns the profile. Chromium keeps locks through Electron's quit event.
if(!process.versions.electron){
 const electron=require('electron')
 const watchdog=process.argv.includes('--watchdog')
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'247-ui-'))
 try{
  const result=require('node:child_process').spawnSync(electron,[__filename],{
   env:{...process.env,DESKTOP_TEST_PROFILE:temp,DESKTOP_WATCH_TEST:watchdog?'1':'0'},
   windowsHide:true,stdio:'inherit',timeout:watchdog?235000:65000
  })
  if(result.error)throw result.error
  process.exitCode=result.status??1
 }finally{
  try{
   fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150})
   console.log('Temporary profile removed after Electron exited')
  }catch(err){
   console.error('Temporary profile cleanup failed:',err.code)
   process.exitCode=1
  }
 }
 return
}
const {app,shell,BrowserWindow,utilityProcess}=require('electron')
process.on('uncaughtException',err=>{console.error(err);app.exit(1)})
const tmp=process.env.DESKTOP_TEST_PROFILE
if(!tmp)throw Error('Run npm run smoke so the parent manages cleanup')
app.setPath('userData',tmp)
process.env.XDG_DATA_HOME=process.env.LOCALAPPDATA=tmp
let opened
shell.openExternal=async url=>{opened=url}
process.env.DESKTOP_SMOKE='1'
const root='http://127.0.0.1:33877'
const watchdog=process.env.DESKTOP_WATCH_TEST==='1',children=[]
let privateBeats=0
const guard=setTimeout(()=>{console.error('Desktop test timed out');app.exit(1)},watchdog?215000:45000)
async function test(){
 const occupied=await fetch(root+'/api/health').then(()=>true,()=>false)
 assert.equal(occupied,false,'Use an idle runner')
 if(watchdog){
  const fork=utilityProcess.fork.bind(utilityProcess)
  utilityProcess.fork=(file,args,options)=>{
   if(file!==path.join(__dirname,'engine.cjs'))return fork(file,args,options)
   const child=fork(children.length?file:__filename,args,options)
   children.push(child)
   child.on('message',m=>{
    if(m?.type==='service-heartbeat'&&m.automatic===false)privateBeats++
   })
   return child
  }
 }
 require('./main.cjs')
 await app.whenReady()
 let view
 for(let i=0;i<100;i++){
  await wait(250)
  view=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL()===root+'/dashboard')
  if(view?.isVisible()&&!view.webContents.isLoading())break
 }
 if(!view)console.error(await BrowserWindow.getAllWindows()[0].webContents.executeJavaScript('document.body.innerText'))
 assert.ok(view?.isVisible(),'Expected a native dashboard window')
 assert.equal(opened,undefined,'The browser should stay closed')
 assert.equal(await view.webContents.executeJavaScript("typeof window.desktop==='undefined'&&typeof require==='undefined'&&!!document.querySelector('#cmFirstPick')"),true)
 const post=async(name,body='{}',headers={})=>{
  const response=await fetch(root+'/api/'+name,{method:'POST',headers:{'X-247':'1',...headers},body})
  assert.equal(response.status,200,name)
  return response
 }
 const state=async()=>await (await fetch(root+'/api/state')).json()
 const clip=await (await post('rehearse')).json()
 assert.ok(clip.frames>=144)
 const initial=await state()
 assert.ok(initial.mode==='idle'&&!initial.outputs.length&&!initial.videos.length)
 await post('upload',Buffer.from(clip.clip,'base64'),{'X-Name':'demo.mp4','X-Prepare':'conform','X-First-Review':initial.review})
 await post('start',JSON.stringify({test:true,review:(await state()).review}))
 try{
  const progress=async()=>{
   const s=await state()
   assert.ok(s.mode==='test'&&!s.outputs.length)
   return s.jobs[0].outputUs||s.jobs[0].frame||0
  }
  const advance=async before=>{
   for(let i=0;i<48;i++){
    await wait(250)
    const next=await progress()
    if(next>before)return next
   }
   throw Error('Private playback did not advance')
  }
  const first=await advance(0)
  const loaded=require('node:events').once(view.webContents,'did-finish-load')
  view.webContents.reload()
  await loaded
  const afterReload=await advance(first)
  console.log('Dashboard reload kept private playback advancing')
  const recovered=require('node:events').once(view.webContents,'did-finish-load')
  view.webContents.forcefullyCrashRenderer()
  await recovered
  assert.equal(await view.webContents.executeJavaScript("!!document.querySelector('#cmFirstPick')"),true)
  await advance(afterReload)
  console.log('Dashboard recovered from renderer crash while playback advanced')
  if(watchdog){
   for(let i=0;i<25&&!privateBeats;i++)await wait(100)
   assert.ok(privateBeats,'No real heartbeat from the managed playback service')
   const child=children[0],before=(await state()).jobs[0]
   const resumed=new Promise((resolve,reject)=>{
    child.on('message',m=>{if(m?.type==='resumed')resolve()})
    child.once('exit',()=>reject(Error('Watchdog interrupted healthy private playback')))
   })
   child.postMessage('pause')
   await resumed
   await wait(500)
   const after=(await state()).jobs[0]
   assert.equal(children.length,1)
   assert.equal(after.started,before.started)
   assert.equal(after.retries,0)
   assert.ok(after.frame-before.frame>1200||after.outputUs-before.outputUs>60000000)
   console.log('Playback advanced through 68 seconds without a dashboard heartbeat')
  }
 }finally{await post('stop')}
 for(let i=0;i<60&&(await state()).jobs.length;i++)await wait(125)
 view.close()
 assert.ok(!view.isVisible())
 assert.equal((await fetch(root+'/api/health')).status,200)
 app.emit('second-instance')
 assert.ok(view.isVisible())
 console.log('Native dashboard, sandbox, private playback, tray background and reopen passed')
 if(watchdog){
  assert.equal(children.length,1)
  const before=await state()
  assert.ok(before.mode==='idle'&&!before.jobs.length&&!before.outputs.length)
  const started=performance.now()
  const reopened=require('node:events').once(view.webContents,'did-finish-load')
  children[0].postMessage('freeze')
  console.log('Waiting for unresponsive utility recovery')
  await reopened
  const elapsed=performance.now()-started
  assert.ok(elapsed>=60000&&elapsed<115000)
  assert.equal(children.length,2)
  const after=await state()
  assert.deepEqual(after.videos.map(v=>v.id),before.videos.map(v=>v.id))
  assert.ok(after.mode==='idle'&&!after.jobs.length&&!after.outputs.length)
  console.log('Watchdog recovered the private library in',Math.round(elapsed),'ms')
 }
 app.quit()
}
test().catch(e=>{console.error(e);app.exit(1)})
app.on('quit',()=>clearTimeout(guard))
