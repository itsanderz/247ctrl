import {test} from 'node:test'
import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {parseCaptions,parseCaptionReport,toWebVtt,MAX_VTT_BYTES} from '../src/captions.mjs'
import {searchArchive} from '../src/archive-search.mjs'
import {renditions} from '../src/renditions.mjs'

function library(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'archive-search-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const write=(id,body)=>fs.writeFileSync(path.join(dir,id+'.vtt'),body)
 return {dir,write}
}
const cue=(start,text)=>({startSec:start,endSec:start+1,text})
const entry={id:'episode',name:'Winter final',game:'Ice',airDate:'2026-03-13',captionVersion:2}

test('caption ingestion preserves cues beyond 5,000 and text after character 260',async t=>{
 const {dir,write}=library(t)
 const cues=Array.from({length:5012},(_,i)=>cue(i,'Spoken words'))
 cues[5011].text='x'.repeat(480)+' now for the answer'
 const raw=toWebVtt(cues)
 const report=parseCaptionReport(raw)
 assert.deepEqual(report,{cues,skipped:0,warnings:[]})
 assert.deepEqual(parseCaptions(toWebVtt(report.cues)),cues)
 write(entry.id,raw)
 const result=await searchArchive({dir,videos:[entry],query:'the answer'})
 assert.equal(result.coverage.cues,cues.length)
 assert.equal(result.partial,false)
 assert.equal(result.results[0].startSec,5011)
 assert.match(result.results[0].text,/the answer/)
 assert.ok(result.results[0].text.length<400)
})

test('the stored format can expand beyond the upload limit without dropping data',()=>{
 const raw='00:00.000-->00:01.000\nx\n\n'.repeat(68000)
 assert.ok(Buffer.byteLength(raw)<2*1024*1024)
 const stored=toWebVtt(parseCaptionReport(raw).cues)
 assert.ok(Buffer.byteLength(stored)>2*1024*1024&&Buffer.byteLength(stored)<=MAX_VTT_BYTES)
 assert.equal(parseCaptions(stored).length,68000)
 assert.throws(()=>parseCaptionReport(stored),/2 MB/)
 assert.throws(()=>parseCaptions('x'.repeat(MAX_VTT_BYTES+1)),/3 MB/)
})

test('report malformed and empty blocks, ignore WebVTT notes and styles, sanitize SRT',()=>{
 const raw='\uFEFFWEBVTT\r\n\r\nNOTE comment\r\n\r\nSTYLE\r\n::cue {color:blue}\r\n\r\n1\r\n00:00:02,000 --> 00:00:03,000\r\n<i>A</i>\r\nB\r\n \r\n'+
  'bad time --> 00:00:05,000\nBad\n\nmalformed\n\n00:00:06.000 --> 00:00:07.000\n<b></b>\n\n00:00:10.500 --> 00:00:09.000\nNo\n'
 const report=parseCaptionReport(raw)
 assert.deepEqual(report.cues,[cue(2,'A B')])
 assert.equal(report.skipped,4)
 assert.match(report.warnings[0],/4/)
 assert.throws(()=>parseCaptionReport('invalid'),/No valid/)
 assert.deepEqual(parseCaptions('00:00.000 --> 00:01.000\nBefore --> after\n00:01.000 --> 00:02.000\nEnd'),
  [cue(0,'Before → after'),cue(1,'End')])
})

