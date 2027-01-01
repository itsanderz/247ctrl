const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {tmpdir}=require('node:os')
const {safeToStop,classify,playbackPool}=require('./policy.cjs')
test('desktop watchdog requires continuous automatic mode, lost heartbeat and sustained process inactivity',()=>{
 const {serviceWatch}=require('./policy.cjs')
 const watch=serviceWatch()
 let now=0
 function sample(cpu=1,creationTime=123,elapsed=5000){
  now+=elapsed
  return watch.stalled({creationTime,cpu:{cumulativeCPUUsage:cpu}},now)
 }
 for(let i=0;i<30;i++)assert.equal(sample(),false)
 watch.heartbeat(true)
 for(let i=0;i<30;i++)assert.equal(sample(0),false)
 for(let i=0;i<30;i++)assert.equal(sample(i/100),false)
 for(let i=0;i<30;i++)assert.equal(sample(0.3+i/1000),false)
 for(let i=0;i<10;i++)assert.equal(sample(),false)
 assert.equal(sample(1,123,100000),false)
 for(let i=0;i<10;i++)assert.equal(sample(),false)
 assert.equal(watch.stalled(undefined,now),false)
 for(let i=0;i<10;i++)assert.equal(sample(),false)
 for(let i=0;i<10;i++)assert.equal(sample(1,456),false)
 watch.heartbeat(false)
 for(let i=0;i<20;i++)assert.equal(sample(),false)
 watch.heartbeat(true)
 for(let i=0;i<12;i++)assert.equal(sample(1+i*0.00005),false)
 assert.equal(sample(1.0006),true)
 watch.heartbeat(true)
 for(let i=0;i<12;i++)assert.equal(sample(),false)
 assert.equal(sample(),true)
 for(let i=0;i<20;i++)assert.equal(sample(),false)
})
test('Windows playback uses a bounded filesystem pool and respects existing overrides',()=>{
 for(const cpus of [8,32,128])assert.deepEqual(playbackPool({},'win32',cpus),{UV_THREADPOOL_SIZE:'8'})
 for(const platform of ['linux','darwin'])assert.deepEqual(playbackPool({},platform,16),{})
 assert.deepEqual(playbackPool({},'win32',4),{})
 for(const name of ['UV_THREADPOOL_SIZE','uv_threadpool_size']){
  assert.deepEqual(playbackPool({[name]:'3'},'win32',12),{})
 }
})
test('missing or active channel state blocks update shutdown',()=>{
 const idle={jobs:[],mode:'idle'}
 assert.equal(safeToStop(idle),true)
 for(const change of [{mode:'live'},{jobs:[{}]},{armed:true},{standby:{}},{importing:{}},{jobs:null}]){
  assert.equal(safeToStop({...idle,...change}),false)
 }
 assert.equal(safeToStop(null),false)
 assert.equal(classify({ready:true}),'conflict')
 assert.equal(classify({ready:true,app:'247'}),'ready')
})

test('desktop runtime follows the same allowlist as the portable downloads',t=>{
 const root=fs.mkdtempSync(path.join(tmpdir(),'247-runtime-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}))
 const files=require('../../docs/source.json')
 for(const file of files){
  const target=path.join(root,file)
  fs.mkdirSync(path.dirname(target),{recursive:true})
  fs.copyFileSync(path.resolve(__dirname,'../..',file),target)
 }
 const app=path.join(root,'desktop','app'),dest=path.join(app,'runtime')
 const {stage}=require(path.join(app,'prepare.cjs'))
 const revision='7'.repeat(40)
 assert.throws(()=>stage('../invalid'))
 stage(revision)
 const copied=fs.readdirSync(dest,{recursive:true}).filter(file=>fs.lstatSync(path.join(dest,file)).isFile())
 const expected=[...require('../../docs/runtime.json'),'docs/revision.txt']
 assert.deepEqual(copied.sort(),expected.map(file=>path.normalize(file)).sort())
 assert.equal(fs.readFileSync(path.join(dest,'docs/revision.txt'),'utf8'),revision)
 assert.equal(require('./package.json').version,require('../../package.json').version)
})

test('signing configuration rejects missing or ambiguous credentials and requires signing',()=>{
 const {signingConfig}=require('./signed.cjs')
 const azure={WINDOWS_PUBLISHER:'Test',AZURE_SIGN_ACCOUNT:'test',AZURE_SIGN_ENDPOINT:'https://example.com',AZURE_SIGN_PROFILE:'test'}
 const cert={CSC_LINK:'example',CSC_KEY_PASSWORD:'test'}
 assert.throws(()=>signingConfig('win32',{}),/Missing/)
 assert.throws(()=>signingConfig('win32',{...azure,...cert}),/one Windows/)
 assert.throws(()=>signingConfig('darwin',cert),/APPLE_ID/)
 assert.throws(()=>signingConfig('linux',{}),/repository/)
 const cloud=signingConfig('win32',azure)
 assert.equal(cloud.win.azureSignOptions.publisherName,'Test')
 assert.ok(cloud.forceCodeSigning&&cloud.win.verifyUpdateCodeSignature)
 assert.equal(cloud.win.signtoolOptions,undefined)
 const local=signingConfig('win32',{...cert,WINDOWS_PUBLISHER:'Test'})
 assert.deepEqual(local.win.signtoolOptions.publisherName,['Test'])
 assert.equal(local.win.azureSignOptions,undefined)
 const mac=signingConfig('darwin',{...cert,APPLE_ID:'test',APPLE_APP_SPECIFIC_PASSWORD:'test',APPLE_TEAM_ID:'test'})
 assert.ok(mac.forceCodeSigning&&mac.mac.notarize&&mac.mac.hardenedRuntime)
 const base=require('./package.json').build
 for(const overrides of [cloud,local,mac]){
  const copies=[...base.extraResources,...(overrides.extraResources||[])]
  assert.deepEqual(copies.filter(resource=>resource.to==='runtime'),[{from:'runtime',to:'runtime'}])
  assert.deepEqual(overrides.files,['signed-channel.json'])
 }
})
