import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {parseCaptions,parseCaptionReport,toWebVtt,MAX_VTT_BYTES} from '../src/captions.mjs'
import {searchArchive} from '../src/archive-search.mjs'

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
