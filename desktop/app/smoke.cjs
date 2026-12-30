// Run on an isolated host with no existing 247ctrl service.
const {app,shell,BrowserWindow}=require('electron')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'247-ui-'))
app.setPath('userData',tmp)
process.env.XDG_DATA_HOME=process.env.LOCALAPPDATA=tmp
let opened
shell.openExternal=async url=>{opened=url}
process.env.DESKTOP_SMOKE='1'
const root='http://127.0.0.1:33877'
const guard=setTimeout(()=>{console.error('Startup timed out');app.exit(1)},45000)
async function test(){
 const occupied=await fetch(root+'/api/health').then(()=>true,()=>false)
 assert.equal(occupied,false,'Use an idle runner')
 require('./main.cjs')
 await app.whenReady()
 await wait(800)
 const view=BrowserWindow.getAllWindows()[0]
 const click=()=>view.webContents.executeJavaScript('document.querySelector("#action").click()')
 await click()
 for(let i=0;i<60&&!opened;i++)await wait(250)
 if(!opened)console.error(await view.webContents.executeJavaScript('document.body.innerText'))
 assert.equal(opened,root+'/dashboard')
 const r=await fetch(root+'/api/rehearse',{method:'POST',headers:{'X-247':'1'},body:'{}'})
 assert.ok((await r.json()).frames>=144)
 view.close()
 assert.ok(!view.isVisible())
 assert.equal((await fetch(root+'/api/health')).status,200)
 app.emit('second-instance')
 assert.ok(view.isVisible())
 console.log('Wizard, private playback, tray background and reopen passed')
 app.quit()
}
test().catch(e=>{console.error(e);app.exit(1)})
app.on('quit',()=>{clearTimeout(guard);fs.rmSync(tmp,{recursive:true,force:true})})