test('literal, accent-insensitive phrase spans adjacent cues with accurate context and no silence bridge',async t=>{
 const {dir,write}=library(t)
 const cues=[cue(0,'Opening.'),cue(1,'Un café'),cue(2,'au'),cue(3,'lait!'),cue(4,'Next topic.'),cue(20,'Far away.')]
 write(entry.id,toWebVtt(cues))
 const search=(query,plain=false)=>searchArchive({dir,videos:[entry],query,plain})
 const found=await search('"CAFE au lait"')
 assert.ok(['fts5','plain'].includes(found.engine))
 assert.deepEqual(found.results,[{id:entry.id,name:entry.name,startSec:1,endSec:4,kind:'caption',text:'Opening. Un café au lait! Next topic.'}])
 const fallback=await search('cafe au lait',true)
 assert.equal(fallback.engine,'plain')
 assert.deepEqual(fallback.results,found.results)
 assert.equal((await search('topic far')).results.length,0)
 assert.equal((await search('opening OR away')).results.length,0)
 assert.equal((await search('fé')).results[0].startSec,1)
 assert.equal((await search('Ice')).results[0].kind,'metadata')
 assert.equal((await search('2026-03')).results[0].id,entry.id)
 if(process.execArgv.includes('--no-experimental-sqlite'))assert.equal(found.engine,'plain')
 await assert.rejects(search('***'),/word or phrase/)
 await assert.rejects(search('a'.repeat(161)),/160/)
})

test('edited metadata, replaced sidecars, removed catalog entries, deleted files and undo stay fresh',async t=>{
 const {dir,write}=library(t)
 const other={id:'other',name:'Second match'}
 const search=(query,videos=[entry])=>searchArchive({dir,videos,query})
 write(entry.id,toWebVtt([cue(0,'first')]))
 write(other.id,toWebVtt([cue(0,'second')]))
 assert.equal((await search('first')).results.length,1)
 assert.equal((await search('second')).results.length,0)
 write('replacement',toWebVtt([cue(0,'third')]))
 fs.renameSync(path.join(dir,'replacement.vtt'),path.join(dir,'episode.vtt'))
 assert.equal((await search('first')).results.length,0)
 assert.equal((await search('third')).results.length,1)
 assert.equal((await search('winter',[{...entry,name:'Summer'}])).results.length,0)
 assert.equal((await search('third',[other])).results.length,0)
 assert.equal((await search('third')).results.length,1)
 fs.unlinkSync(path.join(dir,'episode.vtt'))
 const deleted=await search('third')
 assert.equal(deleted.results.length,0)
 assert.equal(deleted.coverage.missing,1)
 assert.equal(deleted.partial,true)
})

test('coverage flags old clipping risks and distinguishes skipped blocks from missing videos',async t=>{
 const {dir,write}=library(t)
 write('old',toWebVtt([cue(0,'z'.repeat(260))]))
 write('many',toWebVtt(Array.from({length:5000},(_,i)=>cue(i,'One word'))))
 write('new',toWebVtt([cue(0,'z'.repeat(260))]))
 write('bad','not a WEBVTT file')
 const videos=[{id:'old'},{id:'many'},{id:'new',captionVersion:2,captionSkipped:3},{id:'bad'},{id:'missing'}]
 const result=await searchArchive({dir,videos,query:'one',limit:3})
 assert.equal(result.results.length,3)
 assert.equal(result.more,true)
 assert.equal(result.partial,true)
 assert.deepEqual(result.coverage,{videos:5,captioned:3,cues:5002,missing:2,uncertain:2,skipped:3,limited:0})
 assert.equal((await searchArchive({dir,videos,query:'one',limit:1000})).results.length,50)
})

test('only authorized regular files are read and raw paths cannot enter metadata results',async t=>{
 const {dir,write}=library(t)
 write('unrelated',toWebVtt([cue(0,'private')]))
 try{fs.linkSync(path.join(dir,'unrelated.vtt'),path.join(dir,'linked.vtt'))}
 catch(error){
  if(error.code!=='EPERM')throw error
  fs.mkdirSync(path.join(dir,'linked.vtt'))
 }
 const videos=[{id:'../unrelated',name:'private'},{id:'linked',name:'C:\\private\\public title.mp4'},
  {id:'other',name:'public clip',url:'rtmp://private',path:'/private/capture.mp4'}]
 const result=await searchArchive({dir,videos,query:'private'})
 assert.deepEqual(result.results,[])
 const visible=await searchArchive({dir,videos,query:'public'})
 assert.equal(visible.results.length,2)
 assert.doesNotMatch(JSON.stringify(visible),/private|rtmp|capture\.mp4/)
})

