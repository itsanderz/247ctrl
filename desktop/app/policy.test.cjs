const test=require('node:test')
const assert=require('node:assert/strict')
const {safeToStop,classify}=require('./policy.cjs')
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
