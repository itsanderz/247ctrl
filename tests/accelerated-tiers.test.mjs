import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {playoutPlan,recoveryCycles,reserveBenchmark} from '../scripts/playout-plan.mjs'
import {dashboardTiming,gateFailures,incidentReport} from '../scripts/playout-gates.mjs'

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

test('rehearsals, overload trials and injected switches never certify a build',()=>{
 const faults=tier('soak','--switch-faults','--seconds','150')
 assert.deepEqual(tier('switches','--seconds','150'),faults)
 assert.equal(faults.mode,'switch-faults')
 assert.ok(faults.timed&&faults.endurance&&faults.tracePackets&&!faults.certify)
 assert.equal(tier('soak').certify,false)
 assert.equal(tier('stress').mode,'stress')
 for(const args of [['--hours','47'],['--switch-faults'],['--slow-reader'],['--stall-dashboard'],['--slow-disk']])
  assert.throws(()=>tier('soak','--certify',...args),/Usage/)
 for(const flag of ['--certify','--switch-faults']){
  assert.throws(()=>playoutPlan([flag]),/Usage/)
  assert.throws(()=>tier('stress',flag),/Usage/)
 }
 const clean=tier('soak','--certify')
 assert.deepEqual(tier('certify'),clean)
 assert.ok(clean.certify&&clean.tracePackets)
 assert.equal(clean.mode,'certification')
 assert.equal(clean.seconds,172800)
})

test('loopback lease rejects overlapping runs and is released by process exit',async t=>{
 const owner=await reserveBenchmark(0)
 const {port,address}=owner.address()
 assert.equal(address,'127.0.0.1')
 try{await assert.rejects(reserveBenchmark(port),/Run these trials separately/)}
 finally{owner.close()}
 const child=spawnSync(process.execPath,['--input-type=module','-e',
  "import {reserveBenchmark} from './scripts/playout-plan.mjs';await reserveBenchmark("+port+");process.exit(3)"],
 {windowsHide:true,timeout:10000,encoding:'utf8'})
 assert.equal(child.status,3,child.stderr)
 const next=await reserveBenchmark(port)
 t.after(()=>next.close())
})

test('only measured overlap with an intentional hold offsets the freshness and HTTP budgets',()=>{
 const plan=tier('soak','--switch-faults')
 const timing=dashboardTiming(plan)
 timing.observe('http',1800,1600)
 timing.observe('freshness',500,3000)
 assert.equal(timing.report(200).pending,2)
 timing.sample(3600,{recentHolds:[{at:1800,ms:1500}]})
 const first=timing.report(100)
 assert.equal(first.pending,0)
 assert.deepEqual(first.http,{maxMs:1600,outsideHoldMs:100})
 assert.deepEqual(first.freshness,{maxMs:3000,outsideHoldMs:1500})
 timing.observe('freshness',3200,2100)
 timing.observe('http',5400,2020)
 const fail=timing.report(5,true)
 assert.equal(fail.freshness.outsideHoldMs,2000)
 assert.equal(fail.http.outsideHoldMs,2020)
 const ordinary=dashboardTiming(tier('soak'))
 ordinary.sample(3600,{recentHolds:[{at:1800,ms:1500}]})
 ordinary.observe('http',1800,2100)
 assert.equal(ordinary.report(20).http.outsideHoldMs,2100)
})

test('polling delay, observer, publisher, decoded gaps and timestamps fail independently',()=>{
 const plan=tier('soak','--certify')
 const timing=dashboardTiming(plan)
 timing.observe('http',0,1531.3)
 timing.observe('freshness',0,2031.3)
 const receivers=Array.from({length:5},()=>({maxGapMs:65,maxAudioGapMs:60,videoDiscontinuities:0}))
 const peaks={driver:{ms:40},publisherAudio:{ms:37},publisherVideo:{ms:49}}
 const report={dashboard:timing.report(20),receivers,peaks,observerAgeMs:5,final:true}
 assert.deepEqual(gateFailures(plan,report),['dashboard.freshness'])
 report.dashboard.freshness={maxMs:1500,outsideHoldMs:1500}
 assert.deepEqual(gateFailures(plan,report),[])
 peaks.driver.ms=180
 peaks.publisherAudio.ms=190
 delete peaks.publisherVideo
 receivers[1].maxGapMs=190
 receivers[3].maxAudioGapMs=180
 receivers[4].videoDiscontinuities=1
 assert.deepEqual(gateFailures(plan,report),['driver','publisherVideo','publisherAudio',
  'receiver 2.video','receiver 4.audio','receiver 5.timestamps'])
})

test('failure evidence excludes arbitrary messages, paths, keys and unbounded incident lists',()=>{
 const secret='private path'
 const row={kind:'queue-commit',ms:1517,note:secret,at:42,context:{threadOffCpuMs:1500,
  sample:{hostCpuPct:36,processCpuPct:secret},metadata:{ms:1100,ok:true,path:secret},commit:{pct:70,[secret]:17}}}
 const report=incidentReport({playbackIncidents:[{kind:secret,slot:secret},...Array(25).fill(row)],outputs:[secret]})
 assert.equal(report.length,20)
 assert.equal(report[0].kind,'other')
 assert.equal(report[1].kind,'queue-commit')
 assert.deepEqual(report[1].context,{threadOffCpuMs:1500,sample:{hostCpuPct:36},metadata:{ms:1100,ok:true},commit:{pct:70}})
 assert.ok(!JSON.stringify(report).includes(secret))
 assert.equal(incidentReport({}),null)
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
