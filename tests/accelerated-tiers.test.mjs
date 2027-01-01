import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {playoutPlan,recoveryCycles} from '../scripts/playout-plan.mjs'

const {scripts}=JSON.parse(readFileSync(new URL('../package.json',import.meta.url)))
function tier(name,...args){
 const [exe,file,...flags]=scripts['test:'+name].split(' ')
 assert.deepEqual([exe,file],['node','scripts/benchmark-playout.mjs'])
 return playoutPlan([...flags,...args])
}

test('the stress and soak commands schedule real idle and recovery time within their budgets',()=>{
 for(const [name,args,seconds,count] of [
  ['stress',[],1800,3],
  ['stress',['--minutes','60'],3600,6],
  ['soak',[],172800,48],
  ['soak',['--hours','72'],259200,72],
  ['soak',['--seconds','150'],150,1],
  ['stress',['--seconds','150'],150,1],
  ['stress',['--seconds','749'],749,1],
  ['stress',['--seconds','750'],750,2]
 ]){
  const plan=tier(name,...args)
  assert.equal(plan.seconds,seconds)
  assert.ok(plan.archive&&plan.recovery&&plan.timed)
  const start=32767.123456
  const cycles=[...recoveryCycles(plan,start)]
  assert.equal(cycles.length,count)
  let previous=start
  for(const {pause,idleMs,finish} of cycles){
   assert.ok(pause>=previous+50000-0.001)
   assert.equal(idleMs,70000)
   assert.equal(Math.round(finish-pause-idleMs),name==='stress'?30000:10000)
   assert.ok(finish<=start+seconds*1000)
   previous=finish
  }
 }
})

test('invalid or ambiguous durations cannot accidentally start a multi-day test',()=>{
 for(const args of [['--endurance'],['--hours'],['--minutes','0'],['--seconds','149'],
  ['--hours','-1'],['--hours','1.5'],['--seconds','NaN'],['--hours','9007199254740991'],
  ['--hours','2','--minutes','30'],['--seconds','180','--unknown']]){
  assert.throws(()=>tier('stress',...args),/Usage/)
 }
 assert.throws(()=>playoutPlan(['--recovery']),/Usage/)
 assert.throws(()=>tier('soak','--slow-disk'),/Usage/)
 assert.equal(tier('stress','--slow-disk','--seconds','180').slowDisk,true)
 assert.equal(tier('stress').slowDisk,false)
 assert.throws(()=>tier('soak','--slow-reader'),/Usage/)
 assert.throws(()=>playoutPlan(['--archive','--slow-reader']),/Usage/)
 assert.equal(tier('stress','--slow-reader','--slow-disk').slowReader,true)
 assert.equal(tier('stress').slowReader,false)
 assert.equal(playoutPlan(['--stall-dashboard','--seconds','20']).stallDashboard,true)
 assert.throws(()=>playoutPlan(['--stall-dashboard','--seconds','10']),/Usage/)
 assert.throws(()=>tier('soak','--stall-dashboard'),/Usage/)
 assert.throws(()=>tier('stress','--stall-dashboard'),/Usage/)
 assert.ok(tier('stress','--trace-packets','--slow-reader').tracePackets)
 assert.ok(playoutPlan(['--stall-dashboard','--trace-packets']).tracePackets)
 assert.equal(playoutPlan([]).seconds,120)
 const legacy=playoutPlan(['--archive','--seconds','6','--recovery'])
 assert.ok(legacy.archive&&legacy.recovery&&!legacy.timed)
})

test('an operator stop never reports a pass or leaves temporary fixtures',t=>{
 const dir=mkdtempSync(join(tmpdir(),'247-stop-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5}))
 const stop=join(dir,'stop')
 writeFileSync(stop,'')
 for(const mode of ['--stress','--endurance']){
  const result=spawnSync(process.execPath,['scripts/benchmark-playout.mjs',mode],{
   windowsHide:true,encoding:'utf8',timeout:10000,
   env:{...process.env,PLAYOUT_STOP_FILE:stop,TMP:dir,TEMP:dir,TMPDIR:dir}
  })
  assert.ifError(result.error)
  assert.equal(result.status,1)
  assert.match(result.stderr,/stopped by operator/)
  assert.doesNotMatch(result.stdout,/passed/)
  assert.deepEqual(readdirSync(dir),['stop'])
 }
})
