import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {syncBuiltinESMExports} from 'node:module'
import childProcess from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRelay} from '../src/relay.js'
import {supervise,verify} from '../src/supervisor.js'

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

// AVC sequence header from a local FFmpeg 160x90 synthetic color source.
const sequence=Buffer.from('17000000000142c00affe100186742c00ada0a37e4c044000003000400000300c03c489a8001000468ce0fc8','hex')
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
  send(0,...sequence)
  send(0,0xaf,0,0x11,0x90)
  return {send,audio:(ms,id=1)=>send(ms,0xaf,1,id),
   video:(ms,key=true)=>send(ms,key?0x17:0x27,1,0,0,0,0,0,0,2,key?0x65:0x41,0x88)}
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

test('a malformed replacement configuration does not evict the established AVC stream',t=>{
 const {live,packets,state}=feeds(t)
 live.audio(0);live.video(0)
 live.send(1,...sequence.subarray(0,-1))
 live.send(2,...sequence.subarray(0,-6),0,0)
 const wrongType=Buffer.from(sequence)
 wrongType[13]=0x68
 live.send(3,...wrongType)
 live.video(40,false)
 assert.equal(state.live,'healthy')
 assert.equal(state.source,'live')
 assert.equal(packets.at(-1).readUIntBE(4,3),40)
})

test('truncated, metadata-only and false keyframes cannot take over a healthy backup',t=>{
 const {vod,live,packets,state}=feeds(t)
 vod.audio(0);vod.video(0)
 live.audio(100)
 for(const bad of [[0,0,0,7,0x65,1],[0,0,0,0],[0,0,0,2,6,0x80],[0,0,0,2,0x41,1],[0,0,0,2,0x65,1,0]])
  live.send(100,0x17,1,0,0,0,...bad)
 assert.equal(state.source,'playlist')
 assert.equal(packets.length,4)
 live.send(120,0x17,1,0,0,0,0,0,0,2,9,0xf0,0,0,0,2,0x65,0x88)
 assert.equal(state.source,'live')
 assert.equal(packets.length,5)
})

test('an immediate x264 open-GOP recovery point plus a picture remains a usable join',t=>{
 const {live,state}=feeds(t)
 live.audio(0)
 // Recovery-point SEI (zero frames until recovery) from a local open-GOP encode.
 const recovery=[0,0,0,5,6,6,1,0xc4,0x80]
 live.send(0,0x17,1,0,0,0,...recovery)
 assert.equal(state.source,'waiting')
 live.send(0,0x17,1,0,0,0,...recovery,0,0,0,4,0x41,0x88,0xee,0x42)
 assert.equal(state.source,'live')
})

test('one stray audio timestamp cannot contaminate a healthy clock or pin the next live join',t=>{
 const {live,vod,state,packets}=feeds(t)
 live.audio(0);live.video(21)
 live.audio(65000)
 vod.audio(0);vod.video(0)
 assert.equal(state.source,'playlist')
 live.video(61,false)
 live.audio(64)
 live.video(101)
 live.audio(106)
 assert.equal(state.source,'live')
 assert.ok(packets.every(b=>b.readUIntBE(4,3)<500))
})

for(const first of ['audio','video'])test('a forward jump on '+first+' re-anchors both tracks without a publisher time jump',t=>{
 const {vod,live,packets,state}=feeds(t)
 live.audio(0);live.video(0);live.video(40,false)
 const before=packets.length
 live[first](65000)
 assert.equal(packets.length,before)
 assert.equal(state.live,'checking')
 vod.audio(50);vod.video(50)
 assert.equal(state.source,'playlist')
 live[first==='audio'?'video':'audio'](65000)
 assert.equal(state.source,'live')
 live.video(65040,false)
 const times=packets.slice(2).map(b=>b.readUIntBE(4,3))
 assert.ok(times.at(-1)>40&&times.at(-1)<500)
 assert.deepEqual(times,times.slice().sort((a,b)=>a-b))
 assert.equal(packets.filter(b=>b[12]===0).length,2)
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
 const feed=source(reader)
 feed.audio(0);feed.video(0)
 first.stdout.write('frame=1\n');second.stdout.write('frame=1\n')
 const before=second.stdin.count
 assert.ok(before>0)
 first.stdin.writableLength=4*1024*1024+1
 feed.video(40,false)
 assert.equal(slow.status,'retrying')
 assert.match(slow.lastError,/queue exceeded 4 MiB/)
 assert.equal(slow.peakQueueBytes,4*1024*1024+1)
 assert.equal(slow.backpressureRestarts,1)
 assert.equal(slow.queueBytes,0)
 assert.equal(slow.history[0].message,slow.lastError)
 slow.retry()
 feed.video(80,false)
 assert.equal(children[3].stdin.count,0)
 feed.video(120)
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
 const confirm=()=>{
  verify(job,ok=>{job.lastVerified=[ok,...job.issues].join()})
  const probe=children.at(-1)
  probe.stdout.write('#tb 0: 1/1\n#tb 1: 1/1\n0,0,0,3\n1,0,0,3\n0,3,3,3\n1,3,3,3\n')
  probe.emit('close',0)
 }
 confirm()
 assert.equal(job.lastVerified,'true')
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
 assert.equal(job.lastVerified,undefined,'a prior confirmation must not suppress a fresh receiver event')
 confirm()
 assert.equal(job.lastVerified,'true')
 assert.equal(job.awaitingReceiver,false)
 assert.equal(job.delivery,'confirmed')
 assert.equal(job.history.filter(e=>e.message==='Receiver audio and video sampled').length,2)
 assert.doesNotMatch(JSON.stringify(job),/private-key|private-monitor|rtmp:/)
})
