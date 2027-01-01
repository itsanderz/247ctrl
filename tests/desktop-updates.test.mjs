import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {EventEmitter} from 'node:events'
import {recovery} from '../desktop/app/recovery.cjs'
import {newer,preferences,signedChannel,protectUpdateRequests,guardedStop,handoff,createUpdates} from '../desktop/app/updates.cjs'

function temporary(t){
 const dir=fs.mkdtempSync(join(tmpdir(),'247-patch-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}))
 return dir
}

test('only signed Windows and Mac packages enable the updater',t=>{
 const file=join(temporary(t),'signed-channel.json')
 const signed=(platform='win32',packaged=true)=>signedChannel({file,platform,packaged})
 assert.equal(signed(),null)
 fs.writeFileSync(file,'not JSON')
 assert.equal(signed(),null)
 fs.writeFileSync(file,'{}')
 assert.ok(signed()&&signed('darwin'))
 assert.equal(signed('linux'),null)
 assert.equal(signed('win32',false),null)
})

test('the updater keeps rollout IDs local through feed requests, redirects and byte ranges',()=>{
 let filter
 const updater={netSession:{webRequest:{onBeforeSendHeaders(listener){filter=listener}}}}
 assert.equal(protectUpdateRequests(updater),true)
 const keep={Accept:'application/json',Range:'bytes=40-79','X-User-Staging-ID-Other':'leave alone'}
 for(const headers of [{'x-user-staging-id':'profile'}, {'X-User-Staging-ID':'profile'}, {}, {'X-USER-STAGING-ID':'profile','x-user-staging-id':'profile'}]){
  const replies=[]
  filter({requestHeaders:{...headers,...keep}},result=>replies.push(result))
  assert.deepEqual(replies,[{requestHeaders:keep}])
 }
})

test('a missing or unusable header filter blocks the updater',()=>{
 assert.equal(protectUpdateRequests({}),false)
 assert.equal(protectUpdateRequests({netSession:{webRequest:{onBeforeSendHeaders(){throw Error('unavailable')}}}}),false)
})

test('update preferences persist and invalid settings never opt the operator into restarts',t=>{
 const dir=temporary(t)
 const pref=preferences(dir)
 assert.deepEqual(pref.get(),{mode:'auto',hour:3})
 pref.save({mode:'window',hour:23})
 assert.deepEqual(preferences(dir).get(),{mode:'window',hour:23})
 for(const hour of [-1,24,0.1,'2'])assert.throws(()=>pref.save({mode:'window',hour}))
 assert.throws(()=>pref.save({mode:'now',hour:1}))
 fs.writeFileSync(join(dir,'update-preferences.json'),'{')
 assert.equal(preferences(dir).get().mode,'manual')
})

function fake(t,mode='auto'){
 const events=[],updater=new EventEmitter(),prefs=preferences(temporary(t))
 const f={events,updater,prefs,date:new Date(2026,1,1,2),checks:0,downloads:0,attempts:[],allowed:false,version:'1.10.0'}
 prefs.save({mode,hour:3})
 updater.checkForUpdates=async()=>{
  f.checks++
  if(f.offline)throw Error('offline')
  return {isUpdateAvailable:f.available!==false,updateInfo:{version:f.version}}
 }
 updater.downloadUpdate=async()=>{
  f.downloads++
  updater.emit('download-progress',{percent:33})
  if(f.failed)throw Error('verification failed')
  updater.emit('update-downloaded',{version:f.reported||f.version})
 }
 f.control=createUpdates({updater,prefs,installed:'1.9.0',notify:v=>events.push(v),
  blocked:v=>f.blocked===v,now:()=>f.date,install:async(v,trigger)=>{
   f.attempts.push([v,trigger]);return f.allowed
  }})
 return Object.assign(f,f.control)
}

test('ordinary updates check quietly, verify, and retry a deferred safe quit',async t=>{
 const f=fake(t)
 await Promise.all([f.check(),f.check()])
 assert.equal(f.checks,1)
 assert.equal(f.downloads,1)
 assert.equal(f.updater.autoInstallOnAppQuit,false)
 assert.equal(f.updater.autoDownload,false)
 assert.ok(f.installOnQuit())
 assert.equal(await f.apply('window'),false)
 assert.equal(await f.apply('quit'),false)
 assert.equal(f.pending(),'1.10.0')
 f.allowed=true
 assert.equal(await f.apply('quit'),true)
 assert.deepEqual(f.attempts,[['1.10.0','quit'],['1.10.0','quit']])
})

test('manual mode requires explicit download and explicit update, even across a normal quit',async t=>{
 const f=fake(t,'manual')
 assert.equal(f.automatic(),false)
 await f.check()
 assert.equal(f.checks,0)
 await f.check(true)
 f.allowed=true
 assert.equal(f.downloads,1)
 assert.equal(await f.apply('quit'),false)
 assert.equal(await f.apply('window'),false)
 assert.equal(await f.apply('button'),true)
})

test('a scheduled hour checks safely in local time and skips missed windows',async t=>{
 const f=fake(t,'window')
 await f.check()
 assert.equal(await f.apply('window'),false)
 assert.deepEqual(f.attempts,[])
 f.date.setHours(3)
 assert.equal(await f.apply('window'),false)
 assert.equal(await f.apply('window'),false)
 assert.equal(f.attempts.length,1)
 f.date.setHours(4)
 f.allowed=true
 assert.equal(await f.apply('window'),false)
 f.date.setDate(2)
 f.date.setHours(3)
 assert.equal(await f.apply('window'),true)
})

test('rollout deferral, failed checks, interrupted downloads and unexpected versions cannot install',async t=>{
 for(const version of ['1.9.0','1.8.9','1.10.0-beta','01.10.1','../3.0.0',null])assert.equal(newer(version,'1.9.0'),false)
 for(const scenario of [{version:'1.8.0'},{available:false},{blocked:'1.10.0'},{offline:true},{failed:true},{reported:'9.0.0'}]){
  const f=Object.assign(fake(t),scenario)
  await f.check()
  await f.check()
  assert.equal(f.checks,1)
  assert.equal(f.pending(),null)
  f.allowed=true
  assert.equal(await f.apply('button'),false)
  assert.deepEqual(f.attempts,[])
  f.date.setHours(8)
  await f.check()
  assert.equal(f.checks,2)
 }
})

test('installer failures before quit are handled even when signature validation is asynchronous',async()=>{
 const app=new EventEmitter(),updater=new EventEmitter()
 for(const kind of ['throw','async','ok']){
  const reopen=kind!=='ok'
  updater.quitAndInstall=(silent,restart)=>{
   assert.equal(silent,true)
   assert.equal(restart,reopen)
   if(kind==='throw')throw Error('missing installer')
   setImmediate(()=>kind==='ok'?app.emit('before-quit'):updater.emit('error',Error('signature failure')))
  }
  const result=handoff(app,updater,reopen)
  if(kind==='ok')await result
  else await assert.rejects(result,/Installer unavailable/)
  assert.equal(updater.autoRunAppAfterInstall,reopen)
  assert.equal(app.listenerCount('before-quit'),0)
  assert.equal(updater.listenerCount('error'),0)
 }
})

test('a maintenance lease closes the gap between state check and stop',async()=>{
 const idle={mode:'idle',jobs:[]}
 const events=[]
 const attempt=overrides=>guardedStop({
  state:async()=>idle,maintenance:async a=>{events.push(a);return true},
  snapshot:async()=>events.push('save'),stop:async()=>events.push('stop'),...overrides
 })
 for(const bad of [null,{mode:'broadcast'},{mode:'test'},{busy:true},{armed:true},{importing:{}},{standby:{}},{jobs:[{}]}]){
  assert.equal(await attempt({state:async()=>bad&&{...idle,...bad}}),false)
 }
 assert.deepEqual(events,[])
 assert.equal(await attempt({maintenance:async a=>{events.push(a);return false}}),false)
 assert.deepEqual(events.splice(0),['prepare','cancel'])
 await assert.rejects(attempt({snapshot:async()=>{throw Error('No space')}}))
 assert.deepEqual(events.splice(0),['prepare','cancel'])
 let at=1
 assert.equal(await attempt({clock:()=>at,snapshot:async()=>{at+=60000}}),false)
 assert.deepEqual(events.splice(0),['prepare','cancel'])
 assert.equal(await attempt(),true)
 assert.deepEqual(events,['prepare','save','stop'])
})

async function checkpoint(t){
 const dir=temporary(t),library=join(dir,'channel'),runtime=join(dir,'runtime')
 fs.mkdirSync(library)
 fs.mkdirSync(runtime)
 const state=join(library,'state.json')
 fs.writeFileSync(state,'{"episodes":42}')
 fs.writeFileSync(join(library,'.vault.key'),'local-test-key')
 fs.writeFileSync(join(library,'show.mp4'),'existing video')
 fs.writeFileSync(join(runtime,'package.json'),'{"version":"1.0.0"}')
 fs.writeFileSync(join(runtime,'server.js'),'previous runtime')
 // Test double for Electron's OS-backed safeStorage.
 const storage={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>b.reverse().toString()}
 const resume=()=>recovery(dir,storage)
 const staged=await resume().stage(runtime,'1.1.0')
 staged.save(library)
 return {state,library,runtime,resume,staged,storage,folder:join(dir,'playback-recovery')}
}
test('first startup commits only a healthy new version and leaves the original media intact',async t=>{
 const f=await checkpoint(t)
 assert.equal(f.resume().begin('1.0.0',f.library),'normal')
 assert.equal(f.resume().begin('1.1.0',f.library),'test')
 f.resume().success('1.1.0')
 assert.equal(f.resume().begin('1.1.0',f.library),'normal')
 assert.equal(fs.readFileSync(join(f.library,'show.mp4'),'utf8'),'existing video')
})

test('a crash during the first launch selects the last working runtime across restarts',async t=>{
 const f=await checkpoint(t)
 assert.equal(f.resume().begin('1.1.0',f.library),'test')
 assert.equal(f.resume().begin('1.1.0',f.library),'recover')
 const old=await f.resume().restore('1.1.0',f.library,()=>assert.fail('Unexpected prompt'))
 assert.equal(old.version,'1.0.0')
 assert.equal(fs.readFileSync(join(old.runtime,'server.js'),'utf8'),'previous runtime')
 fs.writeFileSync(f.state,'{"episodes":43}')
 assert.equal(f.resume().begin('1.1.0',f.library),'recover')
 await f.resume().restore('1.1.0',f.library,()=>assert.fail('Do not rewind later edits'))
 assert.equal(fs.readFileSync(f.state,'utf8'),'{"episodes":43}')
})

test('a failed follow-up installer cannot strand the last working playback version',async t=>{
 const f=await checkpoint(t)
 f.resume().begin('1.1.0',f.library)
 const previous=await f.resume().restore('1.1.0',f.library,()=>false)
 const second=await f.resume().stage(previous.runtime,'1.2.0')
 second.save(f.library)
 assert.equal(f.resume().begin('1.1.0',f.library),'recover')
 const recovered=await f.resume().restore('1.1.0',f.library,()=>false)
 assert.equal(recovered.runtime,previous.runtime)
 const retry=await f.resume().stage(recovered.runtime,'1.2.0')
 retry.save(f.library)
 assert.equal(f.resume().begin('1.2.0',f.library),'test')
 const fallback=await f.resume().restore('1.2.0',f.library,()=>false)
 assert.equal(fallback.version,'1.0.0')
})

test('recovery protects changed settings, requires consent, and blocks altered runtime files',async t=>{
 const f=await checkpoint(t)
 f.resume().begin('1.1.0',f.library)
 fs.writeFileSync(f.state,'{"episodes":1}')
 await assert.rejects(f.resume().restore('1.1.0',f.library,async()=>false))
 assert.equal(fs.readFileSync(f.state,'utf8'),'{"episodes":1}')
 const old=await f.resume().restore('1.1.0',f.library,async()=>true)
 assert.equal(fs.readFileSync(f.state,'utf8'),'{"episodes":42}')
 fs.writeFileSync(join(old.runtime,'server.js'),'modified')
 await assert.rejects(f.resume().restore('1.1.0',f.library,async()=>true))
})

test('an interrupted installer, changed vault or unavailable key storage never rewrites the library',async t=>{
 const f=await checkpoint(t)
 fs.writeFileSync(join(f.library,'.vault.key'),'another-key')
 assert.throws(()=>f.resume().begin('1.1.0',f.library))
 f.staged.abandon()
 assert.equal(f.resume().begin('1.1.0',f.library),'normal')
 const next=await f.resume().stage(f.runtime,'1.2.0')
 f.storage.isEncryptionAvailable=()=>false
 assert.throws(()=>next.save(f.library))
 next.abandon()
 assert.equal(fs.readFileSync(f.state,'utf8'),'{"episodes":42}')
})
