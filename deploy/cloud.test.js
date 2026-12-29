import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {spawn,execFileSync} from 'node:child_process'
import {createHash,randomBytes} from 'node:crypto'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import vm from 'node:vm'

const here=new URL('.',import.meta.url)
const read=f=>readFileSync(new URL(f,here),'utf8')
test('cloud-init size, shell syntax and runtime integrity',()=>{
 const script=vm.runInNewContext(read('payload.js')+';cloudInit').replace('__DIGEST__','a'.repeat(64))
 assert.ok(Buffer.byteLength(script)<=32768)
 execFileSync('bash',['-n'],{input:script})
 execFileSync('bash',['-n'],{input:read('install.sh')})
 const blob=script.match(/b64decode\('([^']+)'/)[1]
 const files=JSON.parse(gunzipSync(Buffer.from(blob,'base64')))
 for(const path of ['server.js','relay.js','supervisor.js','twitch.js','package.json','deploy/install.sh'])assert.equal(files[path],read('../'+path))
 assert.doesNotMatch(files['public/dashboard.html'],/href="\/deploy"/)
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
 for(const path of ['/api/state','/dashboard','/source','/api/health','/video/1'])assert.equal((await fetch(url+path)).status,401)
 assert.equal((await fetch(url+'/api/diagnostics',{headers})).status,404)
 assert.equal((await fetch(url+'/_ready')).status,200)
 assert.equal((await post('stop',{}, {...headers,Origin:'https://elsewhere.example'})).status,403)
 assert.equal((await fetch(url+'/dashboard',{headers})).status,200)
 assert.equal((await fetch(url+'/api/state',{headers:{Authorization:'Basic YWJj'}})).status,401)
 await halt()
 const file=join(dir,'state.json')
 writeFileSync(file,JSON.stringify({videos:[{id:'fixture'}],outputs:[{id:'o',name:'mock',url:'rtmp://127.0.0.1:33262/live/test'}]}))
 await start()
 assert.equal((await post('start',{test:true})).status,200)
 await halt();await start()
 assert.equal((await state()).jobs.length,0)
 assert.equal((await post('start')).status,200)
 await halt();await start()
 assert.equal((await state()).jobs.length,1)
 assert.equal((await post('stop')).status,200)
 await halt();await start()
 assert.equal((await state()).jobs.length,0)
})
