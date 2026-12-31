import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import childProcess,{execFileSync} from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {conform,probeAny,needsConform} from './conform.mjs'
import {inspect} from './prepare.mjs'
import {detectDeadAir} from './analyze.mjs'
import {download} from './twitch.js'

function folder(t){
 const dir=mkdtempSync(join(tmpdir(),'247-media-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5}))
 return dir
}
function generate(file,audioDuration,format,offset=0){
 execFileSync('ffmpeg',['-nostdin','-v','error','-itsoffset',String(Math.max(0,-offset)),
  '-f','lavfi','-i','testsrc2=size=160x90:rate=24:duration=4',
  '-itsoffset',String(Math.max(0,offset)),'-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration='+audioDuration,
  '-fps_mode','passthrough','-c:v','libx264','-threads','1','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','-f',format,file])
}

test('the direct-copy decision checks the actual container, even when staged as .mp4',async t=>{
 const dir=folder(t),source=join(dir,'staged.mp4'),output=join(dir,'converted.mp4')
 generate(source,4,'matroska')
 const original=readFileSync(source)
 await assert.rejects(inspect(source))
 const info=await probeAny(source)
 assert.equal(needsConform(info,null),true)
 await conform(source,output,null,AbortSignal.timeout(30000))
 await inspect(output)
 assert.equal(needsConform(await probeAny(output),null),false)
 assert.deepEqual(readFileSync(source),original)
})

test('short embedded audio is padded to picture length and the silent tail can be reviewed',async t=>{
 const dir=folder(t),source=join(dir,'short.mp4'),output=join(dir,'aligned.mp4')
 generate(source,1,'mp4')
 const original=readFileSync(source)
 const info=await probeAny(source)
 await conform(source,output,info.profile,AbortSignal.timeout(30000))
 const result=await probeAny(output)
 assert.ok(Math.abs(result.a.duration-result.v.duration)<0.1)
 assert.equal(needsConform(info,info.profile),true)
 assert.equal(needsConform(result,info.profile),false)
 const scan=await detectDeadAir(output,{minDuration:1,totalDuration:result.duration})
 assert.ok(Math.abs(scan.totalSilenceSeconds-3)<0.1)
 assert.deepEqual(readFileSync(source),original)
})

for(const [offset,duration] of [[1,2],[1,4],[-1,4],[0,5]])test('align '+duration+'s audio offset '+offset+'s to the four-second picture',async t=>{
 const dir=folder(t),source=join(dir,'late.mp4'),output=join(dir,'aligned.mp4')
 generate(source,duration,'mp4',offset)
 assert.equal(needsConform(await probeAny(source),null),true)
 await conform(source,output,null,AbortSignal.timeout(30000))
 const result=await probeAny(output)
 assert.ok(Math.abs(result.duration-4)<0.1)
 for(const stream of [result.a,result.v]){
  assert.ok(Math.abs(stream.start_time)<0.1)
  assert.ok(Math.abs(stream.duration-4)<0.1)
 }
 assert.equal(needsConform(result,null),false)
 // Check the actual cue and tail on decoded samples, independent of FFmpeg's
 // concurrent video and audio diagnostic messages.
 const pcm=execFileSync('ffmpeg',['-v','error','-i',output,'-map','0:a:0','-ac','1','-ar','8000','-f','s16le','pipe:1'])
 let first,last
 for(let i=0;i<pcm.length;i+=2){
  if(Math.abs(pcm.readInt16LE(i))<500)continue
  first??=i/16000
  last=i/16000
 }
 const head=Math.max(0,offset),tail=Math.max(0,4-duration-offset)
 assert.ok(Math.abs(first-head)<0.1&&Math.abs(last-(4-tail))<0.1,JSON.stringify({head,tail,first,last}))
})

test('disjoint audio must be reviewed instead of producing an unrelated silent clip',async t=>{
 const dir=folder(t),source=join(dir,'disjoint.mp4')
 generate(source,1,'mp4',5)
 assert.equal(needsConform(await probeAny(source),null),true)
 await assert.rejects(conform(source,join(dir,'out.mp4'),null,AbortSignal.timeout(30000)),/do not overlap/)
})

test('missing audio receives bounded silent AAC matching the requested channel profile',async t=>{
 const dir=folder(t),source=join(dir,'silent.mp4'),output=join(dir,'aligned.mp4')
 execFileSync('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=size=160x90:rate=24:duration=2',
  '-c:v','libx264','-threads','1','-an',source])
 const target='160/90/24/1/1/12288/44100/1'
 await conform(source,output,target,AbortSignal.timeout(30000))
 const result=await probeAny(output)
 assert.equal(needsConform(result,target),false)
 assert.ok(Math.abs(result.a.duration-2)<0.1)
 const scan=await detectDeadAir(output,{minDuration:1,totalDuration:result.duration})
 assert.ok(Math.abs(scan.totalSilenceSeconds-2)<0.1)
})

test('a broken Twitch pipe cannot release the import slot until both children close',async t=>{
 const dir=folder(t),closed=[]
 const mock=t.mock.method(childProcess,'spawn',name=>{
  const child=Object.assign(new EventEmitter(),{exitCode:null,stdout:new PassThrough(),stdin:new PassThrough()})
  child.kill=()=>{
   if(child.killed)return
   child.killed=true
   setImmediate(()=>{closed.push(name);child.emit('close',null,'SIGKILL')})
  }
  if(name==='ffmpeg')queueMicrotask(()=>child.stdin.destroy(new Error('broken pipe')))
  return child
 })
 syncBuiltinESMExports()
 try{
  await assert.rejects(download('123',join(dir,'partial.mp4'),{bytes:0},new AbortController().signal),/Could not import/)
  assert.deepEqual(closed.sort(),['ffmpeg','yt-dlp'])
 }finally{
  mock.mock.restore()
  syncBuiltinESMExports()
 }
})
