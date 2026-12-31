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

const found={name:'stream-247',labels:{app:'stream247'},public_net:{ipv4:{ip:'192.0.2.1'}}}
const prices=[{location:'fsn1',price_monthly:{gross:'2.50'},price_hourly:{gross:'0.004'}}]
const pricing={currency:'EUR',server_types:[{name:'cx23',prices}],primary_ips:[{type:'ipv4',prices}]}

async function installer(responses,installerReady=true){
 const elements={},events={},calls=[]
 const document={body:{dataset:{}},getElementById:id=>elements[id]??={
  hidden:['deploy','ready','retry','result','recovery'].includes(id),
  value:({region:'fsn1',plan:'cx23'})[id]||'',
  focus(){document.activeElement=this},setAttribute(){},removeAttribute(){}
 }}
 const {webcrypto}=await import('node:crypto')
 const window={isSecureContext:true,addEventListener(k,fn){events[k]=fn},scrollTo(){}}
 const location={protocol:'https:',hash:'#hetzner-installer'}
 const context=vm.createContext({window,crypto:webcrypto,document,location,clearTimeout,
  btoa,TextEncoder,AbortSignal,setTimeout:()=>0,installerReady,cloudInit:'test __DIGEST__',
  fetch:async(path,opts)=>{
   calls.push({path,opts,cleared:!elements.password.value&&!elements.token.value})
   const next=await responses.shift()
   if(next instanceof Error)throw next
   return {ok:typeof next!=='number',status:next,json:async()=>next}
  }})
 vm.runInContext(read('deploy.js'),context)
 const submit=id=>elements[id].onsubmit({preventDefault(){}})
 const check=()=>{elements.token.value='t'.repeat(64);return submit('project')}
 const order=()=>{elements.confirm.checked=true;return submit('deploy')}
 return {elements,calls,check,order,location,events}
}

test('guided setup clears credentials and submits only a password digest after explicit price review',async()=>{
 const installerCard=read('index.html').split('id="installer"')[1].split('</section>')[0]
 assert.match(installerCard,/id="requestTitle"[\s\S]*id="feedback"/)
 const {elements:e,calls,check,order}=await installer([{servers:[]},{pricing},{servers:[]},422])
 await check()
 assert.match(e.price.textContent,/EUR 5.00/)
 assert.equal(e.launch.disabled,true)
 assert.equal(e.password.value.length,32)
 const expected=createHash('sha256').update('247:'+e.password.value).digest('hex')
 e.confirm.checked=true
 e.plan.value='cx33'
 e.plan.onchange()
 assert.equal(e.confirm.checked,false)
 await order()
 assert.equal(calls.length,2)
 e.plan.value='cx23'
 e.plan.onchange()
 await Promise.all([order(),order()])
 assert.deepEqual(calls.map(c=>c.opts.method),['GET','GET','GET','POST'])
 assert.ok(calls.every(c=>c.cleared&&c.opts.credentials==='omit'&&c.opts.redirect==='error'))
 assert.equal(JSON.parse(calls.at(-1).opts.body).user_data,'test '+expected)
 assert.equal(e.recovery.hidden,false)
})

test('project and pricing errors remain retryable without submitting an order',async()=>{
 const {check,order,elements:e,calls}=await installer([403,{servers:[{name:'stream-247'}]},{servers:[]},{},{servers:[]},{pricing},new Error('offline')])
 for(const message of [/permissions/,/taken/,/incomplete prices/]){
  await check()
  assert.match(e.feedback.textContent,message)
  assert.equal(e.token.disabled,false)
  assert.equal(e.deploy.hidden,true)
 }
 await check()
 await order()
 assert.equal(e.token.disabled,false)
 assert.match(e.feedback.textContent,/new password/)
 assert.ok(calls.every(c=>c.opts.method==='GET'))
})

test('leaving guided setup discards pending lookups and generated credentials',async()=>{
 let release
 const stale=new Promise(resolve=>{release=resolve})
 const {events,location,elements:e,check,calls}=await installer([stale,{servers:[]},{pricing}])
 const pending=check()
 location.hash='#choices';events.hashchange()
 location.hash='#hetzner-installer';events.hashchange()
 await check()
 release({servers:[found]})
 await pending
 assert.equal(calls.length,3)
 assert.equal(e.deploy.hidden,false)
 assert.equal(e.result.hidden,true)
 location.hash='#choices';events.hashchange()
 assert.equal(e.password.value,'')
 assert.equal(e.deploy.hidden,true)
})

test('existing, new and concurrently created servers require HTTPS readiness before dashboard access',async()=>{
 for(const mode of ['existing','new','concurrent']){
  const responses=mode==='existing'?[{servers:[found]}]:[{servers:[]},{pricing},
   ...mode==='new'?[{servers:[]},{server:found}]:[{servers:[found]}]]
  const {calls,elements:e,check,order}=await installer([...responses,{ready:false},{ready:true}])
  await check()
  if(mode!=='existing')await order()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(calls.filter(c=>c.opts.method==='POST').length,Number(mode==='new'))
  assert.equal(calls.at(-1).path,'https://192.0.2.1/_ready')
  assert.equal(calls.at(-1).opts.headers,undefined)
  assert.equal(e.dashboard?.href,undefined)
  assert.equal(e.retry.hidden,false)
  if(mode!=='new')assert.match(e.account.textContent,/original password/)
  await e.retry.onclick()
  assert.equal(e.dashboard.href,'https://192.0.2.1/dashboard')
  assert.equal(e.ready.hidden,false)
 }
})

test('after an uncertain order recovery can only look up a server',async()=>{
 const {elements:e,calls,check,order}=await installer([{servers:[]},{pricing},{servers:[]},new Error('lost reply'),{servers:[]},{servers:[found]},{ready:true}])
 await check()
 await order()
 e.find.onclick()
 await check()
 assert.match(e.feedback.textContent,/No server found/)
 await order()
 await check()
 assert.equal(calls.filter(c=>c.opts.method==='POST').length,1)
 assert.equal(e.result.hidden,false)
})

test('a missing installer pin blocks credential entry and provisioning',async()=>{
 const {elements:e,calls,check,order}=await installer([],false)
 assert.equal(e.token.disabled,true)
 assert.equal(e.deploy.hidden,true)
 assert.equal(e.guided.hidden,true)
 await check()
 await order()
 assert.equal(calls.length,0)
})
