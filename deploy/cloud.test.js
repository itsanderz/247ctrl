import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {spawn,execFileSync} from 'node:child_process'
import {createHash,randomBytes} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

import vm from 'node:vm'

const here=new URL('.',import.meta.url)
const kernels=['bin/build-wasm.mjs','bin/build-qr.mjs','bin/build-rank.mjs','bin/rank.cpp','bin/rank.wasm','bin/qr-encode.cpp','bin/qr-encode.wasm']
const read=f=>readFileSync(new URL(f,here),'utf8').replaceAll('\r\n','\n')
test('cloud-init size, syntax, runtime integrity and packed startup',async t=>{
 const script=vm.runInNewContext(read('payload.js')+';cloudInit').replace('__DIGEST__','a'.repeat(64))
 assert.ok(Buffer.byteLength(script)<=32768)
 // Windows' system bash.exe is a WSL launcher, which may have no running VM.
 const gitBash=process.platform==='win32'&&join(execFileSync('git',['--exec-path'],{encoding:'utf8'}).trim(),'../../../bin/bash.exe')
 const bash=gitBash&&existsSync(gitBash)?gitBash:'bash'
 execFileSync(bash,['-n'],{input:script})
 execFileSync(bash,['-n'],{input:read('install.sh')})
 const blob=script.match(/b85decode\('([^']+)'/)[1]
 const files=JSON.parse(execFileSync('python3',['-c','import sys,lzma,base64;sys.stdout.buffer.write(lzma.decompress(base64.b85decode(sys.stdin.buffer.read())))'],{input:blob}))
 for(const path of ['stinger.mjs','twitch.js','package.json','deploy/install.sh'])assert.equal(files[path],read('../'+path))
 assert.doesNotMatch(files['public/dashboard.html'],/href="\/deploy"/)
 assert.match(files['public/dashboard.html'],/id="assistant"/)
 assert.match(files['public/dashboard.js'],/vscode:mcp\/install/)
 const manifest=[...files['deploy/install.sh'].matchAll(/^([a-f0-9]{64})  ([\w./-]+)$/gm)]
 for(const path of ['server.js','relay.js','playlists.mjs','playout.mjs','assistant.mjs','diagnostic-tools.mjs','public/remote.html','public/state.js','public/channel-mode.js','public/channel-mode.css','LICENSE']){
  assert.ok(manifest.some(([, ,asset])=>asset===path),path)
 }
 for(const path of kernels)assert.ok(manifest.some(([, ,asset])=>asset===path),path)
 for(const [,digest,path] of manifest){
  assert.match(path,/^(?:(?:public|bin)\/)?[\w.-]+$/)
  files[path]=path.endsWith('.wasm')?readFileSync(new URL('../'+path,here)):read('../'+path)
  assert.equal(createHash('sha256').update(files[path]).digest('hex'),digest,path)
 }
 const cwd=mkdtempSync(join(tmpdir(),'247-unpacked-'))
 mkdirSync(join(cwd,'public'))
 mkdirSync(join(cwd,'bin'))
 mkdirSync(join(cwd,'deploy'))
 for(const [name,text] of Object.entries(files))writeFileSync(join(cwd,name),text)
 // Exercise lazy imports using only the files the installer assembles.
 execFileSync(process.execPath,['--input-type=module','-e',`
  import {qrSvg} from './qr.mjs'
  import {buildEpg} from './epg.mjs'
  import assert from 'node:assert/strict'
  assert.match(qrSvg('local'),/<svg/)
  const videos=Array.from({length:5000},(_,i)=>({id:i,duration:60}))
  const blocks=[{startHour:0,endHour:24,rule:'top-rated'}]
  assert.equal(buildEpg({videos,blocks,ratings:{4999:{avg:5},4998:{avg:4}}}).slots[1].videoId,4998)
 `],{cwd})
 const base='http://127.0.0.1:33273',issuer=base.replace('http:','https:')
 const app=spawn(process.execPath,['server.js'],{cwd,env:{...process.env,PORT:'33273',BIND:'127.0.0.1',SITE_ONLY:'0',
  DATA_DIR:join(cwd,'data'),PUBLIC_ORIGIN:issuer,ADMIN_DIGEST:'a'.repeat(64)}})
 t.after(async()=>{if(app.exitCode===null){app.kill();await once(app,'exit')}rmSync(cwd,{recursive:true,force:true})})
 await Promise.race([once(app.stdout,'data'),once(app,'exit').then(()=>{throw Error('Packaged app exited before startup')})])
 assert.equal((await fetch(base+'/dashboard')).status,401)
 assert.equal((await fetch(base+'/mcp')).status,401)
 assert.equal((await (await fetch(base+'/.well-known/oauth-protected-resource/mcp')).json()).resource,issuer+'/mcp')
 assert.equal((await (await fetch(base+'/_ready')).json()).ready,true)
 assert.ok(!Object.keys(files).some(p=>/data\/|\.env|token/.test(p)))
})