test('search refreshes same-length in-place edits and isolates different libraries with the same ID',async t=>{
 const a=library(t),b=library(t)
 const search=(source,query)=>searchArchive({dir:source.dir,videos:[entry],query})
 a.write(entry.id,toWebVtt([cue(0,'First')]))
 b.write(entry.id,toWebVtt([cue(0,'Other')]))
 assert.equal((await search(a,'first')).results.length,1)
 a.write(entry.id,toWebVtt([cue(0,'Third')]))
 fs.utimesSync(path.join(a.dir,entry.id+'.vtt'),1,1)
 assert.equal((await search(a,'third')).results.length,1)
 assert.equal((await search(b,'third')).results.length,0)
 assert.equal((await search(b,'other')).results.length,1)
})

test('parallel large searches isolate libraries, honor order and rediscover local changes',async t=>{
 const a=library(t),b=library(t)
 const videos=Array.from({length:1100},(_,i)=>({id:'v'+i,name:'Clip '+i}))
 const ids=['v10','v2','v1099']
 for(const id of ids)a.write(id,toWebVtt([cue(0,'blue')]))
 b.write(ids[0],toWebVtt([cue(0,'pink')]))
 a.write('outside',toWebVtt([cue(0,'blue')]))
 const find=(target,query,plain=false)=>searchArchive({dir:target.dir,videos,query,plain})
 const [warm,other,absent,fallback]=await Promise.all([find(a,'blue'),find(b,'pink'),find(b,'blue'),find(a,'blue',true)])
 assert.equal(warm.coverage.missing,videos.length-ids.length)
 assert.deepEqual(warm.results.map(row=>row.id),['v2','v10','v1099'])
 assert.deepEqual(other.results.map(row=>row.id),['v10'])
 assert.deepEqual(absent.results,[])
 assert.deepEqual(fallback.results,warm.results)
 fs.unlinkSync(path.join(a.dir,'v10.vtt'))
 a.write('v508',toWebVtt([cue(0,'blue')]))
 const latest=await find(a,'blue')
 assert.deepEqual(latest.results.map(row=>row.id),['v2','v508','v1099'])
})

test('four callers share one catalog dispatch, but keep independent queries, limits and engines',async t=>{
 const {dir,write}=library(t)
 const videos=[entry,{id:'other',name:'Last'}]
 for(const v of videos)write(v.id,toWebVtt([cue(0,'blue')]))
 const batches=[]
 const send=Worker.prototype.postMessage
 t.mock.method(Worker.prototype,'postMessage',function(message){
  batches.push(message.items.length)
  return send.call(this,message)
 })
 const find=(query,limit,plain)=>searchArchive({dir,videos:structuredClone(videos),query,limit,plain})
 const batch=Promise.all([find('blue',1),find('blue',2,true),find('winter'),find('absent')])
 await assert.rejects(find('fifth'),/busy/)
 const [one,two,title,absent]=await batch
 assert.deepEqual(batches,[4])
 assert.equal(one.results.length,1)
 assert.equal(one.more,true)
 assert.equal(two.results.length,2)
 assert.equal(two.more,false)
 assert.equal(two.engine,'plain')
 assert.equal(title.results[0].kind,'metadata')
 assert.deepEqual(absent.results,[])
 assert.deepEqual(one.coverage,two.coverage)
})

