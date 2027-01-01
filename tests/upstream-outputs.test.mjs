import test from 'node:test'
import assert from 'node:assert/strict'
import childProcess,{execFileSync,spawnSync} from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {decodeArgs} from '../src/continuity.mjs'
import {supervise,verify} from '../src/supervisor.js'

// Publishers and probes stay in memory. Only the local signal generator runs.
function outputs(t){
 const children=[],jobs=[],notes=[]
 const mock=t.mock.method(childProcess,'spawn',(_bin,args)=>{
  const child=Object.assign(new EventEmitter(),{args,stdout:new PassThrough(),stderr:new PassThrough()})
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
  const job=supervise({name:'fixture',url:'rtmp://invalid/key',monitor:'rtmp://invalid/check',autoCheck:true},'',relay,m=>notes.push(m),()=>{})
  jobs.push(job)
  children.at(-1).stdout.write('frame=1\n')
  return job
 }
 return {children,start,notes}
}

test('failed outputs expose only fixed hints, even when a private error is split across writes',t=>{
 const {children,start,notes}=outputs(t)
 const sibling=start()
 for(const [text,expected] of [
  ['Server error: Already publishing',/another publisher/i],
  ['NetStream.Publish.BadName',/stream key.*publisher/i],
  ['Server error: Authentication failed',/authentication/i],
  ['Failed to resolve hostname private-host',/resolve/i],
  ['Connection refused',/refused/i],
  ['Connection timed out',/timed out/i],
  ['Connection reset by peer',/connection lost/i],
  ['Input/output error',/^Publisher exited \(1\)$/]
 ]){
  const job=start(),child=children.at(-1)
  child.stderr.write('[rtmp @ private-id] rtmps://private-host/app/test-secret '+text.slice(0,-4))
  child.stderr.write(text.slice(-4)+' private-note\n')
  child.emit('close',1)
  assert.equal(job.status,'retrying')
  assert.match(job.lastError,expected)
  assert.equal(job.history[0].message,job.lastError)
  assert.doesNotMatch(JSON.stringify({job,notes}),/private-|test-secret|rtmps?:/)
 }
 assert.equal(sibling.status,'running')
 assert.equal(sibling.retries,0)
})

test('new progress discards transient connection errors and a watchdog stall takes precedence',t=>{
 const {children,start}=outputs(t)
 let now=1,watch
 t.mock.method(performance,'now',()=>now)
 t.mock.method(Date,'now',()=>1700000000000+now)
 t.mock.method(globalThis,'setInterval',fn=>{watch=fn})
 const first=start()
 children[0].stderr.write('Connection refused\n')
 children[0].stdout.write('frame=2\n')
 children[0].emit('close',1)
 assert.equal(first.lastError,'Publisher exited (1)')
 const second=start()
 const lastProgress=second.updated
 children[1].stderr.write('Connection refused\n')
 now+=11000
 children[1].stdout.write('frame=1\nout_time_us=11000000\n')
 watch()
 assert.equal(second.lastError,'Frame progress stalled')
 assert.equal(second.status,'retrying')
 assert.equal(second.outageAt,lastProgress)
 now+=500
 second.retry()
 children[2].stdout.write('frame=1\n')
 assert.equal(second.recoveryMs,11500)
 assert.equal(second.outageAt,null)
 assert.equal(second.history[0].message,'Sender resumed after 11.5 s')
})

test('a stalled reconnect preserves the original disconnect time until stream-copy progress returns',t=>{
 const {children,start}=outputs(t)
 let now=1,watch
 t.mock.method(performance,'now',()=>now)
 t.mock.method(Date,'now',()=>1700000000000+now)
 t.mock.method(globalThis,'setInterval',fn=>{watch=fn})
 const job=start()
 now+=3000
 children[0].emit('close',1)
 const disconnected=Date.now()
 assert.equal(job.outageAt,disconnected)
 now+=500
 job.retry()
 now+=21000
 watch()
 assert.equal(job.status,'retrying')
 assert.equal(job.outageAt,disconnected)
 now+=3000
 job.retry()
 children[2].stdout.write('out_time_us=1000000\n')
 assert.equal(job.recoveryMs,24500)
 assert.equal(job.outageAt,null)
})

function sample(video){
 const audio=[0,1,2,3,4,5,6]
 return '#tb 0: 1/1\n#tb 1: 1/1\n'+[video,audio].map((frames,id)=>
  frames.map(pts=>[id,pts,pts,1].join(',')+'\n').join('')).join('')
}

test('receiver catches real clock resets hidden by FFmpeg subsampling and mux timestamp correction',t=>{
 const {children,start}=outputs(t),job=start()
 for(const reset of ['video','audio',null]){
  verify(job)
  const probe=children.at(-1)
  // Replace only the network inputs. Exercise the exact filters requested by verify().
  const filters=probe.args.slice(probe.args.indexOf('-t')).map(x=>x==='0:a:0'?'1:a:0':x)
  const jump="setpts='if(gte(T,4),PTS-4/TB,PTS)'"
  const source='testsrc2=s=96x54:r=10:d='+(reset==='video'?'11,'+jump:'7')
  const audio=reset==='audio'?'sine=d=11,a'+jump:'sine=d=7'
  const {status,stdout,stderr}=spawnSync('ffmpeg',['-nostdin','-nostats','-hide_banner',
   '-f','lavfi','-i',source,'-f','lavfi','-i',audio,...filters])
  assert.equal(status,0)
  probe.stdout.write(stdout)
  probe.stderr.write(stderr)
  probe.emit('close',status)
  assert.equal(job.delivery,reset?'unconfirmed':'confirmed')
  if(reset)assert.match(job.history[0].message,new RegExp('incomplete '+reset))
 }
 assert.equal(job.missed,0)
 assert.equal(job.retries,0)
 assert.doesNotMatch(JSON.stringify(job),/testsrc2|setpts|showinfo|sine=/)
 assert.doesNotMatch(decodeArgs(8).join(' '),/showinfo/)
})

test('a receiver timeline restart inside a sample is unconfirmed even if both tracks finish together',t=>{
 const {children,start}=outputs(t),job=start()
 verify(job)
 children[1].stdout.write(sample([0,1,2,3,4,0,1,2,3,4,5,6]))
 children[1].emit('close',0)
 assert.equal(job.delivery,'unconfirmed')
 assert.match(job.history[0].message,/video/)
 assert.equal(job.status,'running')
})

test('a timed-out receiver cannot confirm from buffered frames and a late successful exit',t=>{
 const {children,start}=outputs(t),job=start()
 let expire,confirmed
 t.mock.method(globalThis,'setTimeout',fn=>{expire=fn;return {unref(){}}})
 verify(job,ok=>{confirmed=ok})
 const probe=children[1]
 probe.kill=()=>true
 probe.stdout.write(sample([0,1,2,3,4,5,6]))
 expire()
 probe.emit('close',0)
 assert.equal(confirmed,false)
 assert.equal(job.delivery,'unconfirmed')
 assert.match(job.history[0].message,/timed out/i)
 assert.equal(job.missed,1)
 assert.equal(job.status,'running')
})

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
