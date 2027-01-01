import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {createIncidentContext} from '../src/incident-context.mjs'

function fixture(t,options){
 const abort=new AbortController()
 t.after(()=>abort.abort())
 t.mock.timers.enable({apis:['Date','setInterval','setTimeout'],now:100000})
 t.mock.method(performance,'now',()=>Date.now())
 const context=createIncidentContext({dir:()=>'/private/path',signal:abort.signal},options)
 return {
  stop:()=>abort.abort(),
  snapshot:(at=Date.now(),ms=410,cpu)=>context.snapshot(at,ms,cpu),
  async tick(seconds=1){
   for(let i=0;i<seconds;i++){
    t.mock.timers.tick(1000)
    await new Promise(resolve=>setImmediate(resolve))
   }
  }
 }
}

test('CPU windows and metadata probes stay bounded, timestamped and anonymous',async t=>{
 let reads=0,probes=0
 const slow=Promise.withResolvers()
 const {snapshot,tick,stop}=fixture(t,{
  platform:'linux',
  probe:async path=>{
   probes++
   if(probes===1)await slow.promise
   else throw Error(path)
  },
  read:async()=>{
   reads++
   return 'CommitLimit: 4096 kB\nCommitted_AS: '+(reads===1?5120:1024)+' kB\n'
  }
 })
 await tick(3)
 const slowEnd=Date.now()
 assert.equal(probes,1)
 assert.deepEqual(snapshot().metadata,{pendingSince:101000})
 assert.equal(snapshot().sample.intervalMs,1000)
 assert.ok(snapshot().sample.processCpuPct>=0)
 assert.ok(snapshot().sample.freeMiB>=0)
 assert.equal(snapshot().threadOffCpuMs,undefined)
 assert.equal(snapshot(undefined,410,23.7).threadOffCpuMs,386)
 assert.equal(snapshot(undefined,410,420).threadOffCpuMs,0)
 slow.resolve()
 await new Promise(resolve=>setImmediate(resolve))
 await tick()
 assert.equal(snapshot().metadata.ok,false)
 assert.equal(snapshot().commit.pct,25)
 assert.deepEqual(snapshot(101000).commit,{at:101000,usedMiB:5,limitMiB:4,pct:125})
 assert.doesNotMatch(JSON.stringify(snapshot()),/private|path|Error/)
 await tick(12)
 assert.equal(snapshot(slowEnd).sample,undefined)
 assert.equal(snapshot(slowEnd).commit,undefined)
 assert.equal(snapshot(slowEnd).metadata,undefined)
 stop()
 await tick(13)
 assert.equal(reads,16)
 assert.equal(snapshot().sample,undefined)
})

test('metadata and memory latency cannot enqueue overlapping probes',async t=>{
 const io=Promise.withResolvers()
 let requests=0
 async function block(){requests++;await io.promise}
 const {snapshot,tick}=fixture(t,{platform:'linux',read:block,probe:block})
 await tick(4)
 assert.equal(requests,2)
 io.resolve()
 await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(snapshot().metadata,{at:104000,ok:true,ms:3000})
 assert.equal(snapshot().commit,undefined)
})

function counter(t){
 const root=process.env.SystemRoot
 t.after(()=>{if(root===undefined)delete process.env.SystemRoot;else process.env.SystemRoot=root})
 process.env.SystemRoot='C:\\Windows'
 const child=Object.assign(new EventEmitter(),{
  stdin:new PassThrough(),stdout:new PassThrough(),unref(){},kill(){this.killed=true}
 })
 const launches=[]
 const context=fixture(t,{platform:'win32',probe:async()=>{},launch:(...args)=>{
  launches.push(args)
  return child
 }})
 return {...context,child,launches}
}

test('Windows counters use one hidden helper, no credentials, and stop with the engine',async t=>{
 const {snapshot,stop,tick,child,launches}=counter(t)
 await tick(29)
 assert.equal(launches.length,0)
 await tick()
 const [path,args,options]=launches[0]
 assert.equal(path,'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe')
 assert.ok(options.windowsHide&&!options.shell)
 assert.deepEqual(options.env,{SystemRoot:'C:\\Windows'})
 assert.ok(args.includes('-NoProfile')&&args.includes('-NonInteractive'))
 assert.equal(child.stdin.read().toString(),'\n')
 await tick(2)
 assert.equal(child.stdin.read(),null)
 child.stdout.write('131000 7340032 ')
 child.stdout.write('8388608\r\n')
 assert.equal(snapshot(130999).commit,undefined)
 assert.deepEqual(snapshot().commit,{at:131000,usedMiB:7,limitMiB:8,pct:87.5})
 await tick()
 assert.equal(child.stdin.read().toString(),'\n')
 stop()
 assert.ok(child.killed&&child.stdout.destroyed&&child.stdin.destroyed)
})

for(const fault of ['silent','blocked','malformed','untrusted path'])test('Windows sampler degrades safely when '+fault,async t=>{
 const {snapshot,tick,child,launches}=counter(t)
 if(fault==='untrusted path')process.env.SystemRoot='D:\\Windows'
 await tick(30)
 if(fault==='blocked')child.emit('error',Error('private data'))
 if(fault==='malformed')child.stdout.write('private data\n')
 await tick(12)
 assert.equal(launches.length,fault==='untrusted path'?0:1)
 if(launches.length)assert.ok(child.killed)
 assert.equal(snapshot().commit,undefined)
 assert.equal(snapshot().metadata.ok,true)
 assert.doesNotMatch(JSON.stringify(snapshot()),/private/)
})
