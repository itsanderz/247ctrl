import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {createActivityLog,createCheckpoint,createHistoryWriter,createStateEdits,createVault,prepareSwitch,withStateSnapshot} from '../src/vault.mjs'
import {bookmark} from '../src/playout.mjs'
import {createSponsorRotator} from '../src/rotator.mjs'

function fixture(t){
 const dir=fs.mkdtempSync(join(tmpdir(),'247-history-'))
 const file=join(dir,'state.json')
 const state={lastAiredAt:0}
 const read=()=>JSON.parse(fs.readFileSync(file,'utf8'))
 fs.writeFileSync(file,JSON.stringify(state))
 let rev=0
 const warnings=[],flushed=[]
 const history=createHistoryWriter(file,()=>warnings.push('failed'))
 const store={file,revision:()=>rev,committed:history.supersede}
 const record=at=>{
  state.lastAiredAt=at
  rev++
  history.write(JSON.stringify(state))
 }
 const save=kind=>withStateSnapshot(store,kind,()=>JSON.stringify({...state,[kind]:true}),promote=>{
  promote()
  state[kind]=true
  rev++
 })
 const open=fs.promises.open
 t.mock.method(fs.promises,'open',async(path,...args)=>{
  const fd=await open(path,...args)
  if(path.startsWith(file+'.')){
   const sync=fd.sync.bind(fd)
   fd.sync=async()=>{
    const kind=path.slice(file.length+1).split('-')[0]
    flushed.push(kind)
    await store.onFlush?.(kind)
    await sync()
   }
  }
  return fd
 })
 async function finish(){
  const start=performance.now()
  while(history.pending){
   assert.ok(performance.now()-start<5000,'History did not finish')
   await wait(5)
  }
  assert.deepEqual(fs.readdirSync(dir),['state.json'])
 }
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}))
 return {file,dir,store,state,read,record,save,finish,history,warnings,flushed,advance:()=>rev++}
}

function hold(store,kind){
 const entered=Promise.withResolvers(),resume=Promise.withResolvers()
 store.onFlush=name=>{
  if(name!==kind)return
  store.onFlush=null
  entered.resolve()
  return resume.promise
 }
 return {entered:entered.promise,resume:resume.resolve}
}

test('a switch flushes before promotion and rebuilds around new history during the flush',async t=>{
 const {store,state,read,finish,record,flushed}=fixture(t)
 const cancel=new AbortController(),disk=hold(store,'switch')
 const staged=prepareSwitch(store,()=>JSON.stringify({...state,queue:'next'}),cancel.signal)
 await disk.entered
 record(123)
 disk.resume()
 const promote=await staged
 assert.equal(read().queue,undefined)
 assert.equal(flushed.filter(kind=>kind==='switch').length,2)
 promote()
 cancel.abort()
 await finish()
 assert.deepEqual(read(),{lastAiredAt:123,queue:'next'})
})

test('aborted, stale and failed switch snapshots preserve the last saved state',async t=>{
 const {store,save,read,finish,dir}=fixture(t)
 const draft=()=>JSON.stringify({queue:'next'})
 const cancel=new AbortController(),disk=hold(store,'switch')
 const pending=prepareSwitch(store,draft,cancel.signal)
 await disk.entered
 cancel.abort()
 disk.resume()
 await assert.rejects(pending,{name:'AbortError'})
 for(const kind of ['cancel','stale','locked']){
  const task=new AbortController()
  const install=await prepareSwitch(store,draft,task.signal)
  if(kind==='cancel')task.abort()
  if(kind==='stale')await save('rating')
  if(kind==='locked')t.mock.method(fs,'renameSync',()=>{throw Error('locked')})
  assert.throws(install,/aborted|changed|locked/i)
  task.abort()
 }
 for(let i=0;i<100&&fs.readdirSync(dir).length>1;i++)await wait(10)
 await finish()
 assert.deepEqual(read(),{lastAiredAt:0,rating:true})
})

test('slow metadata commits coalesce bursts, preserve sealed destinations and publish only durable edits',async t=>{
 const {dir,store,state,read,record,save,finish,flushed,advance}=fixture(t)
 const vault=createVault(dir,'fixture')
 const observed=[]
 const edits=createStateEdits(store,state,vault.serializeState,changes=>{
  advance()
  assert.equal(read().clicks,state.clicks)
  observed.push(changes.length)
 })
 const click=()=>edits.edit(({clicks=0})=>({patch:{clicks:clicks+1},change:{cues:'a'},value:clicks+1}))
 const gate=hold(store,'edits')
 const first=click()
 await gate.entered
 const rest=Array.from({length:200},click)
 const rejected=assert.rejects(edits.edit(()=>{throw Error('Missing cue')}),/Missing cue/)
 await save('rating')
 record(50)
 await wait(5)
 assert.equal(state.clicks,undefined)
 assert.equal(read().clicks,undefined)
 assert.ok(edits.pending)
 state.outputs=[{url:'rtmp://127.0.0.1/test/example'}]
 advance()
 gate.resume()
 assert.equal(await first,1)
 assert.deepEqual(await Promise.all(rest),Array.from({length:200},(_,i)=>i+2))
 await rejected
 await finish()
 assert.equal(edits.pending,false)
 assert.deepEqual(observed,[1,200])
 assert.equal(flushed.filter(v=>v==='edits').length,3)
 assert.equal(read().clicks,201)
 assert.equal(read().lastAiredAt,50)
 assert.ok(vault.isSealed(read().outputs[0].url))
 assert.deepEqual(vault.decryptState(read()),state)
})