test('broad caption matches keep catalog order across the candidate limit and edits',async t=>{
 const {dir,write}=library(t)
 const videos=Array.from({length:260},(_,i)=>({id:'v'+i,name:'Item '+i}))
 const set=(i,text)=>write(videos[i].id,toWebVtt([cue(0,text)]))
 for(let i=0;i<videos.length;i++)set(i,i<256?'common':'other')
 const find=(plain=false)=>searchArchive({dir,videos,query:'common',limit:3,plain})
 const indexed=await find()
 assert.equal(indexed.more,true)
 assert.deepEqual(indexed.results.map(r=>r.id),['v0','v1','v2'])
 // Newly indexed and edited hits can be outside the first SQLite row IDs.
 // They must still win when they appear first in the authorized catalog.
 set(259,'common newcomer')
 set(258,'common updated')
 videos.reverse()
 const [broad,plain]=await Promise.all([find(),find(true)])
 assert.equal(broad.engine,'plain')
 assert.deepEqual(broad,plain)
 assert.deepEqual(broad.results.map(r=>r.id),['v259','v258','v255'])
 assert.equal(broad.more,true)
 write('v259',toWebVtt([cue(0,'removed')]))
 write('v258',toWebVtt([cue(0,'removed')]))
 const narrowed=await find()
 assert.equal(narrowed.engine,indexed.engine)
 assert.deepEqual(narrowed.results.map(r=>r.id),['v255','v254','v253'])
})

test('catalog order, metadata, coverage and authorized entries remain independent within one turn',async t=>{
 const {dir,write}=library(t)
 const other={id:'other',name:'Last'}
 for(const v of [entry,other])write(v.id,toWebVtt([cue(0,'blue')]))
 const find=(videos,query='blue')=>searchArchive({dir,videos,query})
 const [regular,reverse,changed,repeated]=await Promise.all([
  find([entry,other]),find([other,entry]),find([{...entry,name:'Summer',captionSkipped:2},other],'summer'),
  find([entry,other,other])
 ])
 assert.deepEqual(regular.results.map(r=>r.id),[entry.id,'other'])
 assert.deepEqual(reverse.results.map(r=>r.id),['other',entry.id])
 assert.equal(changed.results[0].name,'Summer')
 assert.equal(changed.coverage.skipped,2)
 assert.equal(regular.coverage.skipped,0)
 assert.equal(repeated.coverage.limited,1)
})

test('warm searches reuse only an identical ordered catalog and still discover sidecar changes',async t=>{
 const {dir,write}=library(t)
 const videos=Array.from({length:1000},(_,i)=>({id:'v'+i,name:'Clip '+i}))
 write('v0',toWebVtt([cue(0,'blue')]))
 const sizes=[]
 const send=Worker.prototype.postMessage
 t.mock.method(Worker.prototype,'postMessage',function(message){
  sizes.push(message.options?.catalog.length??0)
  return send.call(this,message)
 })
 const find=query=>searchArchive({dir,videos:structuredClone(videos),query,limit:2})
 assert.equal((await find('blue')).results[0].id,'v0')
 fs.unlinkSync(path.join(dir,'v0.vtt'))
 write('v999',toWebVtt([cue(0,'pink')]))
 const [old,fresh]=await Promise.all([find('blue'),find('pink')])
 assert.deepEqual(old.results,[])
 assert.equal(fresh.results[0].id,'v999')
 videos[999].name='Summer'
 assert.equal((await find('summer')).results[0].id,'v999')
 videos[999].captionCount=2
 assert.equal((await find('pink')).coverage.uncertain,1)
 videos.reverse()
 assert.deepEqual((await find('clip')).results.map(r=>r.id),['v998','v997'])
 videos.push(videos[0])
 assert.equal((await find('pink')).coverage.limited,1)
 assert.deepEqual(sizes,[1000,0,1000,1000,1000,1000])
})

test('failed catalog updates and worker loss recover from current metadata and files',async t=>{
 const {dir,write}=library(t)
 write(entry.id,toWebVtt([cue(0,'blue')]))
 const video={...entry}
 const find=query=>searchArchive({dir,videos:[video],query})
 assert.equal((await find('blue')).results.length,1)
 // Reject a new catalog before the worker receives it, leaving the old
 // one installed. The next request must resend the changed metadata.
 video.name='Summer'
 const skip=t.mock.method(Worker.prototype,'postMessage',function({items}){
  this.emit('message',{key:items[0].key})
 })
 await assert.rejects(find('summer'),/could not finish/)
 skip.mock.restore()
 assert.equal((await find('summer')).results[0].name,'Summer')
 const fail=t.mock.method(Worker.prototype,'postMessage',function(){void this.terminate()})
 await assert.rejects(find('blue'),/could not finish/)
 fail.mock.restore()
 write('next',toWebVtt([cue(0,'pink')]))
 fs.renameSync(path.join(dir,'next.vtt'),path.join(dir,entry.id+'.vtt'))
 const found=await find('pink')
 assert.equal(found.results[0].text,'pink')
 assert.deepEqual((await find('blue')).results,[])
})

