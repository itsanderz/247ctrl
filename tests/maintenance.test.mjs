import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign,randomBytes} from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {dashboardAssets,verifyInterface,maintenance} from '../src/maintenance.mjs'
import patches from '../desktop/app/interface.cjs'

const {publicKey,privateKey}=generateKeyPairSync('ed25519')
const key=publicKey.export({format:'pem',type:'spki'})
const token=randomBytes(32).toString('hex')
const version=JSON.parse(fs.readFileSync('package.json')).version
function bundle(sequence,override={}){
 const files=Object.fromEntries(dashboardAssets.map(name=>[name,name+' '+sequence]))
 files['dashboard.html']='<script src="/dashboard.js"></script>'
 const payload=JSON.stringify({schema:1,component:'dashboard',version,sequence,files,...override})
 return {payload,signature:sign(null,Buffer.from(payload),privateKey).toString('base64')}
}
test('dashboard patches require the right signature, complete assets and matching engine',()=>{
 const good=bundle(1)
 assert.equal(verifyInterface(good,key,version).sequence,1)
 for(const bad of [{...good,payload:good.payload+' '},bundle(2,{files:{'server.js':'bad'}}),bundle(1,{component:'engine'}),bundle(0),bundle(1,{version:'other'})]){
  assert.throws(()=>verifyInterface(bad,key,version))
 }
 const html=fs.readFileSync('public/dashboard.html','utf8')
 assert.deepEqual([...html.matchAll(/(?:src|href)="\/([\w.-]+\.(?:js|css))"/g)].map(m=>m[1]).sort(),dashboardAssets.filter(x=>!x.endsWith('.html')).sort())
})
test('a restart lease expires and checks the engine again even after an earlier idle check',()=>{
 let time=10,reason=''
 const gate=maintenance({token,key,version,blocker:()=>reason,now:()=>time})
 const prepare=()=>gate.change({action:'prepare'}).ready
 gate.enter()
 assert.equal(prepare(),false)
 gate.leave()
 assert.equal(prepare(),true)
 assert.equal(gate.locked,true)
 time+=90001
 assert.equal(gate.locked,false)
 reason='Autopilot is armed.'
 assert.equal(prepare(),false)
 gate.change({action:'interface',bundle:bundle(2)})
 gate.change({action:'restore'})
 for(const n of [1,2])assert.throws(()=>gate.change({action:'interface',bundle:bundle(n)}),/already processed/)
})
test('isolated desktop engine guards writes and recovers a failed dashboard reload without losing the service',{timeout:45000},async t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'247-maintenance-'))
 const listener=net.createServer().listen(0,'127.0.0.1')
 await once(listener,'listening')
 const {port}=listener.address()
 await new Promise(resolve=>listener.close(resolve))
 const base='http://127.0.0.1:'+port
 const child=spawn(process.execPath,['server.js'],{windowsHide:true,stdio:'ignore',env:{
  ...process.env,PORT:String(port),BIND:'127.0.0.1',SITE_ONLY:'0',PUBLIC_ORIGIN:'',DATA_DIR:path.join(tmp,'data'),
  RESUME_BROADCAST:'0',DESKTOP_MAINTENANCE_TOKEN:token,DESKTOP_UPDATE_PUBLIC_KEY:key
 }})
 const exited=once(child,'exit')
 let client
 t.after(async()=>{
  client?.close()
  if(child.exitCode===null)child.kill()
  await exited
  fs.rmSync(tmp,{force:true,recursive:true,maxRetries:6,retryDelay:150})
 })
 for(let i=0;i<160;i++){
  assert.equal(child.exitCode,null)
  if(await fetch(base+'/api/health').then(()=>true,()=>false))break
  await delay(100)
 }
 const post=(action,headers={},url='/api/maintenance')=>fetch(base+url,{method:'POST',headers:{'X-247':'1','X-247-Maintenance':token,...headers},body:JSON.stringify({action})})
 assert.equal((await post('prepare',{'X-247-Maintenance':'unauthorized'})).status,404)
 assert.equal((await post('prepare',{Origin:base})).status,404)
 const lease=await post('prepare')
 assert.equal(lease.status,200,await lease.text())
 assert.equal((await post('test',{},'/api/start')).status,503)
 assert.equal((await fetch(base+'/api/state')).status,200)
 assert.equal((await post('cancel')).status,200)
 assert.notEqual((await post('test',{},'/api/nonexistent')).status,503)
 const html=()=>fetch(base+'/dashboard').then(r=>r.text())
 const original=await html()
 let candidate=bundle(1),failed=false,renders=0
 const notices=[]
 const attach=()=>patches.attach({
  app:{getVersion:()=>version,getPath:()=>tmp},base,publicKey:key,token:()=>token,automatic:()=>true,
  notify:message=>notices.push(message),refresh:()=>{renders++;return html()},healthy:()=>{const ok=!failed;failed=false;return ok},
  request:async(url,opts)=>{
   if(url.startsWith(base+'/'))return fetch(url,opts)
   assert.equal(opts.headers,undefined)
   assert.equal(opts.redirect,'error')
   return Response.json(candidate)
  }
 })
 client=attach()
 await client.ready
 await client.recover()
 assert.equal(renders,1)
 assert.equal(await html(),original)
 await client.reload()
 assert.match(await html(),/dashboard.js\?ui=1/)
 assert.equal(await fetch(base+'/dashboard.js?ui=1').then(r=>r.text()),'dashboard.js 1')
 assert.notEqual(await fetch(base+'/dashboard.js').then(r=>r.text()),'dashboard.js 1')
 candidate=bundle(2)
 failed=true
 await client.reload()
 assert.match(await html(),/dashboard.js\?ui=1/)
 assert.match(notices.at(-1),/previous one is back/)
 await client.reload()
 assert.match(await html(),/dashboard.js\?ui=1/)
 await client.restore()
 assert.equal(await html(),original)
 client.close()
 client=attach()
 await client.ready
 await client.reload()
 assert.equal(await html(),original)
 assert.equal((await fetch(base+'/api/state')).status,200)
})
