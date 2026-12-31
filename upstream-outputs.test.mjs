import test from 'node:test'
import assert from 'node:assert/strict'
import childProcess,{execFileSync} from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {decodeArgs} from './continuity.mjs'
import {supervise,verify} from './supervisor.js'

// Publishers and probes stay in memory. Only the local signal generator runs.
function outputs(t){
 const children=[],jobs=[]
 const mock=t.mock.method(childProcess,'spawn',()=>{
  const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stderr:new PassThrough()})
  child.kill=()=>child.emit('close',null)
  children.push(child)
  return child
 })
 syncBuiltinESMExports()
 t.after(()=>{
  for(const job of jobs)job.stop()
  mock.mock.restore();syncBuiltinESMExports()
 })
 function start(relay=null){
  const job=supervise({name:'fixture',url:'rtmp://invalid/key',monitor:'rtmp://invalid/check',autoCheck:true},'',relay,()=>{},()=>{})
  jobs.push(job)
  children.at(-1).stdout.write('frame=1\n')
  return job
 }
 return {children,start}
}

// FFmpeg can exit successfully after one track ends halfway through a sample.
for(const [video,audio,missing,gap] of [[3.6,7,'video'],[7,3.6,'audio'],[7,7,'video',true],[7,7,'audio',true],[7,7,null]]){
 test('receiver sample with '+(gap?'a gap in '+missing:missing?'truncated '+missing:'both tracks advancing'),t=>{
  const decode=decodeArgs(3).map(x=>x==='0:a:0'?'1:a:0':x)
  let frames=execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=s=96x54:r=10:d='+video,
   '-f','lavfi','-i','sine=sample_rate=48000:d='+audio,'-t','7',...decode],{encoding:'utf8'})
  if(gap){
   // Drop the middle four seconds after decode so no filter can fill the gap.
   const id=missing==='audio'?1:0
   const [,num,den]=frames.match(new RegExp('#tb '+id+': ([0-9]+)/([0-9]+)'))
   frames=frames.split('\n').filter(line=>{
    if(!line.startsWith(id+','))return true
    const seconds=Number(line.split(',')[2])*num/den
    return seconds<1||seconds>=5
   }).join('\n')
  }
  const {children,start}=outputs(t),job=start()
  let reported
  verify(job,ok=>{reported=ok})
  children[1].stdout.write(frames)
  children[1].emit('close',0)
  assert.equal(reported,!missing)
  assert.equal(job.delivery,missing?'unconfirmed':'confirmed')
  assert.equal(job.missed,missing?1:0)
  if(missing)assert.match(job.history[0].message,new RegExp(missing))
  assert.equal(job.status,'running')
  assert.equal(job.retries,0)
 })
}

test('stopping or reconnecting cancels receiver callbacks before terminating the probe',t=>{
 const {children,start}=outputs(t)
 const job=start(),sibling=start(),reports=[]
 verify(job,ok=>reports.push(ok))
 children[0].emit('close',1)
 assert.equal(job.status,'retrying')
 job.retry()
 assert.throws(()=>job.retry())
 children.at(-1).stdout.write('frame=1\n')
 verify(job,ok=>reports.push(ok))
 job.stop()
 assert.deepEqual(reports,[])
 assert.throws(()=>job.retry())
 assert.equal(sibling.status,'running')
 assert.equal(sibling.retries,0)
})

test('buffered progress from a failed publisher cannot end its outage or change a replacement',t=>{
 let queue
 const {children,start}=outputs(t)
 const job=start({subscribe(_child,onQueue){queue=onQueue}})
 children[0].emit('close',1)
 const outage=job.outageAt
 job.retry()
 queue(5*1024*1024,10,true)
 children[1].stdout.write('frame=1\n')
 assert.equal(job.outageAt,outage)
 assert.equal(job.recoveredAt,undefined)
 children[1].emit('close',null)
 assert.equal(job.status,'retrying')
 assert.equal(job.failures,2)
 job.retry()
 children[1].stdout.write('frame=1000\n')
 children[1].emit('error',Error('stale process'))
 assert.equal(job.frame,0)
 children[2].stdout.write('frame=2\n')
 assert.equal(job.frame,2)
 assert.equal(job.outageAt,null)
 assert.equal(job.history.filter(e=>e.message.startsWith('Sender resumed')).length,1)
})

test('a late retry callback cannot start another publisher during manual reconnect or after Stop',t=>{
 const {children,start}=outputs(t)
 const job=start(),pending=[]
 // Deliberately invoke cancelled callbacks to exercise the start guard.
 t.mock.method(globalThis,'setTimeout',(run,delay)=>{
  pending.push({run,delay})
  return {unref(){}}
 })
 children[0].emit('close',1)
 assert.equal(pending[0].delay,500)
 job.retry()
 pending[0].run()
 assert.equal(children.length,2)
 children[1].emit('close',1)
 assert.equal(pending[1].delay,3000)
 pending[0].run()
 assert.equal(job.status,'retrying')
 job.stop()
 pending[1].run()
 assert.equal(children.length,2)
 assert.throws(()=>job.retry())
})
