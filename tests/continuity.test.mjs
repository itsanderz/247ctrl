import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {meter,observe,decodeArgs} from '../src/continuity.mjs'
import {createRelay} from '../src/relay.js'

test('Audio slip must persist, then clear after stable timestamps',()=>{
 const m=meter()
 m.frame('#tb 1: 1/48000')
 const feed=(i,ms)=>m.frame('1, 0, '+(4800*i+ms*48)+', 4800, 9600, 0')
 for(let i=0;i<50;i++)feed(i,i===10?300:0)
 assert.equal(m.seen.size,0)
 for(let i=50;i<65;i++)feed(i,-350)
 assert.ok(m.active.has('drift'))
 for(let i=65;i<90;i++)feed(i,0)
 assert.equal(m.active.size,0)
 assert.equal(m.peakMs,350)
})

for(const [faults,video,audio] of [
 [[], 'testsrc2','sine=frequency=440:sample_rate=48000'],
 [['freeze'],'color=white','sine=frequency=440:sample_rate=48000'],
 [['silence'],'testsrc2','anullsrc=r=48000'],
 [['drift'],'testsrc2','sine=frequency=440:sample_rate=48000,asetpts=PTS*1.12']
])test('Decoded signal • '+(faults[0]||'healthy'),async()=>{
 const src=video+(video.includes('=')?':':'=')+'s=320x180:r=30'
 const p=spawn('ffmpeg',['-nostats','-hide_banner','-f','lavfi','-i',src,'-f','lavfi','-i',audio,'-t','6',...decodeArgs(3).map(x=>x==='0:a:0'?'1:a:0':x)])
 const m=meter();observe(p,m)
 assert.equal((await once(p,'close'))[0],0)
 assert.ok(m.advanced(3))
 assert.deepEqual([...m.seen],faults)
})

test('Shield holds on a frozen live source, then safely returns without losing the publisher',{skip:!process.env.MEDIAMTX,timeout:55000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'signal-quality-'))
 const children=[]
 let relay
 t.after(async()=>{
  relay?.stop()
  await Promise.all(children.map(async p=>{
   if(p.exitCode===null&&p.signalCode===null){
    p.kill('SIGKILL')
    await once(p,'exit')
   }
  }))
  // The relay's own FFmpeg child may still be releasing its Windows handles.
  await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:5})
 })
 function child(bin,args){
  const p=spawn(bin,args,{stdio:['pipe','pipe','ignore']})
  children.push(p);return p
 }
 const url='rtmp://127.0.0.1:33385/live/quality'
 fs.writeFileSync(dir+'/mtx.yml','rtsp: false\nrtmpAddress: 127.0.0.1:33385\nhls: false\nwebrtc: false\nsrt: false\nmoq: false\npaths:\n  all_others:\n')
 child(process.env.MEDIAMTX,[dir+'/mtx.yml']).stdout.resume()
 for(const [name,src] of [['live','freeze'],['backup','color=black:s=320x180:r=30']]){
  const filter=src==='freeze'?'testsrc2=s=320x180:r=30,trim=duration=3,tpad=stop_mode=clone:stop_duration=13[a];testsrc2=s=320x180:r=30,trim=duration=20[b];[a][b]concat=n=2:v=1:a=0':src
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i',filter,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t',name==='live'?'35':'4','-r','30','-c:v','libx264','-preset','veryfast','-g','30','-pix_fmt','yuv420p','-c:a','aac',dir+'/'+name+'.mp4'])
 }
 fs.writeFileSync(dir+'/queue.txt','file backup.mp4\n')
 child('ffmpeg',['-v','error','-re','-i',dir+'/live.mp4','-c','copy','-f','flv',url])
 await wait(500)
 relay=createRelay(dir,url,()=>{},['freeze'])
 const sink=child('ffmpeg',['-v','error','-analyzeduration','300000','-f','flv','-i','pipe:0','-vf','scale=2:2,format=gray','-f','rawvideo','pipe:1'])
 let last,frames=0
 sink.stdout.on('data',chunk=>{last=chunk.at(-1);frames+=chunk.length/4})
 relay.subscribe(sink)
 const start=performance.now()
 async function until(fn,limit){
  while(performance.now()-start<limit){
   if(fn())return Math.round(performance.now()-start)
   await wait(100)
  }
  assert.fail(JSON.stringify({state:relay.state,last,frames}))
 }
 const live=await until(()=>relay.state.source==='live'&&last>25,10000)
 const backup=await until(()=>relay.state.source==='playlist'&&relay.state.quality.holding&&last<25,20000)
 assert.ok(relay.state.quality.issues.includes('freeze'))
 const resumed=await until(()=>relay.state.source==='live'&&!relay.state.quality.holding&&last>25,32500)
 assert.equal(sink.exitCode,null)
 assert.ok(frames>400)
 t.diagnostic(JSON.stringify({live,backup,resumed,frames}))
})

import {guard} from '../src/continuity.mjs'
for(const symptom of ['silence','drift'])test('Isolated Shield detector holds for '+symptom+' and clears on clean media',{timeout:30000},async t=>{
 const state={},events=[]
 const detector=guard([symptom],state,message=>events.push(message))
 const children=new Set()
 t.after(()=>{detector.stop();for(const p of children)p.kill('SIGKILL')})
 const start=performance.now()
 let audio=symptom==='silence'?'anullsrc=r=48000:cl=stereo':'sine=frequency=500:sample_rate=48000,asetpts=PTS*1.15'
 function send(){
  const p=spawn('ffmpeg',['-v','error','-re','-f','lavfi','-i','testsrc2=s=160x90:r=24','-f','lavfi','-i',audio,'-c:v','libx264','-g','24','-preset','ultrafast','-c:a','aac','-f','flv','pipe:1'])
  children.add(p)
  p.stdout.on('data',buf=>detector.write(buf,()=>[]))
  return p
 }
 async function until(fn,limit){
  while(performance.now()-start<limit){
   detector.tick()
   if(fn())return Math.round(performance.now()-start)
   await wait(100)
  }
  assert.fail(JSON.stringify({state,events}))
 }
 const bad=send()
 const held=await until(()=>state.quality.holding,14000)
 assert.ok(state.quality.issues.includes(symptom))
 bad.kill('SIGKILL');await once(bad,'close')
 detector.disconnect()
 audio='sine=frequency=500:sample_rate=48000'
 send()
 const cleared=await until(()=>!state.quality.holding,27000)
 t.diagnostic(JSON.stringify({symptom,held,cleared}))
})

test('A failed analyzer cannot force a switch and ignores writes after Stop',async t=>{
 const state={},events=[]
 const detector=guard(['freeze','silence','drift'],state,message=>events.push(message))
 t.after(()=>detector.stop())
 detector.write(Buffer.from('invalid'),()=>[])
 detector.tick(performance.now()+9000)
 assert.equal(state.quality.status,'unavailable')
 assert.equal(state.quality.holding,false)
 detector.write(Buffer.alloc(10),()=>assert.fail('retry cooldown ignored'))
 detector.stop()
 detector.write(Buffer.alloc(10),()=>assert.fail('stop ignored'))
 assert.equal(events.length,1)
})
