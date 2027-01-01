import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {detectDeadAir,reviewRanges} from '../src/analyze.mjs'
import {probeAny} from '../src/conform.mjs'
import {trimPlan,cut} from '../src/studio.mjs'

function recording(t,source,duration,filters=[]){
 const dir=mkdtempSync(join(tmpdir(),'247-scan-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5}))
 const file=join(dir,'original.mp4')
 execFileSync('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i',source+':s=160x90:r=12:d='+duration,
  '-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration='+duration,
  ...filters,'-c:v','libx264','-threads','1','-preset','ultrafast','-g','12','-sc_threshold','0','-c:a','aac',file])
 return file
}

test('merged review covers each break once, without modifying original audio ranges',()=>{
 const silence=[{start:4,end:12,duration:8},{start:18,end:24,duration:6}]
 const freeze=[{start:8,end:20,duration:12}]
 const result=reviewRanges(silence,freeze,32)
 assert.deepEqual(result.suggestions,[{start:4,end:24,duration:20,reasons:['silence','freeze']}])
 assert.deepEqual(result.suggestedKeeps,[{start:0,end:4,duration:4},{start:24,end:32,duration:8}])
 assert.equal(silence[0].end,12)
})

test('scan separates silent motion from a still picture with audio and trims a copy without changing the source',async t=>{
 const file=recording(t,'testsrc2=duration=16',16,[
  '-vf',"drawbox=x=0:y=0:w=iw:h=ih:color=blue:t=fill:enable='gte(t,7)*lt(t,12)'",
  '-af',"volume=0:enable='between(t,2,5)'"
 ])
 const original=readFileSync(file)
 const info=await probeAny(file)
 const result=await detectDeadAir(file,{minDuration:2,totalDuration:info.duration})
 assert.equal(result.silences.length,1)
 assert.ok(Math.abs(result.totalSilenceSeconds-3)<0.1)
 assert.equal(result.keptRanges.length,2)
 assert.equal(result.bestSegment.end,16)
 assert.deepEqual(result.freezes,[{start:7,end:12,duration:5}])
 assert.deepEqual(result.suggestions.map(s=>s.reasons),[['silence'],['freeze']])
 assert.equal(result.suggestedKeeps.length,3)
 const last=result.suggestedKeeps.at(-1)
 const plan=await trimPlan(file,info,last.start,last.end)
 const copy=file+'.copy.mp4'
 await cut(file,copy,plan,10e6)
 assert.ok(Math.abs((await probeAny(copy)).duration-4)<0.15)
 assert.deepEqual(readFileSync(file),original)
})

test('a static slate with sound lasting exactly the default threshold is flagged through EOF',async t=>{
 const file=recording(t,'color=c=navy',15)
 const result=await detectDeadAir(file,{totalDuration:15})
 assert.deepEqual(result.silences,[])
 assert.deepEqual(result.suggestions,[{start:0,end:15,duration:15,reasons:['freeze']}])
 assert.deepEqual(result.suggestedKeeps,[])
})

test('simultaneous silence and freeze markers close at EOF without a supplied duration',async t=>{
 const file=recording(t,'color=c=navy',4,['-af','volume=0'])
 const scan=await detectDeadAir(file,{minDuration:1})
 for(const ranges of [scan.silences,scan.freezes]){
  assert.equal(ranges.length,1)
  assert.equal(ranges[0].start,0)
  assert.ok(Math.abs(ranges[0].end-4)<0.1)
 }
})
