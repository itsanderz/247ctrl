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

// Exercise the FLV boundary after demux, with a persistent receiver across cuts.
function feeds(t){
 const readers=publishers(t)
 const dir=mkdtempSync(join(tmpdir(),'247-flv-'))
 writeFileSync(join(dir,'queue.txt'),'')
 const relay=createRelay(dir,'rtmp://127.0.0.1/local/input',()=>{})
 t.after(()=>{relay.stop();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
 const packets=[]
 const stdin=new PassThrough()
 stdin.on('data',b=>{if(b.length>13)packets.push(b)})
 relay.subscribe({stdin})
 function source({stdout}){
  function send(time,...data){
   const b=Buffer.alloc(15+data.length)
   b[0]=data[0]===0xaf?8:9
   b.writeUIntBE(data.length,1,3)
   b.writeUIntBE(time&0xffffff,4,3);b[7]=time>>>24
   b.set(data,11);b.writeUInt32BE(b.length-4,b.length-4)
   stdout.write(b)
  }
  stdout.write(Buffer.alloc(13))
  send(0,0x17,0,0,0,0,1,66,0,30,255,225,0,1,0x67,1,0,1,0x68)
  send(0,0xaf,0,0x11,0x90)
  return {send,audio:(ms,id=1)=>send(ms,0xaf,1,id),
   video:(ms,key=true)=>send(ms,key?0x17:0x27,1,0,0,0,0,0,0,1,key?0x65:0x41)}
 }
 return {vod:source(readers[0]),live:source(readers[1]),packets,state:relay.state}
}

test('AAC before the first keyframe survives the cut, excluding older samples',t=>{
 const {vod,packets}=feeds(t)
 vod.audio(0,8);vod.audio(21,9);vod.video(21)
 assert.deepEqual(packets.map(b=>[b[0],b[12]]),[[9,0],[8,0],[9,1],[8,1]])
 assert.equal(packets.at(-1)[13],9)
 assert.equal(packets.at(-1).readUIntBE(4,3),0)
})

test('a live keyframe before audio is usable immediately and empty headers never replace good ones',t=>{
 const {live,packets,state}=feeds(t)
 live.send(0,0x17,0,0,0,0);live.send(0,0xaf,0)
 live.video(0);live.video(40,false)
 assert.equal(packets.length,0)
 live.audio(41)
 assert.equal(state.source,'live')
 assert.deepEqual(packets.map(b=>b[0]),[9,8,9,9,8])
 assert.equal(packets[0][16],1)
 assert.equal(packets[1][13],0x11)
})

test('live clock rollback waits for fresh audio and a keyframe and keeps the publisher timeline',t=>{
 const {live,vod,packets,state}=feeds(t)
 live.audio(6000);live.video(6000);live.video(6040,false)
 const before=packets.at(-1).readUIntBE(4,3)
 live.video(0,false)
 assert.equal(state.live,'checking')
 vod.audio(42);vod.video(42)
 assert.equal(state.source,'playlist')
 live.video(80)
 assert.equal(state.source,'playlist')
 live.audio(80)
 assert.equal(state.source,'live')
 assert.ok(packets.at(-1).readUIntBE(4,3)>before)
 assert.equal(packets.filter(b=>b[12]===0).length,2)
})

test('a normal FLV clock rollover leaves both tracks in the same live session',t=>{
 const {live,packets,state}=feeds(t)
 live.audio(2**32-20);live.video(2**32-20)
 live.audio(1);live.video(20,false)
 assert.equal(state.live,'healthy')
 assert.equal(packets.at(-1).readUIntBE(4,3),40)
 assert.equal(state.switches,0)
})

test('early audio ahead of the keyframe waits for its time without delaying video',t=>{
 const {live,packets}=feeds(t)
 live.audio(0,4);live.audio(80,5);live.video(0);live.video(40,false)
 assert.deepEqual(packets.slice(2).map(b=>b.readUIntBE(4,3)),[0,0,40])
 live.video(80,false)
 assert.deepEqual(packets.slice(2).map(b=>b.readUIntBE(4,3)),[0,0,40,80,80])
 assert.equal(packets.at(-2)[13],5)
})

test('late first audio is inserted at its own time inside the video prefix',t=>{
 const {live,packets}=feeds(t)
 live.video(100);live.video(140,false);live.audio(121)
 assert.deepEqual(packets.slice(2).map(b=>[b[0],b.readUIntBE(4,3)]),[[9,0],[8,21],[9,40]])
})

test('bounded startup drops an oversized video prefix and ignores stale audio across a restart',t=>{
 const {live,packets,state}=feeds(t)
 live.video(0)
 for(let i=1;i<=512;i++)live.video(i,false)
 live.audio(6000)
 assert.equal(packets.length,0)
 live.video(0)
 assert.equal(state.source,'waiting')
 live.audio(0)
 assert.equal(state.source,'live')
 assert.equal(packets.length,4)
})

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
  const packet=Buffer.alloc(21)
  packet[0]=type;packet.writeUIntBE(6,1,3)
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
