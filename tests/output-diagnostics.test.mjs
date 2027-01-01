import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {syncBuiltinESMExports} from 'node:module'
import childProcess from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRelay,parser,unwrap} from '../src/relay.js'
import {cadence,copy,quiet,supervise,verify} from '../src/supervisor.js'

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
 function subscribe(){
  const packets=[]
  const stdin=new PassThrough()
  stdin.on('data',b=>{if(b.length>13)packets.push(b)})
  relay.subscribe({stdin})
  return packets
 }
 return {vod:source(readers[0]),live:source(readers[1]),packets:subscribe(),subscribe,state:relay.state}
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

const ms=b=>b.readUIntBE(4,3)+b[7]*2**24

// Advance the same fake clock for packet deadlines and timer callbacks.
// Keep the real stream pause/resume behavior, including next-tick reads.
function pacedPlaylist(t,frames=50){
 t.mock.timers.enable({apis:['Date','setTimeout'],now:10000})
 t.mock.method(performance,'now',()=>Date.now())
 const readers=publishers(t)
 const dir=mkdtempSync(join(tmpdir(),'247-paced-')),path=join(dir,'queue.txt')
 writeFileSync(path,'')
 const relay=createRelay(dir,null,()=>{},[],25,[{id:'a',frames},{id:'b',frames}])
 t.after(()=>{relay.stop();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
 const stdin=new PassThrough(),video=[],audio=[]
 stdin.on('data',parser(b=>{
  if(b[12]===1){
   if(b[0]===9)video.push([ms(b),Date.now()-10000])
   else audio.push([ms(b),Date.now()-10000,b[13]])
  }
 }))
 relay.subscribe({stdin})
 function reader(){
  const child=readers.at(-1)
  child.exitCode=null
  return source(child)
 }
 function tick(n){
  for(let i=0;i<n;i++)t.mock.timers.tick(1)
 }
 return {relay,path,reader,stdout:readers[0].stdout,video,audio,tick}
}

test('playlist paces the first video prefix when AAC arrives after multiple frames',t=>{
 const {reader,video,audio,tick}=pacedPlaylist(t)
 const input=reader()
 input.video(0);input.video(40,false);input.video(80,false)
 assert.equal(video.length,0)
 input.audio(21,7)
 assert.deepEqual(video,[[0,0]])
 assert.equal(audio.length,0)
 tick(80)
 assert.deepEqual(video,[[0,0],[40,40],[80,80]])
 assert.deepEqual(audio,[[21,21,7]])
})

for(const repeat of [true,false])test('playlist clock ignores '+(repeat?'zero-stamped headers':'a future end marker'),t=>{
 const {reader,video,audio,tick}=pacedPlaylist(t)
 const input=reader()
 input.audio(0);input.video(0)
 for(const time of [40,80,120]){
  input.video(time,false);input.audio(time)
 }
 tick(120)
 if(repeat){
  input.send(0,...sequence)
  input.send(0,0xaf,0,0x11,0x90)
 }else input.send(3600000,0x17,2,0,0,0)
 input.video(160,false);input.audio(160)
 tick(40)
 assert.deepEqual(video.at(-1),[160,160])
 assert.deepEqual(audio.at(-1),[160,160,1])
})

test('an empty playlist buffer restarts on a fresh clock after prolonged starvation',t=>{
 const {reader,video,audio,tick,relay}=pacedPlaylist(t)
 const input=reader()
 input.audio(0);input.video(0)
 tick(240)
 for(const time of [40,80,120]){
  input.video(time,false);input.audio(time)
 }
 assert.deepEqual(video,[[0,0],[40,240]])
 assert.equal(audio.length,2)
 tick(80)
 assert.deepEqual(video,[[0,0],[40,240],[80,280],[120,320]])
 assert.deepEqual(audio,[[0,0,1],[40,240,1],[80,280,1],[120,320,1]])
 assert.equal(relay.state.buffer.underruns,1)
})

for(const bits of [31,32])test('playlist covers a 195 ms reader pause across '+bits+'-bit rollover',async t=>{
 const {reader,stdout,video,audio,tick}=pacedPlaylist(t)
 const input=reader(),period=2**bits,start=period-120
 input.audio(start,0);input.video(start)
 let count=1
 while(!stdout.isPaused()&&count<120){
  const time=(start+count*40)%period
  input.video(time,false);input.audio(time,count++)
 }
 assert.equal(stdout.isPaused(),true)
 assert.deepEqual(video,[[0,0]])
 assert.deepEqual(audio,[[0,0,0]])
 // Do not deliver another byte while both tracks cross the rollover.
 tick(40)
 assert.equal(stdout.isPaused(),true)
 tick(155)
 assert.equal(stdout.isPaused(),false)
 assert.ok(video.length>=5&&audio.length>=5)
 assert.ok(video.length<count)
 tick(5)
 for(let i=5;i<count;i++){
  await new Promise(done=>setImmediate(done))
  tick(40)
 }
 assert.equal(stdout.isPaused(),false)
 assert.deepEqual(video,Array.from({length:count},(_,i)=>[40*i,40*i]))
 assert.deepEqual(audio,Array.from({length:count},(_,i)=>[40*i,40*i,i]))
})

test('playlist survives a 3.5 second active read stall, expands and releases its reserve after recovery',t=>{
 const {reader,relay,stdout,tick,video,audio}=pacedPlaylist(t,5000)
 const input=reader()
 input.audio(0);input.video(0)
 for(let time=40;time<4200;time+=40){
  input.video(time,false);input.audio(time)
 }
 input.video(4200,false)
 assert.equal(stdout.isPaused(),true)
 assert.equal(relay.state.buffer.aheadMs,4200)
 assert.equal(relay.state.buffer.targetMs,4200)
 tick(120)
 assert.equal(stdout.isPaused(),false)
 tick(3500)
 input.audio(4200)
 assert.equal(relay.state.buffer.targetMs,6000)
 assert.equal(relay.state.buffer.slowReads,1)
 assert.equal(relay.state.buffer.underruns,0)
 for(const packets of [video,audio]){
  assert.equal(packets.length,91)
  for(const [i,[dts,at]] of packets.entries())assert.deepEqual([dts,at],[i*40,i*40])
 }
 // Feed enough immediately to bring both tracks up to the higher ceiling.
 for(let time=4240;time<=9600;time+=40){
  input.video(time,false);input.audio(time)
 }
 assert.equal(stdout.isPaused(),false)
 input.video(9640,false)
 assert.equal(stdout.isPaused(),true)
 tick(140)
 assert.equal(stdout.isPaused(),false)
 input.audio(9640)
 // Keep both tracks flowing at their normal rate.
 // Pausing the pipe to shrink the target must not manufacture a slow read.
 let next=9680
 for(let i=1;i<=2050;i++){
  tick(40)
  if(!stdout.isPaused()){
   input.video(next,false)
   input.audio(next)
   next+=40
  }
 }
 assert.deepEqual(video.at(-1),[85760,85760])
 assert.deepEqual(audio.at(-1),[85760,85760,1])
 assert.equal(relay.state.buffer.slowReads,1)
 assert.equal(relay.state.buffer.targetMs,4200)
 assert.equal(relay.state.buffer.underruns,0)
})

test('high-bitrate read-ahead refills before a quarter MiB of its reserve is lost to a slow pipe',t=>{
 const {reader,relay,stdout,tick}=pacedPlaylist(t)
 const input=reader()
 input.audio(0);input.video(0)
 const size=65536
 // Each synthetic AAC packet contains one large payload. Fill the byte
 // threshold well before either the time or packet count limit.
 for(let i=1;i<=64;i++){
  const tag=Buffer.alloc(size)
  tag[0]=8;tag.writeUIntBE(size-15,1,3);tag.writeUIntBE(i*40,4,3)
  tag.set([0xaf,1,2],11);tag.writeUInt32BE(size-4,size-4)
  stdout.write(tag)
 }
 assert.equal(relay.state.buffer.bytes,4*1024*1024)
 assert.equal(relay.state.buffer.aheadMs,2560)
 assert.equal(stdout.isPaused(),true)
 tick(120)
 assert.equal(stdout.isPaused(),true)
 tick(40)
 assert.equal(stdout.isPaused(),false)
 input.audio(2600)
 assert.equal(relay.state.buffer.slowReads,0)
 assert.equal(relay.state.buffer.targetMs,4200)
})

for(const size of [18,65536])test('playlist caps equal-DTS read-ahead by '+(size===18?'tag count':'bytes'),t=>{
 const {reader,stdout,audio,tick}=pacedPlaylist(t)
 const input=reader()
 input.audio(0);input.video(0)
 const tag=Buffer.alloc(size)
 tag[0]=8;tag.writeUIntBE(size-15,1,3);tag.writeUIntBE(40,4,3)
 tag.set([0xaf,1,2],11);tag.writeUInt32BE(size-4,size-4)
 const limit=Math.min(256,4*1024*1024/size)
 let sent=0
 while(!stdout.isPaused()&&sent<=limit){stdout.write(tag);sent++}
 assert.equal(stdout.isPaused(),true)
 assert.equal(audio.length,1)
 tick(40)
 assert.equal(stdout.isPaused(),false)
 assert.equal(audio.length,sent+1)
})

test('scheduled switch evaluates the clock when a prefetched frame airs',t=>{
 const {relay,path,reader,video,audio,tick}=pacedPlaylist(t)
 const old=reader()
 old.audio(0,1);old.video(0)
 for(const time of [40,80,120,160]){
  old.video(time,false);old.audio(time,1)
 }
 let committed
 relay.replace(path,()=>{committed=Date.now()},()=>{},
  {when:'time',at:Date.now()+110,clips:[{id:'next',frames:25}]})
 const next=reader()
 next.audio(0,2);next.video(0)
 tick(119)
 assert.equal(committed,undefined)
 tick(41)
 assert.equal(committed,10120)
 assert.deepEqual(video,[[0,0],[40,40],[80,80],[120,120]])
 assert.deepEqual(audio,[[0,0,1],[40,40,1],[80,80,1],[120,120,2]])
})

for(const adopt of [true,false])test('prefetched clip boundary preserves both tracks on '+(adopt?'adoption':'rollback'),async t=>{
 const {relay,path,reader,video,audio,tick}=pacedPlaylist(t,3)
 const old=reader()
 old.audio(0,1);old.video(0)
 let resolve,accepted
 const check=new Promise(done=>{resolve=done})
 relay.replace(path,finalize=>finalize(),ok=>{accepted=ok},
  {when:'end',clips:[{id:'next',frames:25}],validate:()=>check})
 const next=reader()
 next.audio(0,2);next.video(0)
 next.video(40,false);next.audio(40,2)
 for(const time of [40,80,120,160]){
  old.video(time,time===120);old.audio(time,1)
 }
 tick(119)
 assert.equal(video.length,3)
 assert.equal(relay.state.clip.position,1)
 tick(81)
 assert.equal(accepted,undefined)
 assert.equal(video.length,3)
 assert.equal(audio.length,3)
 resolve(adopt?()=>{}:null)
 await new Promise(done=>setImmediate(done))
 assert.equal(accepted,adopt)
 assert.equal(relay.state.clip.position,adopt?1:2)
 tick(40)
 assert.deepEqual(video,[[0,0],[40,40],[80,80],[120,200],[160,240]])
 assert.deepEqual(audio,[[0,0,1],[40,40,1],[80,80,1],[120,200,adopt?2:1],[160,240,adopt?2:1]])
})

for(const rollback of [false,true])test('slow clip-end '+(rollback?'rollback':'commit')+' keeps the approved feed and video grid',async t=>{
 const {relay,path,reader,video,audio,tick}=pacedPlaylist(t,3)
 const old=reader()
 old.audio(0);old.video(0)
 const scan=Promise.withResolvers(),commit=Promise.withResolvers()
 let result
 relay.replace(path,()=>commit.promise,ok=>{result=ok},
  {when:'end',continuous:true,clips:[{id:'next',frames:25}],validate:()=>scan.promise})
 const next=reader()
 next.audio(0,2);next.video(0);next.video(40,false);next.audio(40,2)
 for(const time of [40,80,120,160,200,240,280]){
  old.video(time,time===120);old.audio(time)
  if(time===200)old.audio(221)
 }
 tick(120)
 await new Promise(done=>setImmediate(done))
 tick(80)
 assert.equal(video.at(-1)[0],160)
 scan.resolve(()=>{})
 await new Promise(done=>setImmediate(done))
 tick(60)
 assert.equal(audio.at(-1)[0],221)
 assert.equal(result,undefined)
 if(rollback)commit.reject(Error('disk'))
 else commit.resolve()
 await new Promise(done=>setImmediate(done))
 tick(65)
 assert.equal(result,!rollback)
 assert.deepEqual(video.map(([dts])=>dts),[0,40,80,120,160,200,240,280])
 assert.ok(audio.every(([dts],i)=>i===0||dts>audio[i-1][0]))
 assert.equal(audio.at(-1)[2],rollback?1:2)
})

for(const bits of [31,32]){
 const wrap=2**bits
 test(bits+'-bit FLV rollover leaves both tracks in the same live session',t=>{
  const {live,packets,state}=feeds(t)
  live.audio(wrap-20);live.video(wrap-20)
  live.audio(1);live.video(20,false)
  assert.equal(state.live,'healthy')
  assert.deepEqual(packets.slice(2).map(ms),[0,0,21,40])
  assert.equal(state.switches,0)
  live.audio(65000)
  assert.equal(state.live,'checking')
 })
 for(const first of ['audio','video'])test(first+' first across a '+bits+'-bit live join preserves the keyframe',t=>{
  const {live,packets,state}=feeds(t)
  if(first==='audio')live.audio(1)
  live.video(wrap-20)
  if(first==='video')live.audio(1)
  live.video(20,false)
  assert.equal(state.live,'healthy')
  assert.deepEqual(packets.slice(2).map(b=>[b[0],ms(b)]),[[9,0],[8,21],[9,40]])
 })
 test('a '+bits+'-bit playlist rollover preserves the full publisher clock and a late join',t=>{
  const {vod,packets,subscribe}=feeds(t)
  vod.audio(0);vod.video(0)
  vod.audio(wrap-40)
  const late=subscribe()
  vod.video(wrap-40);vod.audio(wrap-19)
  vod.video(0,false);vod.audio(2);vod.video(40,false)
  assert.deepEqual(packets.slice(4).map(ms),[wrap-40,wrap-40,wrap-19,wrap,wrap+2,wrap+40].map(n=>n>>>0))
  assert.deepEqual(late.slice(2).map(ms),[0,21,40,42,80])
  // Advance in steps shorter than half a period through another full turn.
  for(let elapsed=wrap+wrap/4;elapsed<=2*wrap;elapsed+=wrap/4){
   vod.video(elapsed%wrap,false)
   assert.equal(ms(packets.at(-1)),elapsed>>>0)
   assert.equal(ms(late.at(-1)),(elapsed-wrap+40)>>>0)
  }
 })
}

function offsetClip(bits){
 return childProcess.execFileSync('ffmpeg',['-v','error',
  '-f','lavfi','-i','color=s=160x90:r=25','-f','lavfi','-i','anullsrc=r=48000:cl=stereo',
  '-t','0.4','-c:v','libx264','-threads','1','-preset','ultrafast','-bf','0','-g','5','-c:a','aac',
  '-output_ts_offset',String((2**bits-200)/1000),'-flvflags','no_duration_filesize','-f','flv','pipe:1'],{timeout:15000,windowsHide:true})
}

test('FFmpeg offset clips keep their 25 fps grid through both long-run boundaries',t=>{
 const clips=[31,32].map(offsetClip)
 const children=publishers(t)
 const dir=mkdtempSync(join(tmpdir(),'247-wrap-'))
 writeFileSync(join(dir,'queue.txt'),'')
 t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5}))
 for(const raw of clips){
  const relay=createRelay(dir,null,()=>{},[],25)
  const stdin=new PassThrough(),audio=[],video=[]
  stdin.on('data',parser(b=>{if(b[12]===1)(b[0]===8?audio:video).push(ms(b))}))
  relay.subscribe({stdin})
  try{children.at(-1).stdout.write(raw)}finally{relay.stop()}
  assert.deepEqual(video,Array.from({length:10},(_,i)=>i*40))
  assert.ok(audio.length>=18)
  for(let i=1;i<audio.length;i++)assert.ok([21,22].includes(audio[i]-audio[i-1]))
 }
})

