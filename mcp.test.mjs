import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {createServer} from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function connect(t,port){
 const env={...process.env,PORT:String(port)}
 const cfg=JSON.parse(execFileSync(process.execPath,['mcp.mjs','--config'],{env})).mcpServers['247ctrl']
 const p=spawn(cfg.command,cfg.args,{env:{...process.env,...cfg.env},cwd:os.tmpdir()})
 t.after(()=>p.kill())
 const lines=createInterface({input:p.stdout})[Symbol.asyncIterator]()
 let seq=0
 async function rpc(method,params={},notify=false){
  const id=notify?undefined:++seq
  p.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')
  if(notify)return
  const r=JSON.parse((await lines.next()).value)
  assert.equal(r.id,id)
  return r
 }
 async function init(){
  const r=await rpc('initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'test',version:'1'},capabilities:{}})
  assert.equal(r.result.protocolVersion,'2025-11-25')
  assert.deepEqual(Object.keys(r.result.capabilities),['tools'])
  await rpc('notifications/initialized',{},true)
 }
 return {rpc,init,call:async name=>(await rpc('tools/call',{name,arguments:{}})).result}
}

test('MCP privacy, calculations, discovery and rejection of writes',{timeout:12000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-mcp-')),port=33268
 const secret='PRIVATE_DO_NOT_RETURN'
 const file=dir+'/state.json'
 const initial=JSON.stringify({
  videos:[{name:secret,size:75000000,duration:100}],
  outputs:[1,2].map(i=>({name:secret,url:'rtmp://localhost/'+secret+i})),live:'rtmp://localhost/'+secret
 })
 fs.writeFileSync(file,initial)
 fs.writeFileSync(dir+'/activity.json',JSON.stringify([{message:secret,at:Date.now()},{message:'Source • playlist',at:Date.now()}]))
 fs.writeFileSync(dir+'/feedback.jsonl',secret)
 const server=spawn(process.execPath,['server.js'],{env:{...process.env,DATA_DIR:dir,PORT:String(port),SITE_ONLY:'0',BIND:'127.0.0.1'}})
 t.after(async()=>{if(server.exitCode===null){server.kill();await once(server,'exit')}fs.rmSync(dir,{recursive:true,force:true})})
 await once(server.stdout,'data')
 const {rpc,init,call}=connect(t,port)
 assert.equal((await rpc('tools/list')).error.code,-32002)
 await init()
 const {tools}=(await rpc('tools/list')).result
 assert.deepEqual(tools.map(x=>x.name),['channel_health','output_status','recent_events','capacity_estimate'])
 for(const tool of tools)assert.ok(tool.annotations.readOnlyHint&&!tool.annotations.destructiveHint)
 for(const args of [{name:'stop'},{name:'__proto__'},{name:'channel_health',arguments:{url:'http://example.org'}}])
  assert.equal((await rpc('tools/call',args)).error.code,-32602)
 const reports={}
 for(const {name} of tools){
  const result=await call(name)
  assert.ok(!JSON.stringify(result).includes(secret))
  reports[name]=JSON.parse(result.content[0].text)
 }
 assert.equal(reports.channel_health.mode,'idle')
 assert.equal(reports.recent_events.events[1].event,'playlist')
 assert.equal(reports.capacity_estimate.estimatedTotalMbps,12)
 assert.equal(reports.capacity_estimate.estimatedGB30Days,3888)
 assert.deepEqual(reports.output_status.outputs,[])
 assert.equal(fs.readFileSync(file,'utf8'),initial)
})
test('MCP only issues local GET, rejects redirects and suppresses untrusted text',{timeout:10000},async t=>{
 const requests=[]
 const mock=createServer((req,res)=>{
  requests.push([req.method,req.url])
  if(requests.length===1){res.writeHead(302,{location:'/api/state'});res.end();return}
  res.setHeader('content-type','application/json')
  res.end(JSON.stringify({app:'247',schema:1,mode:'SECRET',outputs:[{status:'SECRET',name:'SECRET'}],recent:[{event:'SECRET'}]}))
 })
 mock.listen(0,'127.0.0.1');await once(mock,'listening')
 t.after(()=>mock.close())
 const {init,call}=connect(t,mock.address().port)
 await init()
 assert.equal((await call('channel_health')).isError,true)
 for(const name of ['channel_health','recent_events','output_status'])
  assert.doesNotMatch(JSON.stringify(await call(name)),/SECRET/)
 assert.deepEqual(requests,Array(4).fill(['GET','/api/diagnostics']))
 mock.close();mock.closeAllConnections()
 assert.equal((await call('channel_health')).isError,true)
})
