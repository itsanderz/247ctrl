import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {setTimeout as delay} from 'node:timers/promises'
import {spawn,spawnSync,execFileSync} from 'node:child_process'
import {createHash,randomBytes} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {request as httpsRequest} from 'node:https'

import vm from 'node:vm'

const here=new URL('.',import.meta.url)
const kernels=['src/archive-media.mjs','src/whisper-setup.mjs','src/archive-search.mjs','src/editorial.mjs','src/scheduling.mjs','bin/build-fit.mjs','bin/fit.cpp','bin/fit.wasm','bin/build-wasm.mjs','bin/build-qr.mjs','bin/build-rank.mjs','bin/rank.cpp','bin/rank.wasm','bin/qr-encode.cpp','bin/qr-encode.wasm']
const read=f=>readFileSync(new URL(f,here),'utf8').replaceAll('\r\n','\n')
// Windows' system bash.exe is a WSL launcher, which may have no running VM.
const gitBash=process.platform==='win32'&&join(execFileSync('git',['--exec-path'],{encoding:'utf8'}).trim(),'../../../bin/bash.exe')
const bash=gitBash&&existsSync(gitBash)?gitBash:'bash'

// Fixed 33xxx ports can already belong to outbound connections on Linux CI.
// Keep delayed listeners reserved until the child process takes over.
async function reserveLoopback(t){
 const server=createServer(socket=>socket.destroy()).listen(0,'127.0.0.1')
 await once(server,'listening')
 const release=async()=>{
  if(!server.listening)return
  const closed=once(server,'close')
  server.close()
  await closed
 }
 t.after(release)
 return {port:server.address().port,release}
}

// Ubuntu CI exercises the installer’s actual virtual host on unprivileged
// loopback ports. Trust only this fixture certificate, including its IP SAN.
async function proxyFixture(t,cwd,script,appPort){
 const cert=join(cwd,'fixture.crt'),key=join(cwd,'fixture.key')
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
  '-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore'})
 const ca=readFileSync(cert)
 const proxy=await reserveLoopback(t)
 const listen='listen 127.0.0.1:'+proxy.port+' ssl;'
 const host=script.split("stream247.conf.tmp <<'NGINX'\n")[1].split('\nNGINX')[0]
  .replace('listen 443 ssl;',listen)
  .replace('/etc/letsencrypt/live/stream247/fullchain.pem',cert)
  .replace('/etc/letsencrypt/live/stream247/privkey.pem',key)
  .replaceAll('127.0.0.1:3247','127.0.0.1:'+appPort)
 assert.ok(host.includes(listen))
 writeFileSync(join(cwd,'nginx.conf'),`daemon off; pid nginx.pid; error_log stderr;
 events {}
 http {
  access_log off;
  client_body_temp_path body;
  proxy_temp_path proxy;
  fastcgi_temp_path fastcgi;
  uwsgi_temp_path uwsgi;
  scgi_temp_path scgi;
  ${host}
 }`)
 await proxy.release()
 const nginx=spawn(process.env.TEST_NGINX,['-p',cwd+'/','-c','nginx.conf','-e','stderr'],{cwd,stdio:'inherit'})
 await once(nginx,'spawn')
 t.after(async()=>{if(nginx.exitCode===null&&nginx.kill())await once(nginx,'exit')})
 const send=(path,{method='GET',headers={},body}={})=>new Promise((resolve,reject)=>{
  const req=httpsRequest({host:'127.0.0.1',port:proxy.port,path,method,ca,agent:false,headers},res=>{
   const chunks=[]
   res.on('data',chunk=>chunks.push(chunk))
   res.on('error',reject)
   res.on('end',()=>resolve(new Response(Buffer.concat(chunks),{status:res.statusCode,headers:res.headers})))
  })
  req.on('error',reject)
  req.setTimeout(15000,()=>req.destroy(Error('Local TLS proxy timeout')))
  req.end(body)
 })
 for(let i=0;i<50;i++){
  try{
   const ready=await send('/_ready')
   assert.equal(ready.headers.get('access-control-allow-origin'),'*')
   assert.equal((await ready.json()).ready,true)
   return send
  }catch(e){
   if(e.code!=='ECONNREFUSED'||nginx.exitCode!==null)throw e
   await new Promise(resolve=>setTimeout(resolve,100))
  }
 }
 throw Error('The packaged TLS proxy did not start')
}

