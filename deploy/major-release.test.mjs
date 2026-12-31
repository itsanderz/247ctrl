import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {authorize,cleanup,drill,fixtures,quote} from './major-release.mjs'

const read=file=>readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r\n','\n')
test('only an explicitly confirmed, first manual dispatch on the matching stable major may order',()=>{
 const env={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'itsanderz/247ctrl',GITHUB_RUN_ATTEMPT:'1',
  GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REF:'refs/tags/v1.0.0',CONFIRM_MAJOR:'v1.0.0',
  GITHUB_WORKFLOW_REF:'itsanderz/247ctrl/.github/workflows/major-release.yml@refs/tags/v1.0.0'}
 authorize(env,'1.0.0')
 for(const key of Object.keys(env))assert.throws(()=>authorize({...env,[key]:''},'1.0.0'),/manually confirmed/)
 for(const version of ['0.0.0','1.2.0','1.0.1','1.0.0-rc.1','01.0.0']){
  assert.throws(()=>authorize(JSON.parse(JSON.stringify(env).replaceAll('1.0.0',version)),version))
 }
 for(const change of [{GITHUB_EVENT_NAME:'push'},{GITHUB_EVENT_NAME:'pull_request'},{GITHUB_REF:'refs/heads/main'},
  {GITHUB_RUN_ATTEMPT:'2'},{CONFIRM_MAJOR:'v2.0.0'}])assert.throws(()=>authorize({...env,...change},'1.0.0'))
 const workflow=read('../.github/workflows/major-release.yml')
 assert.match(workflow,/^on:\n  workflow_dispatch:/m)
 assert.doesNotMatch(workflow,/^  (schedule|push|workflow_run|pull_request|workflow_call):/m)
 assert.match(workflow,/environment: hetzner-major/)
 assert.match(workflow,/if: always\(\)[\s\S]*--cleanup/)
 for(const path of ['../.github/workflows/ci.yml','../.github/workflows/release.yml','../.github/actions/regression/action.yml','../package.json']){
  assert.doesNotMatch(read(path),/HCLOUD_TOKEN|--live\b|--cleanup\b/)
 }
})

test('offline preflight packs the actual installer, isolated receiver and two synthetic clips',()=>{
 // Runtime changes are tested before their Git SHA can be pinned. Only this
 // local packaging check may inspect a disabled installer.
 if(read('payload.js').startsWith('const installerReady=false'))assert.throws(()=>fixtures(),/Inactive/)
 const {clips,pass,sender,receiver}=fixtures({requirePin:false})
 assert.deepEqual(clips.map(c=>c.name),['Night','Day'])
 assert.ok(clips.every(c=>c.bytes.length>10000))
 assert.notDeepEqual(clips[0].bytes,clips[1].bytes)
 assert.throws(()=>sender('192.0.2.1'))
 const userData=sender('10.247.1.254')
 assert.ok(!userData.includes(pass)&&!userData.includes('__DIGEST__'))
 assert.match(userData,/ADMIN_DIGEST=[a-f0-9]{64}/)
 assert.ok(Buffer.byteLength(userData)<32768)
 const ci=read('../.github/actions/regression/action.yml')
 for(const value of [receiver.match(/https:\/\/github.com\/bluenviron\/mediamtx\/[^\s]+/)[0],receiver.match(/[a-f0-9]{64}/)[0]]){
  assert.ok(ci.includes(value))
 }
 assert.match(ci,/export MEDIAMTX=.*TEST_NGINX=/)
 assert.match(ci,/sha256sum -c -/)
})

const types=[{name:'cx23',architecture:'x86',locations:['hel1','nbg1'].map(name=>({name,available:true}))}]
const prices=gross=>types[0].locations.map(({name})=>({location:name,price_hourly:{gross}}))
const pricing={currency:'USD',primary_ips:[{type:'ipv4',prices:prices('0.001')}],
 server_types:[{name:'cx23',prices:prices('0.020')}]}
test('pair quote includes two public IPv4 addresses and fails closed on missing capacity or pricing',()=>{
 assert.equal(quote(pricing,types).cost,42000)
 for(const gross of ['0.024','0.026','0',null,undefined,'NaN']){
  assert.throws(()=>quote({...pricing,server_types:[{name:'cx23',prices:prices(gross)}]},types))
 }
 assert.throws(()=>quote({...pricing,currency:'EUR'},types))
 assert.throws(()=>quote({...pricing,primary_ips:[]},types))
 assert.throws(()=>quote(pricing,[{...types[0],architecture:'arm'}]))
 assert.throws(()=>quote(pricing,[{...types[0],locations:[types[0].locations[0]]}]))
})