test('in-place library edits reuse only unchanged projections and revalidate altered IDs',async t=>{
 const {dir}=library(t)
 const videos=[{id:'a',title:'Forest'},{id:'b',series:'Rain'},{id:'c',name:'Coast'}]
 const sent=[]
 const send=Worker.prototype.postMessage
 t.mock.method(Worker.prototype,'postMessage',function(message){
  if(message.options)sent.push(message.options.catalog)
  return send.call(this,message)
 })
 const find=query=>searchArchive({dir,videos,query})
 const before=find('rain')
 videos[1].series='Sunshine'
 const after=find('sunshine')
 videos[1].series='Rain'
 const [rain,sunshine]=await Promise.all([before,after])
 assert.equal(rain.results[0].text,'Rain')
 assert.equal(sunshine.results[0].text,'Sunshine')
 assert.equal(sent.length,2)
 assert.equal(sent[0][0],sent[1][0])
 assert.notEqual(sent[0][1],sent[1][1])
 assert.equal(sent[0][2],sent[1][2])
 videos[1].id='a'
 videos[2].id='../invalid'
 const result=await find('rain')
 assert.deepEqual(result.results,[])
 assert.equal(result.coverage.limited,2)
 assert.deepEqual(sent.at(-1).map(v=>v.id),['a'])
})

test('only active playback checks hold search, through overlapping cancellation and failure',async t=>{
 const {dir,write}=library(t)
 const list=[{...entry}]
 fs.writeFileSync(path.join(dir,entry.id+'.mp4'),'x')
 fs.writeFileSync(path.join(dir,'queue.txt'),'old')
 const api=renditions({dir,state:{videos:list}})
 const prepare=()=>api.stage(list,new Map(),()=>{},new AbortController().signal)
 const first=await prepare(),second=await prepare()
 const cancel=new AbortController()
 const find=()=>searchArchive({dir,videos:list,query:'new words'})
 assert.deepEqual((await find()).results,[])
 const blocked=[]
 const stat=t.mock.method(fs,'lstat',(file,options,callback)=>blocked.push(callback))
 const a=first.validate(cancel.signal),b=second.validate(new AbortController().signal)
 assert.equal(blocked.length,2)
 try{
  const found=find()
  cancel.abort()
  await assert.rejects(a,{name:'AbortError'})
  // The second recheck is still outstanding. A warmed worker must wait
  // before looking up the missing sidecar.
  assert.equal(await Promise.race([found,new Promise(r=>setTimeout(r,50,'held'))]),'held')
  write(entry.id,toWebVtt([cue(0,'new words')]))
  blocked[1](Error('missing'))
  await assert.rejects(b,/missing/)
  assert.equal((await found).results[0].text,'new words')
 }finally{
  stat.mock.restore()
  first.cleanup()
  second.cleanup()
 }
 assert.equal(fs.readFileSync(path.join(dir,'queue.txt'),'utf8'),'old')
})