test('failed metadata flush or rename leaves disk and memory untouched, then the queue recovers',async t=>{
 const {store,state,read,finish,advance}=fixture(t)
 const edits=createStateEdits(store,state,JSON.stringify,advance)
 const update=()=>edits.edit(()=>({patch:{channel:'test'}}))
 store.onFlush=()=>{throw Error('disk full')}
 await assert.rejects(update(),/disk full/)
 store.onFlush=null
 const fail=t.mock.method(fs,'renameSync',()=>{throw Error('locked')})
 await assert.rejects(update(),/locked/)
 assert.deepEqual(state,{lastAiredAt:0})
 assert.deepEqual(read(),state)
 fail.mock.restore()
 await update()
 assert.equal(state.channel,'test')
 assert.deepEqual(read(),state)
 await finish()
})

test('a paused workflow cancels both playhead writes and can rearm while storage is stalled',async t=>{
 const {dir,file,store,read,flushed}=fixture(t)
 const disk=createCheckpoint(file,'playhead')
 const warnings=[]
 const clip={id:'clip',frames:100}
 const make=session=>bookmark(dir,{session},[clip],25,m=>warnings.push(m),['identity'],disk)
 const arm=make('first'),gate=hold(store,'playhead')
 const first=arm.write({position:1,keyframe:0},5)
 await gate.entered
 const second=arm.write({position:1,keyframe:20},6)
 assert.deepEqual(arm.restore(7),{index:0,frame:20})
 disk.cancel()
 fs.unlinkSync(file)
 assert.equal(disk.latest,null)
 const rearmed=make('next')
 const current=rearmed.write({position:1,keyframe:40},8)
 gate.resume()
 await Promise.all([first,second,current])
 assert.equal(read().frame,40)
 assert.equal(disk.pending,false)
 assert.deepEqual(flushed,['playhead','playhead'])
 assert.deepEqual(warnings,[])
})

test('receiver checkpoints yield through rename, retain only the latest queue and retry failed saves',async t=>{
 const {file,read,store,flushed}=fixture(t)
 const disk=createCheckpoint(file,'receivers')
 const gate=hold(store,'receivers')
 const first=disk.write('1')
 await gate.entered
 let last
 for(let i=2;i<=1000;i++)last=disk.write(String(i))
 assert.equal(disk.pending,true)
 assert.deepEqual(flushed,['receivers'])
 gate.resume()
 assert.ok(await first)
 assert.ok(await last)
 assert.deepEqual(flushed,['receivers','receivers'])
 assert.equal(read(),1000)
 const fail=t.mock.method(fs.promises,'rename',async()=>{throw Error('failed')})
 assert.equal(await disk.write('1001'),false)
 assert.equal(disk.saved,false)
 assert.equal(read(),1000)
 fail.mock.restore()
 assert.ok(await disk.write('1002'))
 assert.equal(read(),1002)
 assert.equal(disk.saved,true)
})

test('clearing a sponsor while the disk is slow never revives a delayed overlay',async t=>{
 const gate=Promise.withResolvers(),slot={id:'a',title:'sample'}
 const rotator=createSponsorRotator({getRotator:()=>({slots:[slot]}),getSettings:()=>({}),
  updateSlot:()=>gate.promise})
 t.after(()=>rotator.stop())
 const trigger=rotator.trigger()
 rotator.clear()
 gate.resolve()
 assert.equal(await trigger,null)
 assert.equal(rotator.currentActive(),null)
})

test('a slow history flush allows progress and coalesces later boundaries to one checkpoint',async t=>{
 const {store,record,read,history,finish,flushed,warnings}=fixture(t)
 const gate=hold(store,'history')
 record(1)
 await gate.entered
 for(let i=2;i<=10000;i++)record(i)
 await wait(5)
 assert.equal(history.pending,true)
 assert.equal(read().lastAiredAt,0)
 assert.deepEqual(flushed,['history'])
 gate.resume()
 await finish()
 assert.deepEqual(flushed,['history','history'])
 assert.equal(read().lastAiredAt,10000)
 assert.deepEqual(warnings,[])
})

for(const kind of ['captions','rating']){
 test(kind+' committing during a history flush supersedes active and queued checkpoints',async t=>{
  const {store,record,save,read,finish,flushed,warnings}=fixture(t)
  const gate=hold(store,'history')
  record(1)
  await gate.entered
  record(2)
  await save(kind)
  gate.resume()
  await finish()
  assert.deepEqual(read(),{lastAiredAt:2,[kind]:true})
  assert.deepEqual(flushed,['history',kind])
  assert.deepEqual(warnings,[])
 })

 test(kind+' captured before an air-history change must retry with the latest timestamp',async t=>{
  const {store,record,save,read,finish,flushed}=fixture(t)
  const gate=hold(store,kind)
  const saving=save(kind)
  await gate.entered
  record(1)
  gate.resume()
  await saving
  await finish()
  assert.deepEqual(read(),{lastAiredAt:1,[kind]:true})
  assert.equal(flushed.filter(v=>v===kind).length,2)
 })
}

