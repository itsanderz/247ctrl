import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {syncBuiltinESMExports} from 'node:module'
import childProcess from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRelay} from './relay.js'
import {supervise,verify} from './supervisor.js'

// In-memory FFmpeg processes. No media files, network listeners or platform keys.
function publishers(t){
 const children=[]
 const spawn=t.mock.method(childProcess,'spawn',()=>{
  const child=new EventEmitter()
  child.stdout=new PassThrough()
  child.stderr=new PassThrough()
  child.stdin=Object.assign(new EventEmitter(),{
   writableLength:0,count:0,cork(){},uncork(){},write(){this.count++}
  })
  child.kill=()=>child.emit('close',null)
  children.push(child)
  return child
 })
 syncBuiltinESMExports()
 t.after(()=>{spawn.mock.restore();syncBuiltinESMExports()})
 return children
}

test('a bad seek gets one unseeked retry before returning to the normal queue',t=>{
 const children=publishers(t)
 const dir=mkdtempSync(join(tmpdir(),'247-seek-'))
 writeFileSync(join(dir,'queue.txt'),'')
 const notes=[]
 const relay=createRelay(dir,null,msg=>notes.push(msg),[],24,[{id:'a',frames:200}],false,{index:0,frame:48})
 t.after(()=>{relay.stop();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
 children[0].emit('close',1)
 assert.equal(children.length,2)
 assert.match(notes.at(-1),/Restarting this recording/)
 children[1].emit('close',1)
 assert.equal(children.length,3)
 assert.match(notes.at(-1),/Continuing the queue/)
 assert.equal(relay.state.backup,'warming')
})

test('relay records overflow and rejoins on a keyframe without interrupting the other publisher',t=>{
 const children=publishers(t)
 const dir=mkdtempSync(join(tmpdir(),'247-output-'))
 writeFileSync(join(dir,'queue.txt'),'')
 const relay=createRelay(dir,null,()=>{})
 const notes=[]
 const makeJob=name=>supervise({name,url:'rtmp://invalid/private-key'},dir,relay,m=>notes.push(m),()=>{})
 const slow=makeJob('slow'),healthy=makeJob('healthy')
 t.after(()=>{
  slow.stop();healthy.stop();relay.stop()
  rmSync(dir,{recursive:true,force:true,maxRetries:5})
 })
 const [reader,first,second]=children
 function tag(type,kind,key=false){
  const packet=Buffer.alloc(20)
  packet[0]=type;packet.writeUIntBE(5,1,3)
  packet[11]=key?0x17:0x27;packet[12]=kind
  reader.stdout.write(packet)
 }
 reader.stdout.write(Buffer.alloc(13))
 tag(9,0);tag(8,0);tag(8,1);tag(9,1,true)
 first.stdout.write('frame=1\n');second.stdout.write('frame=1\n')
 const before=second.stdin.count
 assert.ok(before>0)
 first.stdin.writableLength=4*1024*1024+1
 tag(9,1)
 assert.equal(slow.status,'retrying')
 assert.match(slow.lastError,/queue exceeded 4 MiB/)
 assert.equal(slow.peakQueueBytes,4*1024*1024+1)
 assert.equal(slow.backpressureRestarts,1)
 assert.equal(slow.queueBytes,0)
 assert.equal(slow.history[0].message,slow.lastError)
 slow.retry()
 tag(9,1)
 assert.equal(children[3].stdin.count,0)
 tag(9,1,true)
 assert.ok(children[3].stdin.count>0)
 children[3].stdout.write('frame=1\n')
 assert.match(slow.history[0].message,/Sender resumed/)
 assert.equal(slow.lastError,'')
 assert.equal(healthy.retries,0)
 assert.equal(healthy.status,'running')
 assert.equal(second.stdin.count,before+3)
 assert.doesNotMatch(JSON.stringify({notes,slow,healthy}),/private-key/)
})

test('a brief burst is ignored, sustained congestion clears, and session history stays bounded',t=>{
 publishers(t)
 let sample
 const relay={subscribe(_,onQueue){sample=onQueue}}
 const job=supervise({name:'sample'},'',relay,()=>{},()=>{})
 t.after(()=>job.stop())
 sample(300000,0,false);sample(400000,999,false)
 assert.equal(job.congested,false)
 sample(0,1001,false)
 assert.equal(job.history.length,0)
 for(let i=1;i<=10;i++){
  sample(300000,i*3000,false);sample(300000,i*3000+1050,false)
  assert.equal(job.queueMs,1050)
  assert.equal(job.congested,true)
  sample(0,i*3000+1100,false)
  assert.equal(job.congested,false)
 }
 assert.equal(job.history.length,12)
 assert.match(job.history[0].message,/cleared/)
 assert.equal(job.retries,0)
})

test('receiver history is independent of sender progress and invalidated after a reconnect',t=>{
 const children=publishers(t)
 const output={name:'sample',url:'rtmp://invalid/private-key',monitor:'rtmp://invalid/private-monitor',autoCheck:true}
 const job=supervise(output,'',null,()=>{},()=>{})
 t.after(()=>job.stop())
 children[0].stdout.write('out_time_us=1234\n')
 verify(job)
 children[1].stderr.write('rejected private-monitor\n')
 children[1].emit('close',1)
 assert.equal(job.status,'running')
 assert.equal(job.delivery,'unconfirmed')
 assert.equal(job.history[0].message,'Receiver unconfirmed')
 verify(job)
 children[2].stdout.write('#tb 0: 1/1\n#tb 1: 1/1\n0,0,0,3\n1,0,0,3\n0,3,3,3\n1,3,3,3\n')
 children[2].emit('close',0)
 assert.equal(job.delivery,'confirmed')
 assert.ok(job.checked>0)
 assert.match(job.history[0].message,/audio and video sampled/)
 children[0].emit('close',1)
 job.retry()
 children[3].stdout.write('frame=1\n')
 assert.equal(job.delivery,'unchecked')
 assert.equal(job.checked,0)
 assert.equal(job.awaitingReceiver,true)
 assert.ok(job.nextCheck>0)
 assert.doesNotMatch(JSON.stringify(job),/private-key|private-monitor|rtmp:/)
})