// In-memory provider. Reject any endpoint, charge or resource outside this scenario.
const run='qa-247-123456789abc'
const wait=async(seconds,label,fn)=>{
 for(let i=0;i<5;i++){
  const value=await fn()
  if(value)return value
 }
 throw Error('Timeout '+label)
}
function scenario(fault){
 const state={run,ips:[]},orders=[],deleted=[],boots=[]
 const db={servers:[],networks:[],firewalls:[],primary_ips:[]}
 let next=0
 const api=async(path,method='GET',body)=>{
  if(path==='pricing')return {pricing}
  if(path==='server_types?per_page=50')return {server_types:types}
  const [kind,id,action]=path.split('?')[0].split('/')
  const one=kind.slice(0,-1)
  if(kind==='actions')return {action:{status:'success'}}
  const items=db[kind],item=items.find(x=>x.id===Number(id))
  if(method==='POST'&&action==='actions'){
   assert.ok(path.endsWith('/reboot'))
   boots.push(item.labels.role)
   return {action:{id:77}}
  }
  if(method==='POST'){
   orders.push(kind)
   const resource={id:++next,...body}
   items.push(resource)
   if(kind==='networks')resource.servers=[]
   if(kind==='firewalls')resource.applied_to=[]
   if(kind==='servers'){
    assert.equal(body.networks[0],db.networks[0].id)
    assert.equal(body.firewalls[0].firewall,db.firewalls[0].id)
    assert.deepEqual(db.firewalls[0].rules.map(r=>r.port),['80','443'])
    resource.status='running'
    resource.public_net={ipv4:{id:++next,ip:'192.0.2.'+next},ipv6:{id:++next}}
    resource.private_net=[{network:body.networks[0],ip:'10.247.1.'+next}]
    db.primary_ips.push(...Object.values(resource.public_net))
    if(fault==='lost response'&&body.labels.role==='sender')throw Error(fault)
   }
   return {[one]:resource}
  }
  if(method==='DELETE'){
   assert.ok(item&&item.labels.testrun===run)
   deleted.push(kind)
   items.splice(items.indexOf(item),1)
   if(kind==='servers'&&fault!=='orphan IP')db.primary_ips=db.primary_ips.filter(ip=>!Object.values(item.public_net).includes(ip))
   return {}
  }
  if(!id){
   assert.ok(path.endsWith('?label_selector=testrun%3D'+run))
   return {[kind]:items.slice()}
  }
  return item?{[one]:item}:null
 }
 const verify=async({reboot,source,destination})=>{
  assert.notEqual(source,destination)
  await reboot('receiver')
  if(fault==='interruption')throw Error(fault)
  await reboot('sender')
  await reboot('sender')
 }
 const start=()=>drill({api,state,wait,verify,media:{receiver:'receiver',sender:()=> 'sender'},save(){},record(){}})
 return {start,state,db,orders,deleted,boots,api}
}
for(const fault of ['','lost response','interruption']){
 test('one pair is fully removed after '+(fault||'success'),async()=>{
  const s=scenario(fault)
  if(fault)await assert.rejects(s.start(),new RegExp(fault))
  else{
   await s.start()
   assert.deepEqual(s.boots,['receiver','sender','sender'])
  }
  assert.deepEqual(s.orders,['networks','firewalls','servers','servers'])
  assert.deepEqual(s.deleted,['servers','servers','firewalls','networks'])
  assert.ok(Object.values(s.db).every(items=>!items.length))
  await cleanup(s.api,s.state,wait)
  assert.equal(s.deleted.length,4)
 })
}
test('teardown reports an orphan IP and refuses to delete unrelated hosts',async()=>{
 await assert.rejects(scenario('orphan IP').start(),/automatic IP/)
 const s=scenario()
 s.db.servers.push({id:17,name:'other',labels:{testrun:run,role:'sender'}})
 await assert.rejects(cleanup(s.api,s.state,wait),/unrelated/)
 assert.deepEqual(s.deleted,[])
})