test('a recheck starting mid-scan pauses new stats only up to the worker budget',async t=>{
 const {dir,write}=library(t)
 const catalog=Array.from({length:18},(_,i)=>({id:'v'+i,name:'video',version:2,skipped:0}))
 write('v17',toWebVtt([cue(0,'new words')]))
 const rechecks=new Int32Array(new SharedArrayBuffer(4))
 const thread=new Worker(`
  const {workerData,parentPort}=require('node:worker_threads')
  const fs=require('node:fs'),stat=fs.lstat,wait=Atomics.wait
  const send=parentPort.postMessage.bind(parentPort)
  let calls=0,pausedAt
  fs.lstat=(...args)=>{
   if(++calls===3)Atomics.store(workerData.rechecks,0,1)
   return stat(...args)
  }
  Atomics.wait=(...args)=>{
   pausedAt??=calls
   return wait(...args)
  }
  parentPort.postMessage=result=>send({...result,calls,pausedAt})
  import(workerData.module)
 `,{eval:true,workerData:{module:new URL('../src/archive-search.mjs',import.meta.url).href,archiveSearch:true,rechecks}})
 t.after(()=>thread.terminate())
 // Simulate an unresponsive parent. A single bounded wait must cover all
 // remaining parallel lanes, even if the active check is never released.
 thread.postMessage({key:1,options:{dir,catalog,total:catalog.length,query:'new words',limit:5}})
 const [{calls,pausedAt,answer}]=await once(thread,'message',{signal:AbortSignal.timeout(5000)})
 assert.equal(pausedAt,3)
 assert.equal(calls,catalog.length)
 assert.equal(answer.results[0].id,'v17')
 assert.equal(answer.coverage.missing,17)
})

test('requests arriving after a scan started require fresh metadata even for an identical query',async t=>{
 const {dir,write}=library(t)
 write(entry.id,toWebVtt([cue(0,'blue')]))
 write('next',toWebVtt([cue(0,'pink')]))
 const find=query=>searchArchive({dir,videos:[entry],query})
 const batches=[]
 const send=Worker.prototype.postMessage
 let late
 t.mock.method(Worker.prototype,'postMessage',function(message){
  batches.push(message.items.length)
  // The first worker scan has finished, but its negative answer has not
  // reached the request handler. Joining this scan would lose the new hit.
  if(batches.length===1)this.prependOnceListener('message',()=>{
   fs.renameSync(path.join(dir,'next.vtt'),path.join(dir,entry.id+'.vtt'))
   late=Promise.all([find('pink'),find('blue')])
  })
  return send.call(this,message)
 })
 assert.deepEqual((await find('pink')).results,[])
 const [fresh,old]=await late
 assert.equal(fresh.results[0].text,'pink')
 assert.deepEqual(old.results,[])
 assert.deepEqual(batches,[1,2])
})

test('a worker checks files once per group and retries only changed hits, at most once',async t=>{
 const {dir,write}=library(t)
 for(const id of ['a','b','replacement','again'])write(id,toWebVtt([cue(0,id==='b'?'pink':'blue')]))
 const thread=new Worker(`
  const {workerData,parentPort}=require('node:worker_threads')
  const fs=require('node:fs'),path=require('node:path')
  const {lstat,lstatSync}=fs
  const send=parentPort.postMessage.bind(parentPort)
  let scans=0,checks=0
  fs.lstat=(...args)=>{scans++;return lstat(...args)}
  fs.lstatSync=(file,...args)=>{
   checks++
   if(path.basename(file)==='a.vtt'){
    const next=checks===1?'replacement':'again'
    fs.renameSync(path.join(workerData.dir,next+'.vtt'),file)
   }
   return lstatSync(file,...args)
  }
  parentPort.postMessage=result=>send({...result,scans,checks})
  import(workerData.module)
 `,{eval:true,workerData:{module:new URL('../src/archive-search.mjs',import.meta.url).href,archiveSearch:true,dir}})
 t.after(()=>thread.terminate())
 const catalog=['a','b'].map(id=>({id,name:id,version:2,skipped:0}))
 const replies=new Promise((resolve,reject)=>{
  const answers=[]
  thread.on('error',reject)
  thread.on('message',m=>{
   answers.push(m)
   if(answers.length===4)resolve(answers)
  })
 })
 const items=['blue','pink','absent','pink'].map((query,key)=>({key,query,limit:2,plain:key===3}))
 thread.postMessage({options:{dir,catalog,total:2},items})
 const responses=await replies
 assert.deepEqual(responses.map(r=>[r.key,r.scans,r.checks]),[[1,2,2],[2,2,2],[3,2,3],[0,4,4]])
 assert.equal(responses[0].answer.results[0].id,'b')
 assert.deepEqual(responses[1].answer.results,[])
 assert.deepEqual(responses[2].answer.results,responses[0].answer.results)
 assert.equal(responses[3].answer,undefined)
})