test('a year of 60 fps cadence at ten-second intervals keeps the publisher clock',()=>{
 const check=cadence(60)
 let clock=0
 for(let second=0;second<=365*86400;second+=10){
  const ms=second*1000
  clock=unwrap(ms>>>0,clock)
  assert.equal(clock,ms)
  const window=check(ms,1+second*60)
  if(second&&window?.rate!==60)assert.fail('cadence changed at '+second)
 }
})

// Replay the same short encoded segment around each crossing. The input
// clock wraps independently of the 32-bit publisher and each late join.
test('400 years of reader rollovers preserve AVC and AAC at both publishers',t=>{
 const raw=offsetClip(31),tags=[]
 parser(b=>tags.push(b))(raw)
 const header=Buffer.concat([raw.subarray(0,13),...tags.filter(b=>b[12]===0)])
 const media=tags.filter(b=>b[12]===1)
 const first=media.findIndex(b=>b[0]===9)
 const input=media.slice(first)
 const times=input.map(b=>(ms(b)+200)%2**31)
 const video=times.filter((_,i)=>input[i][0]===9)
 const audio=times.filter((_,i)=>input[i][0]===8)
 assert.deepEqual(video,Array.from({length:10},(_,i)=>40*i))
 assert.ok(audio.length>=18)
 const children=publishers(t)
 const dir=mkdtempSync(join(tmpdir(),'247-years-'))
 writeFileSync(join(dir,'queue.txt'),'')
 t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5}))
 function check(chunks,start,demux){
  const packets=chunks.slice(3)
  assert.equal(packets.length,input.length)
  for(let i=0;i<packets.length;i++){
   assert.equal(ms(packets[i]),(times[i]+start)>>>0)
   assert.equal(packets[i][0],input[i][0])
   assert.ok(packets[i].subarray(11).equals(input[i].subarray(11)))
  }
  if(!demux)return
  const data=childProcess.execFileSync('ffmpeg',[...quiet,'-threads','1','-analyzeduration','500000',
   '-f','flv','-i','pipe:0',...copy,'-f','framecrc','pipe:1'],
   {input:Buffer.concat(chunks),encoding:'utf8',timeout:10000,windowsHide:true})
  const stream=id=>data.split(/\r?\n/).filter(l=>l.startsWith(id+',')).map(l=>Number(l.split(',')[1]))
  assert.deepEqual(stream(0),video)
  assert.deepEqual(stream(1),audio)
 }
 for(const bits of [31,32]){
  const period=2**bits
  const relay=createRelay(dir,null,()=>{},[],25)
  const reader=children.at(-1).stdout
  function receive(chunks){
   const stdin=new PassThrough()
   stdin.on('data',b=>chunks.push(b))
   return relay.subscribe({stdin})
  }
  function send(start){
   for(let i=0;i<input.length;i++){
    const b=Buffer.from(input[i]),time=(start+times[i])%period
    b.writeUIntBE(time&0xffffff,4,3)
    b[7]=time>>>24
    reader.write(b)
   }
  }
  try{
   const ongoing=[]
   receive(ongoing)
   reader.write(header)
   send(0)
   const crossings=Math.floor(146097*86400000/period)
   for(let i=1;i<=crossings;i++){
    // Disambiguate wrap direction without manufacturing days of packets.
    for(let j=1;j<=3;j++)send((i-1)*period+j*period/4)
    ongoing.length=3
    const late=[],leave=receive(late)
    const start=i*period-200
    send(start)
    leave()
    const demux=i<=Math.ceil(365*86400000/period)||i===crossings
    check(ongoing,start,demux)
    check(late,0,demux)
   }
  }finally{relay.stop()}
 }
})

