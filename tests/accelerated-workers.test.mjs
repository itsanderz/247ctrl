import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {searchArchive} from '../src/archive-search.mjs'

test('500 real archive workers recover after idle expiry and mid-search termination',{timeout:240000},async t=>{
 const dir=mkdtempSync(join(tmpdir(),'247-workers-'))
 const videos=Array.from({length:32},(_,i)=>({id:'v'+i,name:'item'+i,captionVersion:2,captionCount:1}))
 const write=(id,text)=>writeFileSync(join(dir,id+'.vtt'),'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n'+text+'\n')
 const find=query=>searchArchive({dir,videos,query})
 let worker,launches=0,exits=0
 const observe=w=>{worker=w;launches++;w.once('exit',()=>exits++)}
 process.on('worker',observe)
 const warnings=process.env.NODE_NO_WARNINGS
 t.after(async()=>{
  if(warnings===undefined)delete process.env.NODE_NO_WARNINGS
  else process.env.NODE_NO_WARNINGS=warnings
  process.off('worker',observe)
  await worker?.terminate()
  rmSync(dir,{recursive:true,force:true,maxRetries:5})
 })
 // Only the parent clock is virtual. The worker still reads real sidecars.
 t.mock.timers.enable({apis:['setTimeout']})
 for(const v of videos)write(v.id,'fixture')
 for(let i=1;i<=500;i++){
  write('v31','marker'+i+'match')
  const results=await Promise.all(['marker'+i+'match','marker'+(i-1)+'match','fixture','absent'].map(find))
  assert.deepEqual(results.map(r=>r.results.length),[1,0,30,0])
  assert.equal(results[0].results[0].id,'v31')
  assert.equal(launches,i)
  // Observe the first worker's SQLite warning once instead of 500 times.
  if(i===1)process.env.NODE_NO_WARNINGS='1'
  worker.ref()
  const closed=once(worker,'exit')
  if(i%5===0&&i<500){
   const pending=Array.from({length:4},()=>assert.rejects(find('fixture'),/could not finish/))
   await assert.rejects(find('overflow'),/busy/)
   await worker.terminate()
   await Promise.all(pending)
  }else{
   t.mock.timers.tick(59999)
   assert.equal(exits,i-1)
   t.mock.timers.tick(1)
  }
  await closed
  assert.equal(exits,i)
 }
})
