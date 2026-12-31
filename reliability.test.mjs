import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import {createHash} from 'node:crypto'
import {audit,journal} from './reliability.mjs'
import {parser} from './relay.js'
import {linkFixture} from './test-support/link.mjs'

function temp(t){
 const dir=fs.mkdtempSync(os.tmpdir()+'/check-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 return dir
}

test('Media audit checks each hard link against its expected digest, refuses symlinks',async t=>{
 const dir=temp(t)
 fs.mkdirSync(dir+'/source')
 const original=dir+'/source/original.mp4'
 fs.writeFileSync(original,'original')
 fs.linkSync(original,dir+'/a.mp4')
 fs.linkSync(original,dir+'/b.mp4')
 const linked=linkFixture(original,dir+'/c.mp4')
 assert.ok(fs.lstatSync(dir+'/c.mp4').isSymbolicLink())
 assert.equal(fs.readFileSync(linked,'utf8'),'original')
 const digest=createHash('sha256').update('original').digest('hex')
 const videos=[{id:'a',digest},{id:'b',digest:'incorrect'},{id:'c',digest},{id:'missing'},{id:'../a'}]
 const result=await audit(dir,videos)
 assert.equal(result.verified,1)
 assert.equal(result.sharedBytes,8)
 assert.equal(result.uniqueBytes,8)
 assert.deepEqual(result.failed,[2,3,4,5])
})
test('Receiver journal redacts, persists and handles a corrupt file',t=>{
 const dir=temp(t),log=journal(dir)
 const row={at:1,slot:1,elapsedMs:250,confirmed:true,issues:['silence','private'],name:'private'}
 assert.ok(log.append(row))
 const restored=journal(dir).view()
 assert.equal(restored.rows.length,1)
 assert.doesNotMatch(JSON.stringify(restored),/private/)
 fs.writeFileSync(dir+'/receivers.json','{')
 assert.equal(journal(dir).view().saved,false)
})
test('FLV fragment boundaries preserve complete tags, exclude metadata and partial tails',()=>{
 const tags=[8,18,9,8].map((type,i)=>{
  const b=Buffer.alloc(17+i*16384,type)
  b.writeUIntBE(b.length-15,1,3)
  return b
 })
 const source=Buffer.concat([Buffer.alloc(13),...tags,tags[2].subarray(0,30)])
 for(const n of [1,4,11,13,15,17,1024,65536,source.length]){
  const frames=[],write=parser(tag=>frames.push(tag))
  for(let i=0;i<source.length;i+=n)write(source.subarray(i,i+n))
  assert.deepEqual(frames,[tags[0],tags[2],tags[3]])
 }
})
