import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import crash from '../src/crash.cjs'

function workspace(t){
 const dir=fs.mkdtempSync(join(tmpdir(),'247-crash-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 return dir
}
test('fatal errors still exit and their local grouping survives a fresh process',t=>{
 const dir=workspace(t)
 const script="require("+JSON.stringify(resolve('src/crash.cjs'))+").monitor(()=>process.cwd(),'0.12.0','server',()=>'test');throw new TypeError('synthetic-secret')"
 for(let i=1;i<=2;i++){
  const child=spawnSync(process.execPath,['-e',script],{cwd:dir,encoding:'utf8'})
  assert.equal(child.status,1)
  const [row]=crash.history(dir)
  assert.equal(row.group,'0.12.0/server/exception/TypeError')
  assert.equal(row.mode,'test')
  assert.equal(row.repeats,i)
  assert.ok(!fs.readFileSync(join(dir,'crash-server.json'),'utf8').includes('synthetic-secret'))
 }
})
test('crash records allow only known frames and fields, reject foreign text and expire',t=>{
 const dir=workspace(t)
 const error={code:'EPERM',stack:'Error: rtmp://host/secret\n    at read (C:\\secret\\engine.mjs:54:13)\n    at /private/foo.js:3:2'}
 crash.capture(dir,'0.12.0','playback','error',{error,mode:'broadcast'})
 const [record]=crash.history(dir)
 assert.deepEqual(record.frame,{file:'engine.mjs',line:54,column:13})
 assert.equal(record.group,'0.12.0/playback/error/EPERM/engine.mjs/54')
 const file=join(dir,'crash-playback.json')
 assert.doesNotMatch(fs.readFileSync(file,'utf8'),/secret|private|rtmp/)
 fs.writeFileSync(file,JSON.stringify({...record,code:'secret',extra:'secret',frame:{file:'secret'},group:'secret'}))
 assert.doesNotMatch(JSON.stringify(crash.history(dir)),/secret/)
 fs.writeFileSync(file,JSON.stringify({...record,at:Date.now()-15*86400000}))
 assert.deepEqual(crash.history(dir),[])
 assert.equal(fs.existsSync(file),false)
 crash.capture(dir,'0.12.0','renderer','oom',{exitCode:9})
 crash.capture(dir,'0.12.0','service','watchdog',{exitCode:1})
 assert.equal(crash.history(dir).length,2)
 assert.doesNotThrow(()=>crash.capture(join(dir,'missing'),'0.12.0','server','error'))
 assert.doesNotThrow(()=>crash.capture(dir,'0.12.0','desktop','exception',{error:{get stack(){throw Error()}}}))
})
