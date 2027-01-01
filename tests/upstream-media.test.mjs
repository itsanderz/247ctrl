import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import childProcess,{execFileSync} from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {conform,probeAny,needsConform} from '../src/conform.mjs'
import {inspect} from '../prepare.mjs'
import {detectDeadAir} from '../src/analyze.mjs'
import {download} from '../src/twitch.js'
import {fetchTwitchVods} from '../src/platforms.mjs'
import {discoverer} from '../src/workflow.mjs'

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

function audioFirst(dir,gop=25,container='mov'){
 const file=join(dir,'staged-'+gop+'-'+container+'.mp4')
 execFileSync('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=size=160x90:rate=25',
  '-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','2.56','-map','1:a','-map','0:v',
  '-c:v','libx264','-threads','1','-g',String(gop),'-keyint_min',String(gop),'-sc_threshold','0',
  '-pix_fmt','yuv420p','-c:a','aac','-ac','2','-video_track_timescale','12800','-f',container,file])
 return file
}

test('A plain audio-first MOV import reorders verified tracks without changing decoded samples',async t=>{
 const dir=folder(t),source=audioFirst(dir),out=join(dir,'ready.mp4')
 const original=readFileSync(source),info=await probeAny(source)
 assert.equal(info.compatible,false)
 const result=await conform(source,out,info.profile,AbortSignal.timeout(30000))
 assert.equal(result.reordered,true)
 const check=await probeAny(out)
 assert.equal(needsConform(check,info.profile),false)
 const decoded=file=>execFileSync('ffmpeg',['-nostdin','-v','error','-xerror','-i',file,
  '-map','0:v:0','-map','0:a:0','-f','streamhash','-hash','sha256','-'],{encoding:'utf8'})
 assert.equal(decoded(out),decoded(source))
 for(const key of ['v','a'])assert.equal(info[key].extradata_hash,check[key].extradata_hash)
 assert.deepEqual(readFileSync(source),original)
 await assert.rejects(conform(source,source),{code:'EEXIST'})
 assert.deepEqual(readFileSync(source),original)
 await assert.rejects(conform(source,join(dir,'cancel.mp4'),null,AbortSignal.abort()),{name:'AbortError'})
 assert.equal(readdirSync(dir).length,2)
})

test('Incomplete post-copy verification falls back to encoding, cancellation discards the staging file',async t=>{
 const dir=folder(t),source=audioFirst(dir),ready=join(dir,'ready.mp4')
 const spawn=childProcess.spawn,controller=new AbortController()
 let cancel=false,closed=0
 const mock=t.mock.method(childProcess,'spawn',(name,args,options)=>{
  if(name!=='ffprobe'||!args.includes('-show_packets')||args.at(-1)===source)return spawn(name,args,options)
  // Force the second probe to return successfully with a truncated ledger.
  const child=spawn(name,['-read_intervals','%+#1',...args],options)
  if(cancel)child.once('spawn',()=>controller.abort())
  child.once('close',()=>closed++)
  return child
 })
 syncBuiltinESMExports()
 try{
  const result=await conform(source,ready,null,controller.signal)
  assert.equal(result.reordered,false)
  assert.equal((await probeAny(ready)).compatible,true)
  assert.equal(closed,1)
  cancel=true
  await assert.rejects(conform(source,join(dir,'cancel.mp4'),null,controller.signal),{name:'AbortError'})
  assert.equal(closed,2)
  assert.equal(readdirSync(dir).length,2)
 }finally{
  mock.mock.restore()
  syncBuiltinESMExports()
 }
})

test('Track reorder never bypasses timing checks, edits, renditions or a different target',async t=>{
 const dir=folder(t),file=audioFirst(dir)
 const profile=(await probeAny(file)).profile
 for(const [name,input,target,keeps,kbps,frames] of [
  ['gop',audioFirst(dir,100),profile],
  ['mkv',audioFirst(dir,25,'matroska'),null],
  ['edited',file,profile,[{start:0,end:1.28}]],
  ['rendition',file,profile,null,500],
  ['limited',file,profile,null,0,64],
  ['size',file,'128/72/25/1/1/12800/48000/2']
 ]){
  const out=join(dir,name+'.mp4')
  const result=await conform(input,out,target,AbortSignal.timeout(30000),keeps,kbps,frames)
  assert.equal(result.reordered,false,name)
  const info=await probeAny(out)
  if(target)assert.equal(info.profile,target)
  if(keeps||frames)assert.equal(+info.v.nb_frames,frames||32)
 }
})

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

test('Twitch imports request a completed recording and avoid known incompatible renditions',async t=>{
 const dir=folder(t)
 let args
 const mock=t.mock.method(childProcess,'spawn',(name,argv)=>{
  const p=Object.assign(new EventEmitter(),{exitCode:null,stdout:new PassThrough(),stdin:new PassThrough()})
  const close=code=>{p.exitCode=code;p.emit('close',code)}
  p.kill=()=>close(1)
  if(name==='yt-dlp'){
   args=argv
   // An item skipped by --match-filters exits successfully with no bytes.
   queueMicrotask(()=>{p.stdout.end();close(0)})
  }else p.stdin.once('finish',()=>close(1))
  return p
 })
 syncBuiltinESMExports()
 try{
  await assert.rejects(download('123',join(dir,'empty.mp4'),{bytes:0},new AbortController().signal),/completed.*recording/i)
  const filters=args[args.indexOf('--match-filters')+1]
  for(const status of ['is_live','is_upcoming','post_live'])assert.ok(filters.includes(status))
  const format=args[args.indexOf('-f')+1]
  assert.ok(format.includes('[height<=1080]'))
  // yt-dlp uses Python's inline case flag. Translate it when exercising
  // the actual command's regular expressions in JavaScript.
  function accepts(codec,value){
   const pattern=format.match(new RegExp(codec+"~=[?]'([^']+)'"))[1]
   return (pattern.startsWith('(?i)')?new RegExp(pattern.slice(4),'i'):new RegExp(pattern)).test(value)
  }
  for(const a of ['mp4a.40.5','mp4a.40.29','mp4a.40.34','aac_he','opus'])assert.equal(accepts('acodec',a),false,a)
  for(const a of ['mp4a.40.2','mp4a.40.02','mp4a','aac','AAC_LC'])assert.equal(accepts('acodec',a),true,a)
  for(const v of ['h264','H264','avc1.64001f'])assert.equal(accepts('vcodec',v),true)
  for(const v of ['hvc1.1.6','av01.0.08M.08','vp9'])assert.equal(accepts('vcodec',v),false)
 }finally{
  mock.mock.restore()
  syncBuiltinESMExports()
 }
})

test('Twitch discovery and the archive picker ignore explicit non-archive responses',async()=>{
 const user={id:'10',login:'fixture'}
 const video={id:'123',user_id:user.id,viewable:'public',type:'highlight',created_at:'2020-07-01T00:00:00Z'}
 const request=async url=>({ok:true,json:async()=>{
  if(url.includes('/token'))return {access_token:'test',expires_in:3600}
  if(url.includes('/users?'))return {data:[user]}
  if(url.includes('/streams?'))return {data:[]}
  return {data:[video]}
 }})
 const discover=discoverer('local','mock',request)
 assert.equal(await discover(user.login,false,true),null)
 assert.deepEqual((await fetchTwitchVods(user.login,'local','mock',request)).videos,[])
 video.type='archive'
 assert.deepEqual(await discover(user.login,false,true),{id:'123',airDate:'2020-07-01'})
 assert.equal((await fetchTwitchVods(user.login,'local','mock',request)).videos[0].id,'123')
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
