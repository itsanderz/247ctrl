import test from 'node:test'
import {existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import childProcess,{execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setImmediate as flush} from 'node:timers/promises'
import {mediaCapabilities,matchExcerpt,transcribe} from '../src/archive-media.mjs'
import {createEvents} from '../src/youtube-events.mjs'
import {createDesk} from '../src/operations.mjs'
import {observer} from '../watch-channel.mjs'

function scratch(t){
 const dir=mkdtempSync(join(tmpdir(),'247-media-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:4}))
 return dir
}

test('early YouTube completion keeps sender progress separate and repeats wait for idle',async()=>{
 let now=100000,active=true
 const notices=[],requests=[],jobs=[{outputId:'id',updated:now,status:'running'}]
 const state={outputs:[{id:'id',url:'rtmps://a.rtmp.youtube.com/live2/example'}],
  youtubeEvents:{id:{video:'video',stream:'stream',bound:true,start:80000,end:200000,status:'live',repeat:1,title:'Episode',privacy:'private'}}}
 const google=async(path,query,method,body)=>{
  requests.push([path,method])
  if(path==='liveStreams')return {items:[{id:'stream',cdn:{ingestionInfo:{streamName:'example'}},status:{streamStatus:active?'active':'inactive'}}]}
  if(path==='liveBroadcasts/bind')return {id:'next',contentDetails:{boundStreamId:'stream'}}
  if(method==='POST')return {...body,id:'next'}
  return {items:[{id:'video',status:{lifeCycleStatus:'complete'},contentDetails:{boundStreamId:'stream'},snippet:{actualEndTime:new Date(95000).toISOString()}}]}
 }
 const manager=createEvents({state,save(){},services:{youtube:true,google},note:s=>notices.push(s),clock:()=>now,runtime:()=>({jobs})})
 const tick=async()=>{manager.tick();await flush()}
 const view=()=>manager.view('id')
 await tick()
 assert.equal(view().endedEarly,true)
 assert.equal(view().sending,true)
 assert.equal(view().repeatBlocked,true)
 assert.match(view().problem,/still sending/)
 assert.equal(view().event.stream,undefined)
 now=210000;await tick()
 assert.equal(view().endedEarly,true)
 assert.equal(view().sending,false)
 assert.equal(notices.length,1)
 assert.equal(requests.some(([,method])=>method==='POST'),false)
 jobs.length=0
 now+=60000;await tick()
 assert.equal(view().repeatBlocked,true)
 assert.match(view().problem,/idle stream/)
 assert.equal(requests.some(([,method])=>method==='POST'),false)
 active=false;now+=60000;await tick()
 assert.equal(view().repeatBlocked,false)
 assert.equal(view().endedEarly,false)
 assert.equal(view().event.video,'next')
 assert.equal(requests.filter(([p,m])=>p==='liveBroadcasts'&&m==='POST').length,1)
})

test('a late YouTube check preserves actual end time and distinguishes an operator stop',async()=>{
 const start=100000,end=200000,now=210000
 for(const manual of [false,true]){
  const state={outputs:[{id:'id',url:'rtmps://a.rtmp.youtube.com/live2/example'}],
   youtubeEvents:{id:{video:'video',stream:'stream',bound:true,status:'live',start,end,privacy:'private',title:'Episode'}}}
  let status=manual?'live':'complete'
  const google=async path=>{
   if(path==='liveBroadcasts/transition'){status='complete';return}
   return {items:[{id:'video',status:{lifeCycleStatus:status,privacyStatus:'private'},contentDetails:{boundStreamId:'stream'},
    snippet:{actualEndTime:new Date(end-30000).toISOString(),title:'Episode',scheduledStartTime:new Date(start).toISOString(),scheduledEndTime:new Date(end).toISOString()}}]}
  }
  const manager=createEvents({state,save(){},note(){},services:{youtube:true,google},clock:()=>now,runtime:()=>({jobs:[]})})
  if(manual)await manager.command({action:'end',id:'id',confirm:true})
  await manager.command({action:'refresh',id:'id',revision:manager.view('id').event.revision})
  const {endedEarly,sending,problem}=manager.view('id')
  assert.equal(endedEarly,!manual)
  assert.equal(sending,false)
  assert.equal(!!problem,!manual)
 }
})

test('heartbeat reveals prolonged backup only on opt-in, prioritizes a lost output and clears on Stop',async t=>{
 const dir=scratch(t),token='x'.repeat(32),alerts=[],sent=[]
 let now=10000
 const {server,check}=observer(token,async e=>alerts.push(e.status),()=>now)
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 t.after(()=>server.close())
 const url='http://127.0.0.1:'+server.address().port+'/heartbeat'
 const headers={Authorization:'Bearer '+token}
 let delivery
 const request=(_,options)=>{
  sent.push(JSON.parse(options.body))
  return delivery=fetch(url,options)
 }
 const state={outputs:[{id:'id',url:'rtmp://example.invalid/app/redacted'}]}
 const make=fallbackSeconds=>createDesk({dir,state,save(){},request,heartbeat:{token,url:'https://example.invalid',fallbackSeconds}})
 const job={outputId:'id',status:'running'},args={jobs:[job],fallback:true,clip:{name:'private'}}
 const tick=async(desk,ms,opts=args)=>{
  now+=ms;job.updated=now;desk.tick(opts,now)
  await delivery;await flush()
 }
 const plain=make()
 await tick(plain,0);await tick(plain,60000)
 assert.deepEqual(sent.pop(),{outputs:1,sending:1})
 const desk=make(10)
 await tick(desk,0);await tick(desk,9999)
 assert.deepEqual(alerts,['sending'])
 await tick(desk,1)
 assert.deepEqual(sent.at(-1),{outputs:1,sending:1,fallback:true})
 assert.equal((await fetch(url,{headers})).status,503)
 job.status='retrying';await tick(desk,60000)
 job.status='running';await tick(desk,60000)
 await tick(desk,1,{jobs:[],fallback:true})
 await tick(desk,60000,{...args,testing:true})
 assert.deepEqual(sent.at(-1),{outputs:0,sending:0})
 assert.deepEqual(alerts,['sending','fallback','interrupted','fallback','idle'])
 assert.equal((await fetch(url,{headers})).status,200)
 assert.equal((await fetch(url,{method:'POST',headers,body:JSON.stringify({outputs:0,sending:0,fallback:true})})).status,400)
 now+=151000;await check()
 assert.equal(alerts.at(-1),'missing')
})

test('native matching uses the actual excerpt offset after normalization',{timeout:60000},async t=>{
 if(!(await mediaCapabilities()).signature)return t.skip('FFmpeg has no signature filter')
 const dir=scratch(t),long=join(dir,'long.mp4'),short=join(dir,'short.mp4')
 const ff=(...args)=>execFileSync('ffmpeg',['-nostdin','-v','error',...args],{timeout:30000,windowsHide:true})
 ff('-f','lavfi','-i','testsrc2=s=320x180:r=25:d=11','-c:v','libx264','-threads','1','-preset','ultrafast','-crf','0','-g','25',long)
 ff('-ss','2','-i',long,'-t','8','-c','copy',short)
 const found=await matchExcerpt(short,long)
 assert.equal(found.status,'match',JSON.stringify(found))
 assert.ok(Math.abs(found.offsetSec-2)<.1)
 assert.ok(found.frames>=76)
 assert.equal((await matchExcerpt(long,short)).status,'unknown')
})

test('local speech model transcribes a generated voice without downloading media',{
 skip:!process.env.TEST_WHISPER_MODEL,timeout:90000
},async t=>{
 const path=join(scratch(t),'voice.mp4')
 const old=process.env.WHISPER_MODEL
 process.env.WHISPER_MODEL=process.env.TEST_WHISPER_MODEL
 t.after(()=>{if(old===undefined)delete process.env.WHISPER_MODEL;else process.env.WHISPER_MODEL=old})
 assert.equal((await mediaCapabilities()).whisper,true)
 execFileSync('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i',
  'flite=voice=slt:text=The quick brown fox jumps over the lazy dog. Welcome to the radio news.',
  '-ar','16000','-c:a','aac',path],{timeout:20000,windowsHide:true})
 const result=await transcribe(path,{signal:AbortSignal.timeout(60000)})
 assert.match(result,/^WEBVTT\n\n\d\d:\d\d:\d\d\.\d{3} --> /)
 assert.match(result,/\b(fox|dog|radio|news)\b/i)
})

async function mockTools(t,ffWhisper=true){
 const dir=scratch(t),model=join(dir,'speech model.bin'),path=join(dir,'private.mp4')
 writeFileSync(path,'clip')
 writeFileSync(model,'model')
 const old=process.env.WHISPER_MODEL
 process.env.WHISPER_MODEL=model
 t.after(()=>{if(old===undefined)delete process.env.WHISPER_MODEL;else process.env.WHISPER_MODEL=old})
 const calls=[],control={seconds:10},api=await import('../src/archive-media.mjs?mock='+Number(ffWhisper))
 t.mock.method(childProcess,'execFile',(binary,args,opts,done)=>{
  calls.push({binary,args,opts})
  const child={kill(){control.killed=true;setImmediate(()=>done(new Error(path)))}}
  if(args.includes('-filters'))setImmediate(()=>done(null,Buffer.from(' .. signature N->V\n'+(ffWhisper?' .. whisper A->A':'')),Buffer.alloc(0)))
  else if(binary==='ffprobe')setImmediate(()=>done(null,Buffer.from(String(control.seconds)),Buffer.alloc(0)))
  else if(control.onJob)control.onJob(child,done)
  else{
   const output=binary==='whisper-cli'&&!args.includes('-osrt')?'':'1\n00:00:00,000 --> 00:00:02,000\nHello\n\n'
   setImmediate(()=>done(null,Buffer.from(output),Buffer.alloc(0)))
  }
  return child
 })
 return {calls,control,api,path,model}
}

for(const native of [true,false])test('local Whisper '+(native?'filter':'CLI')+' returns WebVTT without exposing model paths',async t=>{
 const {calls,api,path,model}=await mockTools(t,native)
 assert.deepEqual(await api.mediaCapabilities(),{whisper:true,signature:true})
 assert.match(await api.transcribe(path),/^WEBVTT\n\n00:00:00\.000 --> 00:00:02\.000\nHello/)
 const last=calls.at(-1)
 assert.equal(last.binary,native?'ffmpeg':'whisper-cli')
 if(native)assert.ok(last.args.some(x=>x.includes('whisper=model=')&&x.includes('format=srt')))
 else{
  assert.ok(last.args.includes(model))
  assert.deepEqual(last.args.slice(-5),['-f','-','-osrt','-of','-'])
  assert.equal(existsSync(last.opts.cwd),false)
 }
 assert.ok(last.opts.timeout>0&&last.opts.maxBuffer<=2*1024*1024)
 assert.ok(calls.filter(c=>c.args.includes('-i')).every(c=>c.args[c.args.indexOf('-protocol_whitelist')+1]==='file'))
})

test('rejects remote paths, oversized media, unknown verdicts, stale cancellation and private errors',async t=>{
 const {calls,control,api,path}=await mockTools(t)
 await assert.rejects(api.transcribe('https://example.invalid/clip.mp4'),/local archive/)
 await assert.rejects(api.matchExcerpt(path,'\\\\example.invalid\\clip.mp4'),/local archive/)
 await assert.rejects(transcribe(path,{signal:AbortSignal.abort()}),{name:'AbortError'})
 assert.equal(calls.length,0)
 control.seconds=14401
 await assert.rejects(api.transcribe(path),/four hours/)
 control.seconds=10
 control.onJob=(_,done)=>setImmediate(()=>done(null,Buffer.alloc(0),Buffer.from('no verdict')))
 assert.deepEqual(await api.matchExcerpt(path,path),{status:'unknown',offsetSec:null,frames:0})
 control.onJob=(_,done)=>setImmediate(()=>done(null,Buffer.alloc(0),Buffer.from('[Parsed_signature_1 @ 0xabc] matching of video 0 at 1.0 and 1 at 1.0, 4 frames matching')))
 assert.equal((await api.matchExcerpt(path,path)).status,'unknown')
 control.onJob=(_,done)=>setImmediate(()=>done(Object.assign(Error(path),{killed:true})))
 await assert.rejects(api.transcribe(path),/timed out/)
 control.onJob=(_,done)=>setImmediate(()=>done(Error(path)))
 await assert.rejects(api.transcribe(path),e=>!e.message.includes('private')&&e.message.includes('processing failed'))
 const controller=new AbortController()
 control.onJob=()=>setImmediate(()=>controller.abort())
 await assert.rejects(api.transcribe(path,{signal:controller.signal}),{name:'AbortError'})
 assert.equal(control.killed,true)
})
