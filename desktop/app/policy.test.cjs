const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {tmpdir}=require('node:os')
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

test('packaged runtime includes exactly the source files served by /source',t=>{
 // signed.cjs loads the preparation script for its side effects. Run that
 // same script in a temporary checkout so the real runtime stays untouched.
 const root=fs.mkdtempSync(path.join(tmpdir(),'247-runtime-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}))
 const files=require('../../docs/source.json')
 for(const file of files){
  const target=path.join(root,file)
  fs.mkdirSync(path.dirname(target),{recursive:true})
  fs.copyFileSync(path.resolve(__dirname,'../..',file),target)
 }
 const app=path.join(root,'desktop','app'),dest=path.join(app,'runtime')
 fs.writeFileSync(path.join(app,'unlisted.txt'),'outside the manifest')
 require(path.join(app,'prepare.cjs'))
 const copied=fs.readdirSync(dest,{recursive:true}).filter(file=>fs.lstatSync(path.join(dest,file)).isFile())
 assert.deepEqual(copied.sort(),files.map(file=>path.normalize(file)).sort())
 for(const file of ['desktop/app/prepare.cjs','docs/source.json','bin/fit.wasm']){
  assert.deepEqual(fs.readFileSync(path.join(dest,file)),fs.readFileSync(path.join(root,file)))
 }
})