test('interrupted setup retries after cloud-final without blocking multi-user startup',()=>{
 const script=vm.runInNewContext(read('payload.js')+';cloudInit')
 const unit=script.split("install247.service <<'UNIT'\n")[1].split('\nUNIT')[0]
 // Ubuntu orders cloud-final after multi-user.target. If multi-user also
 // waits for our installer, systemd can drop the installer to break the cycle.
 assert.match(unit,/^After=.*\bcloud-final\.service\b/m)
 assert.match(unit,/^WantedBy=cloud-init\.target$/m)
 assert.doesNotMatch(unit,/^(?:WantedBy|RequiredBy|Before)=.*\bmulti-user\.target\b/m)
 assert.match(script,/^systemctl enable install247\.service\nsystemctl start --no-block install247\.service$/m)
 assert.match(read('install.sh'),/^systemctl disable install247\.service$/m)
})

test('package setup repairs interrupted unpacking and blocks startup on unresolved errors',t=>{
 const root=mkdtempSync(join(tmpdir(),'247-packages-'))
 t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:5}))
 const section=read('install.sh').match(/^# Begin package setup\n([\s\S]*?)^# End package setup$/m)
 assert.ok(section,'expected the installer package section')
 // Run the actual control flow with only Bash builtins and fake package tools.
 const input=`set -euo pipefail
PATH=/nonexistent
dpkg(){
 case "$*" in
  --audit)
   echo audit >>calls
   if [[ $mode == warning && ! -e configured || $mode == dirty && -e installed ]]; then
    echo 'package only partly installed'
   fi ;;
  '--configure -a')
   echo configure >>calls
   if [[ ( $mode == dependencies || $mode == repairFails ) && ! -e repaired ]]; then return 1; fi
   : >configured ;;
  *) exit 90 ;;
 esac
}
apt-get(){
 case " $* " in
  *' --fix-broken '*)
   echo repair >>calls
   [[ " $* " == *' --no-remove '* ]] || exit 91
   [[ $mode != repairFails ]] || return 100
   : >repaired ;;
  *' update '*) echo update >>calls ;;
  *' install '*) echo install >>calls; : >installed ;;
  *' check '*) echo check >>calls; [[ $mode != checkFails ]] || return 100 ;;
  *) exit 92 ;;
 esac
}
${section[1].replaceAll('/var/lib/dpkg/updates/','./')}
echo ready >>calls
`
 function run(mode,expected=0,journal=false){
  const cwd=join(root,mode)
  mkdirSync(cwd)
  if(journal)writeFileSync(join(cwd,'0001'),'pending')
  const r=spawnSync(bash,[],{cwd,input,encoding:'utf8',env:{...process.env,mode}})
  if(r.error)throw r.error
  assert.equal(r.signal,null)
  const calls=readFileSync(join(cwd,'calls'),'utf8').trim().split(/\s+/)
  assert.equal(r.status,expected,mode+' '+calls+' '+r.stderr)
  assert.equal(calls.includes('ready'),expected===0,mode)
  return calls
 }
 const clean=run('clean')
 assert.ok(clean.includes('install')&&clean.includes('check')&&clean.includes('audit'))
 assert.ok(!clean.includes('configure')&&!clean.includes('repair'))
 assert.ok(run('warning').includes('configure'))
 assert.deepEqual(run('dependencies',0,true).filter(x=>['configure','repair'].includes(x)),['configure','repair','configure'])
 assert.equal(run('repairFails',100,true).at(-1),'repair')
 assert.ok(run('dirty',1).includes('install'))
 assert.ok(run('checkFails',100).includes('check'))
})