test('a synchronous full save invalidates only earlier checkpoints',async t=>{
 const {file,store,record,history,read,finish,flushed}=fixture(t)
 const gate=hold(store,'history')
 record(1)
 await gate.entered
 record(2)
 fs.writeFileSync(file,JSON.stringify({lastAiredAt:2}))
 history.supersede()
 const next=hold(store,'history')
 record(3)
 gate.resume()
 await next.entered
 assert.equal(read().lastAiredAt,2)
 next.resume()
 await finish()
 assert.equal(read().lastAiredAt,3)
 assert.deepEqual(flushed,['history','history'])
})

test('failed flushes preserve the last good state and later boundaries still save',async t=>{
 const {store,record,save,read,finish,warnings}=fixture(t)
 store.onFlush=()=>{throw Error('disk error')}
 record(1)
 await finish()
 assert.deepEqual(warnings,['failed'])
 assert.equal(read().lastAiredAt,0)
 const gate=hold(store,'history')
 record(2)
 await gate.entered
 store.onFlush=()=>{throw Error('disk error')}
 await assert.rejects(save('captions'),/disk error/)
 gate.resume()
 await finish()
 assert.deepEqual(read(),{lastAiredAt:2})
})

test('a denied history rename preserves the last checkpoint and removes the staged file',async t=>{
 const {record,read,finish,warnings}=fixture(t)
 record(1)
 await finish()
 const denied=t.mock.method(fs,'renameSync',()=>{throw Object.assign(Error('in use'),{code:'EPERM'})})
 record(2)
 await finish()
 assert.deepEqual(warnings,['failed'])
 assert.equal(read().lastAiredAt,1)
 denied.mock.restore()
 record(3)
 await finish()
 assert.equal(read().lastAiredAt,3)
})

test('graceful process exit drains active and queued history without a keepalive timer',t=>{
 const {read,file,dir}=fixture(t)
 const log=join(dir,'activity.json')
 execFileSync(process.execPath,['--input-type=module','-e',`
  import {createActivityLog,createHistoryWriter} from './src/vault.mjs'
  const {note}=createActivityLog(process.argv[2])
  const history=createHistoryWriter(process.argv[1],()=>{process.exitCode=1})
  note('Started')
  for(let lastAiredAt=1;lastAiredAt<=100;lastAiredAt++)history.write(JSON.stringify({lastAiredAt}))
  note('Stop requested.')
 `,file,log],{timeout:10000,windowsHide:true})
 assert.equal(read().lastAiredAt,100)
 assert.deepEqual(createActivityLog(log).events.map(e=>e.message),['Stop requested.','Started'])
})

test('slow activity logging keeps Stop visible and exports a bounded, complete snapshot',async t=>{
 const {dir}=fixture(t)
 const file=join(dir,'activity.json'),log=createActivityLog(file)
 const rename=fs.promises.rename
 const gate=Promise.withResolvers(),entered=Promise.withResolvers()
 let renames=0
 t.mock.method(fs.promises,'rename',async(from,to)=>{
  if(++renames===1){entered.resolve();await gate.promise}
  return rename(from,to)
 })
 log.note('Started')
 await entered.promise
 for(let i=0;i<1000;i++)log.note('Failure '+i,'error')
 log.note('Stop requested.')
 const exported=log.snapshot()
 assert.equal(log.events[0].message,'Stop requested.')
 assert.equal(log.events.length,200)
 assert.equal(log.pending,true)
 assert.equal(renames,1)
 gate.resolve()
 const persisted=await exported
 assert.deepEqual(persisted,JSON.parse(fs.readFileSync(file)))
 assert.deepEqual(persisted,log.events)
 assert.equal(persisted[1].level,'error')
 assert.equal(renames,2)
 assert.equal(log.saved,true)
 assert.equal(log.pending,false)
})

test('failed activity promotion keeps the previous file and makes the new events available for export',async t=>{
 const {dir}=fixture(t)
 const file=join(dir,'activity.json'),log=createActivityLog(file)
 log.note('Before')
 const before=await log.snapshot()
 const blocked=t.mock.method(fs.promises,'rename',async()=>{throw Error('storage unavailable')})
 log.note('Playback failed','error')
 assert.equal((await log.snapshot())[0].message,'Playback failed')
 assert.equal(log.saved,false)
 assert.deepEqual(JSON.parse(fs.readFileSync(file)),before)
 assert.deepEqual(fs.readdirSync(dir).sort(),['activity.json','state.json'])
 blocked.mock.restore()
 log.note('Recovered')
 assert.deepEqual(await log.snapshot(),JSON.parse(fs.readFileSync(file)))
 assert.equal(log.saved,true)
 assert.equal(log.events.length,3)
})