test('a same-size replacement after a sidecar was read cannot leak a stale hit',async t=>{
 const {dir,write}=library(t)
 write(entry.id,toWebVtt([cue(0,'blue')]))
 write('next',toWebVtt([cue(0,'pink')]))
 // Change the file right after its descriptor closes. Instrument the isolated
 // search worker rather than depending on OS scheduling for this race.
 const thread=new Worker(`
  const {workerData}=require('node:worker_threads')
  const fs=require('node:fs')
  const {open,close}=fs
  let target
  fs.open=(file,flags,cb)=>open(file,flags,(error,fd)=>{
   if(!error&&file===workerData.file&&target===undefined)target=fd
   cb(error,fd)
  })
  fs.close=(fd,cb)=>close(fd,error=>{
   if(fd===target){
    target=null
    fs.renameSync(workerData.next,workerData.file)
   }
   cb(error)
  })
  import(workerData.module)
 `,{eval:true,workerData:{module:new URL('../src/archive-search.mjs',import.meta.url).href,archiveSearch:true,
  file:path.join(dir,entry.id+'.vtt'),next:path.join(dir,'next.vtt')}})
 t.after(()=>thread.terminate())
 const search=async query=>{
  thread.postMessage({key:1,options:{dir,catalog:[{...entry,version:2,skipped:0}],query,total:1,limit:5}})
  const [{answer}]=await once(thread,'message')
  return answer
 }
 assert.deepEqual((await search('blue')).results,[])
 assert.equal((await search('pink')).results[0].text,'pink')
})

test('cold search overlaps slow opens but admits verified rows in catalog order',async t=>{
 const {dir,write}=library(t)
 const catalog=Array.from({length:48},(_,i)=>({id:'v'+i,name:'clip',version:2,count:1,skipped:0}))
 for(const {id} of catalog)write(id,toWebVtt([cue(0,'shared '+id)]))
 // Hold the first open until another descriptor has closed. A serial
 // reader cannot pass. Fail a different file's second descriptor check.
 const worker=new Worker(`
  const {workerData,parentPort}=require('node:worker_threads')
  const fs=require('node:fs'),path=require('node:path')
  const {open,close,fstat}=fs,send=parentPort.postMessage.bind(parentPort)
  const files=new Map()
  let active=0,peak=0,held,checked=0,opened=0,closed=0
  fs.open=(file,flags,cb)=>{
   const id=path.basename(file)
   peak=Math.max(peak,++active)
   const run=()=>open(file,flags,(error,fd)=>{
    if(!error){opened++;files.set(fd,id)}
    cb(error,fd)
   })
   if(id==='v0.vtt')held=run
   else run()
  }
  fs.fstat=(fd,options,cb)=>{
   if(files.get(fd)==='v7.vtt'&&++checked===2){
    queueMicrotask(()=>cb(Error('changed')))
    return
   }
   fstat(fd,options,cb)
  }
  fs.close=(fd,cb)=>close(fd,error=>{
   active--;closed++;files.delete(fd)
   if(held){held();held=null}
   cb(error)
  })
  parentPort.postMessage=result=>send({...result,active,peak,opened,closed,checked})
  import(workerData.module)
 `,{eval:true,workerData:{archiveSearch:true,module:new URL('../src/archive-search.mjs',import.meta.url).href}})
 t.after(()=>worker.terminate())
 const search=async plain=>{
  worker.postMessage({key:1,options:{dir,catalog,total:catalog.length,query:'shared',limit:50,plain}})
  return (await once(worker,'message',{signal:AbortSignal.timeout(10000)}))[0]
 }
 const initial=await search(false)
 assert.ok(initial.peak>1&&initial.peak<=12)
 assert.equal(initial.active,0)
 assert.equal(initial.opened,48)
 assert.equal(initial.closed,48)
 assert.equal(initial.checked,2)
 assert.equal(initial.answer.coverage.missing,1)
 assert.deepEqual(initial.answer.results.map(r=>r.id),catalog.map(v=>v.id).filter(id=>id!=='v7'))
 const recovered=await search(true)
 assert.equal(recovered.opened,49)
 assert.equal(recovered.closed,49)
 assert.deepEqual(recovered.answer.results.map(r=>r.id),catalog.map(v=>v.id))
})

