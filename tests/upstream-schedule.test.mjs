import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createAudience} from '../src/audience.mjs'
import {buildEpg,renderXmltv} from '../src/epg.mjs'
import {advancing,bookmark,playoutGate} from '../src/playout.mjs'

const blocks=[{id:'all',name:'News & film',startHour:0,endHour:24,rule:'playlist'}]
const videos=[{id:'a',name:'A',duration:60},{id:'b',name:'B',duration:8},{id:'c',name:'C',duration:60}]

test('bounded guide discloses coverage, XMLTV keeps its station and first start through a refresh',()=>{
 const opts={videos:[{id:'short',name:'Short',duration:30}],committed:true,channelId:'station-7',now:0}
 const brief=buildEpg(opts)
 assert.equal(brief.throughMs,2400000)
 assert.equal(brief.truncated,true)
 const full=buildEpg({...opts,expanded:true})
 assert.equal(full.slots.length,2880)
 assert.equal(full.truncated,false)
 const renamed=buildEpg({...opts,now:10000,remainingMs:20000,channelName:'New name'})
 const xml=renderXmltv(renamed)
 assert.match(xml,/<channel id="station-7">/)
 assert.match(xml,/start="19700101000000 \+0000" stop="19700101000030 \+0000" channel="station-7"/)
 assert.doesNotMatch(renderXmltv({...renamed,channelId:'another'}),/station-7/)
 const tiny=buildEpg({...opts,expanded:true,videos:[{...opts.videos[0],duration:1}]})
 assert.equal(tiny.slots.length,4096)
 assert.equal(tiny.truncated,true)
})

test('a short bumper and a partial first second retain their real time in the preview and committed schedule',()=>{
 for(const committed of [false,true]){
  const {slots}=buildEpg({videos,blocks,now:0,committed,remainingMs:500})
  assert.deepEqual(slots.slice(0,4).map(s=>[s.videoId,s.startMs,s.endMs]),[
   ['a',0,500],['b',500,8500],['c',8500,68500],['a',68500,128500]
  ])
  const xml=renderXmltv({slots:slots.slice(0,3)})
  assert.equal(xml.match(/<programme /g).length,2)
  assert.match(xml,/start="19700101000000 \+0000" stop="19700101000008 \+0000"/)
 }
})

test('fractional durations keep XMLTV cuts on the correct second across midnight',()=>{
 const now=Date.UTC(2025,11,31,23,59,29)
 const epg=buildEpg({now,committed:true,blocks,videos:[{...videos[0],duration:10.3334}]})
 for(const [index,slot] of epg.slots.entries()){
  assert.equal(slot.startMs,now+Math.round(index*10333.4))
  if(index)assert.equal(slot.startMs,epg.slots[index-1].endMs)
 }
 const entries=[...renderXmltv(epg).matchAll(/<programme start="([^"]+)" stop="([^"]+)"/g)]
 assert.equal(entries[2][2],'20260101000000 +0000')
 assert.equal(entries[3][1],entries[2][2])
})

test('XMLTV supplies nonblank required labels without substituting recording identifiers',()=>{
 const epg=buildEpg({channelName:'  ',blocks,videos:[{id:'private-id',name:' \t',duration:120}]})
 const xml=renderXmltv(epg)
 assert.match(xml,/<display-name>247ctrl Channel<\/display-name>/)
 assert.match(xml,/<title lang="en">Untitled recording<\/title>/)
 assert.doesNotMatch(xml,/private-id/)
})

test('XMLTV exports only verified original dates, orders programme elements and preserves repeated occurrences',()=>{
 const a={...videos[0],airDate:'2024-02-29'}
 const b={...videos[1],airDate:'2023-02-29'}
 const list=[a,b,a,videos[2]]
 const audience=createAudience({getState:()=>({videos,playout:list,clipPosition:3,remainingMs:5000,epgBlocks:blocks})})
 assert.equal(audience.guide().nowPlaying.airDate,a.airDate)
 const epg=audience.epg()
 assert.deepEqual(epg.slots.slice(0,4).map(s=>s.videoId),['a','c','a','b'])
 const xml=renderXmltv(epg)
 const entries=[...xml.matchAll(/<programme [^>]+>([\s\S]*?)<\/programme>/g)].map(m=>m[1])
 assert.equal(entries.length,epg.slots.length)
 for(const [i,entry] of entries.entries()){
  const tags=[...entry.matchAll(/<([a-z-]+)/g)].map(m=>m[1])
  assert.deepEqual(tags,i%2===0?['title','desc','date','category','previously-shown']:['title','desc','category'])
  if(i%2===0)assert.match(entry,/<date>20240229<\/date>/)
 }
})

test('XMLTV removes invalid XML characters without damaging valid supplementary text or markup escapes',()=>{
 const item={id:'a',name:'<A> & "B"\u0001\uD800\uFFFE\u{20000}',duration:60}
 const xml=renderXmltv(buildEpg({videos:[item],channelName:'Channel\u0000',blocks}))
 assert.doesNotMatch(xml,/[\u0000\u0001\uD800\uFFFE]/u)
 assert.match(xml,/&lt;A&gt; &amp; &quot;B&quot;/)
 assert.ok(xml.includes('\u{20000}'))
 assert.ok(xml.includes('News &amp; film'))
})

test('a clock correction cannot make future publisher progress valid for the shared guide or resume position',()=>{
 const job={status:'running',updated:10000}
 assert.equal(advancing(job,9000),false)
 assert.equal(advancing(job,10000),true)
 assert.equal(advancing(job,15000),false)
})

test('the playout gate resumes saves after rollback without accepting a previous clip or source',()=>{
 const state={changed:60000,clip:{began:67000}}
 const job={status:'running',updated:68000}
 const check=(lastWrite=68000,now=20000)=>playoutGate(state,[job],lastWrite,now)
 assert.deepEqual(check(),{ready:false,due:false})
 job.updated=19900
 assert.deepEqual(check(),{ready:true,due:true})
 assert.deepEqual(check(19000),{ready:true,due:false})
 assert.deepEqual(check(10000),{ready:true,due:true})
 state.clip.began=19950
 assert.equal(check().ready,false)
 state.clip.began=67000
 state.changed=19950
 assert.equal(check().ready,false)
 job.updated=19950
 assert.equal(check().ready,true)
 assert.equal(check(68000,24950).ready,false)
})

test('a looping single-keyframe clip keeps a fresh bookmark across long runs, metadata edits and clock corrections',async t=>{
 const dir=fs.mkdtempSync(join(tmpdir(),'247-loop-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 fs.writeFileSync(join(dir,'a.mp4'),'a')
 const list=[{id:'a',frames:24,name:'Bumper'}]
 const store=()=>bookmark(dir,{session:'one',recipe:{resumePosition:true},outputs:[]},list,24,()=>{})
 const recorder=store(),clip={position:1,keyframe:0}
 const day=86400000
 await recorder.write(clip,day)
 await recorder.write(clip,day+10000)
 const savedAt=()=>JSON.parse(fs.readFileSync(join(dir,'playhead.json'),'utf8')).at
 assert.equal(savedAt(),day)
 list[0].name='Station ID'
 for(let i=2;i<=10;i++)await recorder.write(clip,i*day)
 assert.deepEqual(store().restore(10*day),{index:0,frame:0})
 await recorder.write(clip,5*day)
 assert.deepEqual(store().restore(5*day),{index:0,frame:0})
 assert.equal(store().restore(14*day),undefined)
})