test('AAC collisions at rollover keep every sample without moving the next video frame',t=>{
 const {vod,packets}=feeds(t)
 const end=2**32-1
 vod.audio(0);vod.video(0)
 vod.audio(end,2);vod.audio(end,3)
 vod.video(end,false)
 vod.audio(0,4);vod.audio(20,5)
 let previous=0
 const samples=packets.filter(b=>b[0]===8&&b[12]===1).map(b=>{
  previous=unwrap(b.readUIntBE(4,3)+b[7]*2**24,previous)
  return [b[13],previous]
 })
 assert.deepEqual(samples,[[1,0],[2,end],[3,end+1],[4,end+2],[5,end+21]])
 const frame=packets.filter(b=>b[0]===9).at(-1)
 assert.equal(frame.readUIntBE(4,3)+frame[7]*2**24,end)
})

test('FFmpeg clip joins preserve AAC payloads, video timing and both publisher clocks',t=>{
 const dir=mkdtempSync(join(tmpdir(),'247-audio-'))
 let relay
 t.after(()=>{relay?.stop();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
 childProcess.execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=s=160x90:r=30',
  '-f','lavfi','-i','sine=frequency=523:sample_rate=48000','-t','3','-c:v','libx264',
  '-threads','1','-preset','ultrafast','-bf','2','-g','30','-c:a','aac',join(dir,'a.mp4')])
 const queue=join(dir,'queue.txt')
 writeFileSync(queue,"file 'a.mp4'\n".repeat(8))
 const raw=childProcess.execFileSync('ffmpeg',['-v','fatal','-f','concat','-safe','1','-i','queue.txt',
  '-c','copy','-flvflags','no_duration_filesize','-f','flv','pipe:1'],{cwd:dir,maxBuffer:4*1024*1024})
 // Replay the actual muxed packets through a controlled reader without
 // spending 24 seconds waiting for the realtime throttle.
 const children=publishers(t)
 relay=createRelay(dir,null,()=>{},[],30)
 function tracks(){
  const audio=[],video=[]
  const read=parser(b=>{if(b[12]===1)(b[0]===8?audio:video).push(b)})
  return {audio,video,read}
 }
 const original=tracks()
 original.read(raw)
 const receivers=[tracks(),tracks()]
 for(const receiver of receivers){
  const stdin=new PassThrough()
  stdin.on('data',receiver.read)
  relay.subscribe({stdin})
 }
 children[0].stdout.write(raw)
 const start=ms(original.video[0])
 const samples=original.audio.filter(b=>ms(b)>=start)
 assert.ok(samples.length>1000)
 for(const {audio,video} of receivers){
  assert.equal(audio.length,samples.length)
  assert.equal(video.length,original.video.length)
  for(const [i,packet] of audio.entries()){
   assert.ok(packet.subarray(11).equals(samples[i].subarray(11)))
   if(i)assert.ok(ms(packet)>ms(audio[i-1]))
   const correction=ms(packet)+start-ms(samples[i])
   assert.ok(correction===0||correction===1)
  }
  assert.equal(ms(audio.at(-1)),ms(samples.at(-1))-start)
  for(const [i,packet] of video.entries())assert.equal(ms(packet),ms(original.video[i])-start)
 }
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

test('a month of automatic publisher retries backs off, recovers and cancels cleanly',t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.UTC(2038,0,18)})
 const children=publishers(t)
 let members=0,removed=0
 const relay={subscribe(){members++;return ()=>members--}}
 const job=supervise({name:'outage'},'',relay,()=>{},()=>removed++)
 t.after(()=>job.stop())
 children[0].stdout.write('frame=1\n')
 const start=Date.now()
 for(let n=1;n<=9000;n++){
  children.at(-1).emit('close',1)
  assert.equal(members,0)
  assert.equal(job.status,'retrying')
  assert.equal(job.retries,n)
  assert.equal(job.outageAt,start)
  assert.ok(job.history.length<=12)
  const delay=job.nextRetry-Date.now()
  if(n===1)assert.equal(delay,500)
  if(n>15)assert.equal(delay,300000)
  t.mock.timers.tick(delay-1)
  assert.equal(children.length,n)
  t.mock.timers.tick(1)
  assert.equal(children.length,n+1)
  assert.equal(members,1)
 }
 assert.ok(Date.now()-start>30*86400000)
 children.at(-1).stdout.write('frame=1\n')
 assert.equal(job.status,'running')
 assert.equal(job.outageAt,null)
 assert.equal(job.lastError,'')
 children.at(-1).emit('close',1)
 job.stop()
 t.mock.timers.tick(3600000)
 assert.equal(children.length,9001)
 assert.equal(members,0)
 assert.equal(removed,1)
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