test('certificate retry honors the issuer deadline through a reboot without opening HTTPS early',t=>{
 const cwd=mkdtempSync(join(tmpdir(),'247-order-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true,maxRetries:5}))
 const installer=read('install.sh')
 const early=installer.match(/^cd \/opt\/247\n([\s\S]*?)^ip=\$\(ip /m)
 assert.ok(early)
 assert.ok(installer.indexOf('retry=.cert-retry')<installer.indexOf('# Begin package setup'))
 const section=installer.match(/^# Begin certificate setup\n([\s\S]*?)^# End certificate setup$/m)
 assert.ok(section)
 const script=`set -euo pipefail
ip=192.0.2.1
date(){
 if [[ $1 == +%s ]]; then echo "$now"; else command date "$@"; fi
}
systemd-run(){
 [[ $* == *"systemctl start --no-block install247.service"* ]]
  [[ $* == *"systemctl reset-failed install247.service"* ]]
  [[ $* == *"--timer-property=AccuracySec=1s"* ]]
 echo "$1" >>calls
  if [[ $mode == timerFails ]]; then return 23; fi
}
certbot(){
 echo order >>calls
 case "$mode" in
  limited) echo 'too many certificates, retry after 2030-01-01 00:00:00 UTC: see documentation' >&2; return 1 ;;
  error) echo 'challenge failed' >&2; return 1 ;;
 esac
}
 ${early[1]}
 echo network >>calls
 ${section[1].replace('tools/bin/certbot','certbot')}
echo ready >>calls`
 const due=Date.UTC(2030,0,1)/1000
 function run(mode,now,status=0){
  writeFileSync(join(cwd,'calls'),'')
  const r=spawnSync(bash,[],{cwd,input:script,encoding:'utf8',env:{...process.env,now:String(now),mode}})
  assert.equal(r.status,status,r.stderr)
  return readFileSync(join(cwd,'calls'),'utf8').trim().split(/\s+/)
 }
 assert.deepEqual(run('limited',due-7200),['network','order','--on-active=7200s'])
 assert.deepEqual(run('timerFails',due-600,23),['--on-active=600s'])
 assert.equal(readFileSync(join(cwd,'.cert-retry'),'utf8').trim(),String(due))
 assert.deepEqual(run('limited',due-300),['--on-active=300s'])
 assert.deepEqual(run('limited',due-1),['--on-active=5s'])
 assert.deepEqual(run('success',due),['network','order','ready'])
 assert.equal(existsSync(join(cwd,'.cert-retry')),false)
 assert.deepEqual(run('error',due+60,1),['network','order'])
})

test('installer reuses verified assets and preserves the previous file until a valid retry',t=>{
 const cwd=mkdtempSync(join(tmpdir(),'247-assets-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true,maxRetries:5}))
 mkdirSync(join(cwd,'public'))
 const current=join(cwd,'public','app.js'),cached=join(cwd,'server.js')
 writeFileSync(cached,'verified')
 writeFileSync(current,'previous')
 const hash=text=>createHash('sha256').update(text).digest('hex')
 const loop=read('install.sh').match(/^while read -r digest asset; do\n[\s\S]*?^done <<<"\$manifest"$/m)
 assert.ok(loop,'expected the installer asset loop')
 // Run the production loop against local files, intercepting every transfer.
 const input=`set -euo pipefail
manifest='${hash('verified')}  server.js
${hash('replacement')}  public/app.js'
curl(){
 printf '%s\\n' "$asset" >>requests
 while [ "$1" != -o ]; do shift; done
 case "$mode" in
  interrupted) printf partial >"$2"; return 18 ;;
  corrupt) printf corrupt >"$2" ;;
  valid) printf replacement >"$2" ;;
 esac
}
${loop[0]}
`
 function run(mode,downloads){
  writeFileSync(join(cwd,'requests'),'')
  const result=spawnSync(bash,[],{cwd,input,encoding:'utf8',env:{...process.env,mode}})
  if(result.error)throw result.error
  assert.equal(result.signal,null)
  assert.equal(readFileSync(join(cwd,'requests'),'utf8').trim(),downloads)
  assert.equal(readFileSync(cached,'utf8'),'verified')
  return result
 }
 for(const mode of ['interrupted','corrupt']){
  assert.notEqual(run(mode,'public/app.js').status,0)
  assert.equal(readFileSync(current,'utf8'),'previous')
 }
 const retry=run('valid','public/app.js')
 assert.equal(retry.status,0,retry.stderr)
 assert.equal(readFileSync(current,'utf8'),'replacement')
 assert.equal(run('interrupted','').status,0)
})

test('cloud-init size, syntax, runtime integrity and packed startup',async t=>{
 const script=vm.runInNewContext(read('payload.js')+';cloudInit').replace('__DIGEST__','a'.repeat(64))
 assert.ok(Buffer.byteLength(script)<32768)
 execFileSync(bash,['-n'],{input:script})
 execFileSync(bash,['-n'],{input:read('install.sh')})
 const blob=script.match(/b85decode\('([^']+)'/)[1]
 const files=JSON.parse(execFileSync('python3',['-c','import sys,lzma,base64;sys.stdout.buffer.write(lzma.decompress(base64.b85decode(sys.stdin.buffer.read())))'],{input:blob}))
 for(const path of ['src/stinger.mjs','src/twitch.js','package.json','deploy/install.sh'])assert.equal(files[path],read('../'+path))
 assert.doesNotMatch(files['public/dashboard.html'],/href="\/deploy"/)
 assert.match(files['public/dashboard.html'],/id="assistant"/)
 const manifest=[...files['deploy/install.sh'].matchAll(/^([a-f0-9]{64})  ([\w./-]+)$/gm)]
 for(const path of ['server.js','src/relay.js','src/playlists.mjs','src/playout.mjs','src/assistant.mjs','src/diagnostic-tools.mjs','public/remote.html','public/dashboard.js','public/state.js','public/channel-mode.js','public/channel-mode.css','LICENSE']){
  assert.ok(manifest.some(([, ,asset])=>asset===path),path)
 }
 for(const path of kernels)assert.ok(manifest.some(([, ,asset])=>asset===path),path)
 for(const [,digest,path] of manifest){
  assert.match(path,/^(?:(?:public|bin|src)\/)?[\w.-]+$/)
  files[path]=/\.(wasm|woff2)$/.test(path)?readFileSync(new URL('../'+path,here)):read('../'+path)
  assert.equal(createHash('sha256').update(files[path]).digest('hex'),digest,path)
 }
 assert.equal(files['public/dashboard.js'],read('../public/dashboard.js'))
 assert.match(files['public/dashboard.js'],/vscode:mcp\/install/)
 const cwd=mkdtempSync(join(tmpdir(),'247-unpacked-'))
 mkdirSync(join(cwd,'public'))
 mkdirSync(join(cwd,'bin'))
 mkdirSync(join(cwd,'src'))
 mkdirSync(join(cwd,'deploy'))
 for(const [name,text] of Object.entries(files))writeFileSync(join(cwd,name),text)
 // Exercise lazy imports using only the files the installer assembles.
 execFileSync(process.execPath,['--input-type=module','-e',`
  import {qrSvg} from './src/qr.mjs'
  import {buildEpg} from './src/epg.mjs'
  import {fitSchedule} from './src/scheduling.mjs'
  import {searchArchive} from './src/archive-search.mjs'
  import assert from 'node:assert/strict'
  assert.match(qrSvg('local'),/<svg/)
  const pool=[{id:'a',name:'Show',duration:60}]
  assert.deepEqual(fitSchedule(pool,{seconds:60}).ids,['a'])
  const hits=await searchArchive({dir:'.',videos:pool,query:'show'})
  assert.equal(hits.results[0].id,'a')
  const videos=Array.from({length:5000},(_,i)=>({id:i,duration:60}))
  const blocks=[{startHour:0,endHour:24,rule:'top-rated'}]
  assert.equal(buildEpg({videos,blocks,ratings:{4999:{avg:5},4998:{avg:4}}}).slots[1].videoId,4998)
 `],{cwd})
 const packed=await reserveLoopback(t)
 const base='http://127.0.0.1:'+packed.port,issuer=process.env.TEST_NGINX?'https://127.0.0.1':base.replace('http:','https:')
 const login='247:'+randomBytes(24).toString('hex')
 const headers={Authorization:'Basic '+Buffer.from(login).toString('base64'),'X-247':'1',Origin:issuer}
 await packed.release()
 const app=spawn(process.execPath,['server.js'],{cwd,env:{...process.env,PORT:String(packed.port),BIND:'127.0.0.1',SITE_ONLY:'0',
  DATA_DIR:join(cwd,'data'),PUBLIC_ORIGIN:issuer,ADMIN_DIGEST:createHash('sha256').update(login).digest('hex')}})
 t.after(async()=>{if(app.exitCode===null){app.kill();await once(app,'exit')}})
 await Promise.race([once(app.stdout,'data'),once(app,'exit').then(()=>{throw Error('Packaged app exited before startup')})])
 let send
 try{
  send=process.env.TEST_NGINX?await proxyFixture(t,cwd,files['deploy/install.sh'],packed.port):(path,opts)=>fetch(base+path,opts)
 }finally{t.after(()=>rmSync(cwd,{recursive:true,force:true}))}
 assert.equal((await send('/dashboard')).status,401)
 assert.equal((await send('/dashboard',{headers})).status,200)
 for(const path of ['/archive.js','/archive.css','/api/archive','/api/program','/api/chat','/api/desk']){
  assert.equal((await send(path)).status,401,path)
  const response=await send(path,{headers})
  assert.equal(response.status,200,path)
  if(path.startsWith('/api/'))assert.ok(await response.json(),path)
  else assert.ok((await response.text()).length>0,path)
 }
 assert.equal((await send('/mcp')).status,401)
 assert.equal((await (await send('/.well-known/oauth-protected-resource/mcp')).json()).resource,issuer+'/mcp')
 assert.equal((await (await send('/_ready')).json()).ready,true)
 const shell=files['public/sw.js'].match(/const SHELL=\[([\s\S]*?)\]/)[1]
 for(const [,asset] of shell.matchAll(/'(\/[^']+)'/g)){
  const response=await send(asset,{headers})
  assert.equal(response.status,200,asset)
  if(asset.endsWith('.woff2'))assert.equal(response.headers.get('content-type'),'font/woff2')
  assert.ok((await response.arrayBuffer()).byteLength>0,asset)
 }
 const post=(path,body='{}',extra={})=>send('/api/'+path,{method:'POST',headers:{...headers,...extra},body})
 const state=async()=> (await send('/api/state',{headers})).json()
 assert.deepEqual((await state()).videos,[])
 const demo=await post('rehearse')
 assert.equal(demo.status,200)
 const mp4=Buffer.from((await demo.json()).clip,'base64')
 const first=await post('upload',mp4,{'X-Name':'First.mp4','X-Prepare':'conform','X-First-Review':(await state()).review})
 assert.equal(first.status,200)
 const {id}=await first.json()
 const saved=await state()
 assert.deepEqual(saved.videos.map(v=>v.id),[id])
 const preview=await send('/video/'+id,{headers:{...headers,Range:'bytes=0-15'}})
 assert.equal(preview.status,206)
 assert.deepEqual(Buffer.from(await preview.arrayBuffer()),mp4.subarray(0,16))
 assert.equal((await post('start',JSON.stringify({test:true,review:saved.review}))).status,200)
 // Ubuntu's stream-copy mode can report out_time_us without frame counters.
 // Require progress across samples, including a full pass through the demo.
 let playing,advanced=false
 const samples=[]
 for(let i=0;i<40;i++){
  playing=await state()
  const job=playing.jobs[0]
  const sample={frame:job?.frame||0,us:job?.outputUs||0}
  if(sample.frame||sample.us)samples.push(sample)
  if(samples.length>1&&(sample.frame-samples[0].frame>72||sample.us-samples[0].us>3e6)){
   advanced=true
   break
  }
  await new Promise(resolve=>setTimeout(resolve,250))
 }
 assert.equal(playing.outputs.length,0)
 assert.ok(advanced,'private playout must advance, last progress '+JSON.stringify(samples.at(-1))+' status '+playing.jobs[0]?.status)
 assert.equal((await post('stop')).status,200)
 // Stop acknowledges the signal before the FFmpeg child exits.
 for(let i=0;i<40&&(await state()).jobs.length;i++)await new Promise(resolve=>setTimeout(resolve,125))
 assert.equal((await state()).jobs.length,0)
 assert.ok(!Object.keys(files).some(p=>/data\/|\.env|token/.test(p)))
})

test('cloud login, cross-origin rejection and restart intent',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'247-cloud-')),secret='247:'+randomBytes(24).toString('hex')
 const appSocket=await reserveLoopback(t),rtmp=await reserveLoopback(t)
 const env={...process.env,DATA_DIR:dir,PORT:String(appSocket.port),BIND:'127.0.0.1',SITE_ONLY:'0',
  PUBLIC_ORIGIN:'https://127.0.0.1:'+appSocket.port,ADMIN_DIGEST:createHash('sha256').update(secret).digest('hex'),RESUME_BROADCAST:'1'}
 const headers={Authorization:'Basic '+Buffer.from(secret).toString('base64'),'X-247':'1',Origin:env.PUBLIC_ORIGIN}
 const url='http://127.0.0.1:'+appSocket.port
 let app
 const start=async()=>{
  app=spawn(process.execPath,['server.js'],{env,stdio:['ignore','pipe','inherit']})
  await Promise.race([once(app.stdout,'data'),once(app,'exit').then(()=>{throw Error('Cloud app exited before startup')})])
 }
 const halt=async()=>{if(app?.exitCode===null){app.kill();await once(app,'exit')}}
 t.after(async()=>{await halt();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
 const post=(path,data={},h=headers)=>fetch(url+'/api/'+path,{headers:h,method:'POST',body:JSON.stringify(data)})
 const state=async()=> (await fetch(url+'/api/state',{headers})).json()
 await appSocket.release()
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
 assert.equal(execFileSync('tar',['xOzf','-','src/playlists.mjs'],{input:archive,encoding:'utf8'}).replaceAll('\r\n','\n'),read('../src/playlists.mjs'))
 assert.equal(execFileSync('tar',['xOzf','-','src/playout.mjs'],{input:archive,encoding:'utf8'}).replaceAll('\r\n','\n'),read('../src/playout.mjs'))
 assert.equal((await fetch(url+'/api/state',{headers:{Authorization:'Basic YWJj'}})).status,401)
 await halt()
 const file=join(dir,'state.json')
 const fixture={videos:[{id:'fixture'}],outputs:[{id:'o',name:'mock',url:'rtmp://127.0.0.1:'+rtmp.port+'/live/test'}]}
 const saved=()=>JSON.parse(readFileSync(file,'utf8'))
 // A missing clip during restart must not leave a latent broadcast that
 // targets destinations edited by the operator while the room looks idle.
 writeFileSync(file,JSON.stringify({...fixture,broadcast:true,switchPlan:{
  before:['fixture'],after:JSON.stringify(['fixture']),at:Date.now()+120000,auto:false,test:false
 }}))
 await start()
 assert.equal(saved().broadcast,false)
 assert.equal(saved().switchPlan,undefined)
 assert.equal((await post('start',{test:true})).status,400)
 assert.equal((await state()).jobs.length,0)
 execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=s=160x90:r=25','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','1','-c:v','libx264','-c:a','aac',join(dir,'fixture.mp4')])
 assert.equal((await post('start',{test:true})).status,200)
 await halt();await start()
 assert.equal((await state()).jobs.length,0)
 assert.equal((await post('start')).status,400)
 // Simulate a failed atomic write. A later successful settings save must
 // not resurrect the rejected request, even after a full process restart.
 mkdirSync(file+'.tmp')
 assert.equal((await post('start',{review:(await state()).review})).status,400)
 assert.equal((await state()).jobs.length,0)
 rmSync(file+'.tmp',{recursive:true})
 assert.equal((await post('live',{url:''})).status,200)
 assert.equal(saved().broadcast,false)
 await halt();await start()
 assert.equal((await state()).jobs.length,0)
 assert.equal((await post('start',{review:(await state()).review})).status,200)
 assert.equal(saved().broadcast,true)
 // Make sure the first FFmpeg process has exited before starting a listener.
 // On Windows, killing the Node parent alone can leave a child running.
 for(let i=0;i<100&&(await state()).jobs[0]?.status!=='retrying';i++)await delay(50)
 assert.equal((await state()).jobs[0]?.status,'retrying')
 await halt()
 // Start a fresh receiver only after terminating the original sender. Decode
 // past two loops of our one-second clip, independently of the job counter.
 await rtmp.release()
 const receiver=spawn('ffmpeg',['-nostdin','-v','error','-listen','1','-timeout','15',
  '-analyzeduration','200000','-i',fixture.outputs[0].url,'-t','2.5',
  '-map','0:v:0','-map','0:a:0','-threads','1','-f','framecrc','pipe:1'],
  {stdio:['ignore','pipe','inherit'],timeout:25000})
 t.after(()=>{if(receiver.exitCode===null)receiver.kill()})
 let frames=''
 receiver.stdout.on('data',chunk=>{frames+=chunk})
 const closed=once(receiver,'close')
 await start()
 assert.equal((await state()).jobs.length,1)
 assert.equal((await closed)[0],0,'RTMP receiver did not finish decoding')
 assert.ok((frames.match(/^0,/gm)||[]).length>50,'decoded video must cross two loop boundaries')
 assert.ok((frames.match(/^1,/gm)||[]).length>94,'decoded audio must cross two loop boundaries')
 assert.equal((await post('stop')).status,200)
 assert.equal(saved().broadcast,false)
 await halt()
 // The receiver just disconnected. Neither a pending retry nor a fresh
 // process should open another connection after an explicit Stop.
 let attempts=0
 const guard=createServer(socket=>{attempts++;socket.destroy()})
 t.after(()=>guard.close())
 guard.listen(Number(new URL(fixture.outputs[0].url).port),'127.0.0.1')
 await once(guard,'listening')
 await start()
 assert.equal((await state()).mode,'idle')
 await delay(2500)
 assert.equal((await state()).jobs.length,0)
 assert.equal(attempts,0)
})

const found={name:'stream-247',labels:{app:'stream247'},public_net:{ipv4:{ip:'192.0.2.1'}}}
const prices=[{location:'fsn1',price_monthly:{gross:'2.50'},price_hourly:{gross:'0.004'}}]
const pricing={currency:'EUR',server_types:[{name:'cx23',prices}],primary_ips:[{type:'ipv4',prices}]}
const available={server_types:[{name:'cx23',locations:[{name:'fsn1',available:true}]}]}
const checks=[{servers:[]},{pricing},{servers:[]},available,{pricing}]

async function installer(responses,installerReady=true,catalog=available){
 const elements={},events={},calls=[]
 const document={body:{dataset:{}},getElementById:id=>elements[id]??={
  hidden:['deploy','ready','retry','result','recovery'].includes(id),
  value:({region:'fsn1',plan:'cx23'})[id]||'',
  options:id==='plan'?['','cx23','cx33','cx43','cpx22'].map(value=>({value})):[],
  focus(){document.activeElement=this},setAttribute(){},removeAttribute(){}
 }}
 const {webcrypto}=await import('node:crypto')
 const window={isSecureContext:true,addEventListener(k,fn){events[k]=fn},scrollTo(){}}
 const location={protocol:'https:',hash:'#hetzner-installer'}
 const context=vm.createContext({window,crypto:webcrypto,document,location,clearTimeout,
  btoa,TextEncoder,AbortSignal,setTimeout:()=>0,installerReady,cloudInit:'test __DIGEST__',
  fetch:async(path,opts)=>{
   if(path.includes('/server_types?per_page='))return {ok:true,json:async()=>catalog}
   calls.push({path,opts,cleared:!elements.password.value&&!elements.token.value})
   const next=await responses.shift()
   if(next instanceof Error)throw next
   if(next?.error)return {ok:false,status:next.status,json:async()=>next}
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
 const {elements:e,calls,check,order}=await installer([...checks,422])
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
 assert.deepEqual(calls.map(c=>c.opts.method),['GET','GET','GET','GET','GET','POST'])
 assert.ok(calls[3].path.endsWith('/server_types?name=cx23'))
 assert.ok(calls[4].path.endsWith('/pricing'))
 assert.ok(calls.every(c=>c.cleared&&c.opts.credentials==='omit'&&c.opts.redirect==='error'))
 assert.equal(JSON.parse(calls.at(-1).opts.body).user_data,'test '+expected)
 assert.equal(e.recovery.hidden,false)
})

test('sold-out defaults require explicit selection of a priced alternative',async()=>{
 const type={name:'cpx22',cores:2,memory:4,disk:80,locations:[{name:'hel1',available:true}]}
 const hel=[{...prices[0],location:'hel1',included_traffic:20*2**40,price_per_tb_traffic:{gross:'1.10'}}]
 const {check,elements:e}=await installer([{servers:[]},{pricing:{currency:'USD',
  server_types:[{name:type.name,prices:hel}],primary_ips:[{type:'ipv4',prices:hel}]}}],true,{server_types:[type]})
 await check()
 assert.match(e.price.textContent,/No sizes/)
 e.region.value='hel1';e.region.onchange()
 assert.equal(e.plan.value,'')
 assert.equal(e.launch.disabled,true)
 e.plan.value='cpx22';e.plan.onchange()
 assert.match(e.capacity.textContent,/80 GB disk/)
 assert.match(e.price.textContent,/20.00 TiB included.*USD 1.10/)
})

test('unavailable capacity and changed prices stop before a paid request',async()=>{
 for(const [offer,reason] of [
  [[{server_types:[]}],/unavailable/],
  [[{server_types:[{name:'cx23',locations:[{name:'fsn1',available:false}]}]}],/unavailable/],
  [[available,{pricing:{...pricing,currency:'USD'}}],/price or traffic allowance changed/]
 ]){
  const {check,order,elements:e,calls}=await installer([...checks.slice(0,3),...offer])
  await check()
  await order()
  assert.match(e.feedback.textContent,reason)
  assert.equal(e.confirm.checked,false)
  assert.equal(e.token.disabled,false)
  assert.ok(calls.every(c=>c.opts.method==='GET'))
 }
})

test('a definite capacity rejection allows a new review and a powered-off server is identified',async()=>{
 const {elements:e,check,order,calls}=await installer([...checks,
  {status:412,error:{code:'resource_unavailable',message:'untrusted details'}},
  {servers:[{...found,status:'off'}]},{ready:true}])
 await check()
 await order()
 assert.match(e.feedback.textContent,/another location/)
 assert.doesNotMatch(e.feedback.textContent,/untrusted/)
 assert.equal(e.token.disabled,false)
 await check()
 assert.match(e.feedback.textContent,/Power on/)
 assert.equal(calls.filter(c=>c.opts.method==='POST').length,1)
 assert.ok(!calls.some(c=>c.path.endsWith('/_ready')))
 await e.retry.onclick()
 assert.equal(e.ready.hidden,false)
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
   ...mode==='new'?[{servers:[]},available,{pricing},{server:found}]:[{servers:[found]}]]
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
 const {elements:e,calls,check,order}=await installer([...checks,new Error('lost reply'),{servers:[]},{servers:[found]},{ready:true}])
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