test('read-ahead never opens over-budget files and still checks later files that fit',async t=>{
 const {dir,write}=library(t)
 const catalog=Array.from({length:15},(_,i)=>({id:'v'+i,name:'clip',version:2,count:1,skipped:0}))
 for(const {id} of catalog)write(id,toWebVtt([cue(0,'eligible')]))
 // Emulate ten large files shrinking between lstat and open. Their
 // descriptors must fail validation but still cost 30 MiB of scan budget.
 // The following oversized entries must never be opened speculatively.
 const worker=new Worker(`
  const {workerData,parentPort}=require('node:worker_threads')
  const fs=require('node:fs'),path=require('node:path')
  const {lstat,open}=fs,send=parentPort.postMessage.bind(parentPort)
  const opened=[]
  const id=file=>Number(path.basename(file,'.vtt').slice(1))
  fs.lstat=(file,options,cb)=>lstat(file,options,(err,s)=>{
   const i=id(file)
   if(s&&(i<10||i===11||i===13))s.size=3n*1024n*1024n
   cb(err,s)
  })
  fs.open=(file,...args)=>{opened.push(id(file));return open(file,...args)}
  parentPort.postMessage=result=>send({...result,opened})
  import(workerData.module)
 `,{eval:true,workerData:{archiveSearch:true,module:new URL('../src/archive-search.mjs',import.meta.url).href}})
 t.after(()=>worker.terminate())
 worker.postMessage({key:1,options:{dir,catalog,total:catalog.length,query:'eligible',limit:50}})
 const [{answer,opened}]=await once(worker,'message',{signal:AbortSignal.timeout(10000)})
 assert.deepEqual(opened,[0,1,2,3,4,5,6,7,8,9,10,12,14])
 assert.equal(answer.coverage.missing,10)
 assert.equal(answer.coverage.limited,2)
 assert.deepEqual(answer.results.map(r=>r.id),['v10','v12','v14'])
})

test('terminating a cold scan with descriptors open releases files for replacement and recovery',async t=>{
 const {dir,write}=library(t)
 const videos=Array.from({length:24},(_,i)=>({id:'v'+i,name:'clip',version:2,count:1,skipped:0}))
 for(const v of videos)write(v.id,toWebVtt([cue(0,'before')]))
 const worker=new Worker(`
  const {workerData,parentPort}=require('node:worker_threads')
  const fs=require('node:fs')
  const held=[]
  fs.fstat=fd=>{
   held.push(fd)
   if(held.length===12)parentPort.postMessage(held)
  }
  import(workerData.module)
 `,{eval:true,workerData:{archiveSearch:true,module:new URL('../src/archive-search.mjs',import.meta.url).href}})
 t.after(()=>worker.terminate())
 worker.postMessage({key:1,options:{dir,catalog:videos,total:videos.length,query:'before',limit:50}})
 const [descriptors]=await once(worker,'message',{signal:AbortSignal.timeout(10000)})
 assert.equal(new Set(descriptors).size,12)
 await worker.terminate()
 for(const fd of descriptors)assert.throws(()=>fs.fstatSync(fd),{code:'EBADF'})
 for(const v of videos){
  write('next',toWebVtt([cue(0,'after')]))
  fs.renameSync(path.join(dir,'next.vtt'),path.join(dir,v.id+'.vtt'))
 }
 const find=query=>searchArchive({dir,videos,query})
 assert.deepEqual((await find('before')).results,[])
 assert.deepEqual((await find('after')).results.map(v=>v.id),videos.map(v=>v.id))
})