test('cloud login, cross-origin rejection and restart intent',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'247-cloud-')),secret='247:'+randomBytes(24).toString('hex')
 const env={...process.env,DATA_DIR:dir,PORT:'33261',BIND:'127.0.0.1',SITE_ONLY:'0',
  PUBLIC_ORIGIN:'https://127.0.0.1:33261',ADMIN_DIGEST:createHash('sha256').update(secret).digest('hex'),RESUME_BROADCAST:'1'}
 const headers={Authorization:'Basic '+Buffer.from(secret).toString('base64'),'X-247':'1',Origin:env.PUBLIC_ORIGIN}
 const url='http://127.0.0.1:33261'
 let app
 const start=async()=>{
  app=spawn(process.execPath,['server.js'],{env,stdio:['ignore','pipe','inherit']})
  await once(app.stdout,'data')
 }
 const halt=async()=>{if(app?.exitCode===null){app.kill();await once(app,'exit')}}
 t.after(async()=>{await halt();rmSync(dir,{recursive:true,force:true})})
 const post=(path,data={},h=headers)=>fetch(url+'/api/'+path,{headers:h,method:'POST',body:JSON.stringify(data)})
 const state=async()=> (await fetch(url+'/api/state',{headers})).json()
 await start()
 for(const path of ['/launch.js','/api/receivers','/api/workflow','/workflow.js','/api/state','/dashboard','/source','/api/health','/video/1'])assert.equal((await fetch(url+path)).status,401)
 assert.equal((await fetch(url+'/api/diagnostics',{headers})).status,404)
 assert.equal((await fetch(url+'/_ready')).status,200)
 assert.equal((await post('stop',{}, {...headers,Origin:'https://elsewhere.example'})).status,403)
 assert.equal((await fetch(url+'/dashboard',{headers})).status,200)
 const source=await fetch(url+'/source',{headers})
 assert.equal(source.status,200)
 const archive=Buffer.from(await source.arrayBuffer())
 for(const path of kernels)assert.deepEqual(execFileSync('tar',['xOzf','-',path],{input:archive}),readFileSync(new URL('../'+path,here)),path)
 assert.equal(execFileSync('tar',['xOzf','-','playlists.mjs'],{input:archive,encoding:'utf8'}).replaceAll('\r\n','\n'),read('../playlists.mjs'))
 assert.equal(execFileSync('tar',['xOzf','-','playout.mjs'],{input:archive,encoding:'utf8'}).replaceAll('\r\n','\n'),read('../playout.mjs'))
 assert.equal((await fetch(url+'/api/state',{headers:{Authorization:'Basic YWJj'}})).status,401)
 await halt()
 const file=join(dir,'state.json')
 writeFileSync(file,JSON.stringify({videos:[{id:'fixture'}],outputs:[{id:'o',name:'mock',url:'rtmp://127.0.0.1:33262/live/test'}]}))
 await start()
 assert.equal((await post('start',{test:true})).status,400)
 assert.equal((await state()).jobs.length,0)
 execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=s=160x90:r=25','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','1','-c:v','libx264','-c:a','aac',join(dir,'fixture.mp4')])
 assert.equal((await post('start',{test:true})).status,200)
 await halt();await start()
 assert.equal((await state()).jobs.length,0)
 assert.equal((await post('start')).status,400)
 assert.equal((await post('start',{review:(await state()).review})).status,200)
 await halt();await start()
 assert.equal((await state()).jobs.length,1)
 assert.equal((await post('stop')).status,200)
 await halt();await start()
 assert.equal((await state()).jobs.length,0)
})

test('browser clears credentials before the first provider call and submits only a password digest',async()=>{
 const elements={}
 const document={getElementById:id=>elements[id]??={}}
 const {webcrypto}=await import('node:crypto')
 const window={isSecureContext:true,addEventListener(){}}
 const context=vm.createContext({window,crypto:webcrypto,document,location:{protocol:'https:'},
  btoa,TextEncoder,AbortSignal,setTimeout,installerReady:true,cloudInit:'test __DIGEST__',
  fetch:async(path,opts)=>{
   assert.equal(elements.password.value,'')
   assert.equal(elements.token.value,'')
   if(path.includes('?name='))return {ok:true,json:()=>({servers:[]})}
   assert.equal(JSON.parse(opts.body).user_data,'test '+expected)
   submitted=true
   return {ok:false,status:422}
  }})
 vm.runInContext(read('deploy.js'),context)
 const expected=createHash('sha256').update('247:'+elements.password.value).digest('hex')
 let submitted=false
 elements.token.value='fake'
 elements.confirm.checked=true
 vm.runInContext('quoted=true',context)
 await elements.deploy.onsubmit({preventDefault(){}})
 assert.ok(submitted)
})

test('a missing installer pin blocks credential entry and provisioning',async()=>{
 const elements={}
 const document={getElementById:id=>elements[id]??={}}
 let calls=0
 const context=vm.createContext({document,window:{addEventListener(){}},installerReady:false,
  fetch:async()=>{calls++}})
 vm.runInContext(read('deploy.js'),context)
 assert.equal(elements.token.disabled,true)
 assert.equal(elements.deploy.hidden,true)
 elements.confirm.checked=true
 vm.runInContext('quoted=true',context)
 await elements.deploy.onsubmit({preventDefault(){}})
 assert.equal(calls,0)
})
