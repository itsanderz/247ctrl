import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {execFileSync} from 'node:child_process'
import {createBus} from '../src/bus.mjs'

test('full viewer histories survive failed writes and release closed polls',t=>{
 // Isolate the million queued promises from test-runner instrumentation.
 const {retainedMiB,releasedMiB}=JSON.parse(execFileSync(process.execPath,
  ['--expose-gc','tests/support/audience-capacity.mjs'],{timeout:180000,windowsHide:true,encoding:'utf8'}))
 t.diagnostic('Viewer history retained '+retainedMiB.toFixed(1)+' MiB and released '+releasedMiB.toFixed(1)+' MiB on close')
 // The current arrays use 27.5 MiB, including 5.5 MiB for a full ballot.
 // Leave room for V8 bookkeeping and normal variation between versions.
 assert.ok(retainedMiB<48,'Viewer history retained too much memory')
 assert.ok(releasedMiB>4,'Closed poll still retains viewer history')
})

test('262,144 dashboard connections release every subscription during slow-client failures',t=>{
 const bus=createBus()
 t.after(()=>bus.close())
 const scopes=['admin','watch','remote']
 for(let i=0;i<4096;i++){
  const scope=scopes[i%scopes.length]
  let delivered=0,dropped=0
  const requests=Array.from({length:64},(_,j)=>{
   const req=new EventEmitter()
   const res={writeHead(){},write(frame){if(frame.startsWith('event: state'))delivered++},
    destroy(){dropped++},end(){}}
   assert.ok(bus.subscribe(scope,req,res))
   if(j%4===0)res.writableLength=256*1024+1
   return req
  })
  let status
  assert.equal(bus.subscribe(scope,new EventEmitter(),{writeHead(code){status=code},end(){}}),false)
  assert.equal(status,503)
  bus.emit(scope,'state',{i})
  assert.equal(delivered,48)
  assert.equal(dropped,16)
  assert.equal(bus.count(),48)
  for(const req of requests)req.emit('close')
  assert.equal(bus.count(),0)
 }
})
