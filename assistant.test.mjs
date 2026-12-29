import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createHash,randomBytes} from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

for(const remote of [false,true])test('Browser MCP consent, isolation, replay, restart and revoke '+(remote?'HTTPS proxy':'local'),{timeout:15000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-browser-'))
 const port=remote?33271:33272,base='http://127.0.0.1:'+port,issuer=remote?base.replace('http:','https:'):base
 const key='247:'+randomBytes(32).toString('hex')
 const env={...process.env,DATA_DIR:dir,BIND:'127.0.0.1',PORT:String(port),SITE_ONLY:'0',
  PUBLIC_ORIGIN:remote?issuer:'',ADMIN_DIGEST:remote?createHash('sha256').update(key).digest('hex'):''}
 const admin=remote?{Authorization:'Basic '+Buffer.from(key).toString('base64')}:{}
 let app
 async function start(){
  app=spawn(process.execPath,['server.js'],{env})
  await once(app.stdout,'data')
 }
 async function halt(){app.kill();await once(app,'exit')}
 t.after(async()=>{await halt();fs.rmSync(dir,{recursive:true,force:true})})
 await start()
 const get=(p,headers={})=>fetch(base+p,{headers})
 const post=(p,body,headers={})=>fetch(base+p,{method:'POST',body,headers,redirect:'manual'})
 const form=(p,body,headers)=>post(p,new URLSearchParams(body),headers)
 const resource=issuer+'/mcp'
 assert.equal((await get('/mcp',admin)).status,401)
 const metadata=await (await get('/.well-known/oauth-protected-resource/mcp')).json()
 assert.equal(metadata.resource,resource)
 const redirect_uri='http://127.0.0.1:43829/callback'
 const reg=uri=>post('/oauth/register',JSON.stringify({redirect_uris:[uri]}),{'Content-Type':'application/json'})
 assert.equal((await reg('https://outside.example/callback')).status,400)
 const {client_id}=await (await reg(redirect_uri)).json()
 const code_verifier=randomBytes(32).toString('base64url')
 const args={resource,client_id,redirect_uri,response_type:'code',state:'test',code_challenge_method:'S256',code_challenge:createHash('sha256').update(code_verifier).digest('base64url')}
 const route='/oauth/authorize?'+new URLSearchParams(args)
 if(remote)assert.equal((await get(route)).status,401)
 assert.equal((await get(route.replace('S256','plain'),admin)).status,400)
 const consent=async()=> (await (await get(route,admin)).text()).match(/name="nonce" value="([^"]+)"/)[1]
 const approve=(nonce,decision='allow',origin=issuer)=>form('/oauth/approve',{nonce,decision},{...admin,Origin:origin})
 const nonce=await consent()
 assert.equal((await approve(nonce,'allow','https://elsewhere.example')).status,403)
 assert.match((await approve(nonce,'deny')).headers.get('location'),/access_denied/)
 assert.equal((await approve(nonce)).status,400)
 async function code(){
  const r=await approve(await consent())
  assert.equal(r.status,303)
  const u=new URL(r.headers.get('location'))
  assert.equal(u.searchParams.get('state'),'test')
  return u.searchParams.get('code')
 }
 const redeem=(code,extra={})=>form('/oauth/token',{grant_type:'authorization_code',client_id,redirect_uri,code_verifier,resource,code,...extra})
 assert.equal((await redeem(await code(),{resource:issuer+'/api/state'})).status,400)
 assert.equal((await redeem(await code(),{code_verifier:'x'.repeat(43)})).status,400)
 const c=await code()
 const {access_token}=await (await redeem(c)).json()
 assert.ok(access_token)
 assert.equal((await redeem(c)).status,400)
 assert.ok(!fs.readFileSync(dir+'/assistant-grants.json','utf8').includes(access_token))
 const bearer={Authorization:'Bearer '+access_token,'Content-Type':'application/json'}
 const call=(method,params={},h=bearer)=>post('/mcp',JSON.stringify({jsonrpc:'2.0',id:1,method,params}),h)
 assert.equal((await call('tools/list',{},{...bearer,Origin:'https://elsewhere.example'})).status,403)
 assert.equal((await get('/api/state',bearer)).status,403)
 assert.equal((await post('/api/assistants','',{...bearer,Origin:issuer,'X-247':'1'})).status,403)
 assert.equal((await post('/api/connect-codex','',{...bearer,Origin:issuer,'X-247':'1'})).status,403)
 assert.equal((await post('/api/stop','{}',{...bearer,'X-247':'1'})).status,403)
 assert.equal((await call('tools/call',{name:'stop'})).status,200)
 assert.equal((await (await call('tools/call',{name:'stop'})).json()).error.code,-32602)
 assert.equal((await (await call('tools/list')).json()).result.tools.length,4)
 await halt();await start()
 const result=await (await call('tools/call',{name:'channel_health'})).json()
 assert.equal(JSON.parse(result.result.content[0].text).mode,'idle')
 const revoke=()=>post('/api/assistants','',{...admin,Origin:issuer,'X-247':'1'})
 assert.equal((await revoke()).status,200)
 assert.equal((await call('tools/list')).status,401)
 assert.match(await consent(),/^[a-zA-Z0-9_-]{43}$/)
 assert.equal((await call('tools/list')).status,401)
})
