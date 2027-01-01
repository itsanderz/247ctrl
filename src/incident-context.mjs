// Best-effort diagnostics on the dashboard side only. Each timestamp is the
// end of a sample, so a delayed worker message cannot borrow future data.
import {spawn} from 'node:child_process'
import {readFile,stat} from 'node:fs/promises'
import {cpus,freemem} from 'node:os'

const mib=bytes=>Math.round(bytes/1048576)
function pressure(samples,at,used,limit){
 if(![at,used,limit].every(Number.isSafeInteger)||at<=0||used<0||limit<=0)return
 // Linux permits overcommit. Committed_AS can legitimately exceed CommitLimit.
 record(samples,{at,usedMiB:mib(used),limitMiB:mib(limit),pct:Math.round(1000*used/limit)/10})
}
function record(samples,sample){
 samples.push(sample)
 if(samples.length>12)samples.shift()
}

// One fixed, profile-free reader after startup. Counter names may be
// unavailable on localized or restricted Windows installations. Never
// retry in a loop, search PATH or pass any application settings or secrets.
// Reading stdin means a closed parent pipe also ends the helper.
const counters=`
$ErrorActionPreference='Stop'
$a=[System.Diagnostics.PerformanceCounter]::new('Memory','Committed Bytes')
$b=[System.Diagnostics.PerformanceCounter]::new('Memory','Commit Limit')
while ($null -ne [Console]::ReadLine()) {
  $used=$a.RawValue
  $limit=$b.RawValue
  $at=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  [Console]::WriteLine("$at $used $limit")
}`
function windowsReader(samples,signal,launch){
 const root=process.env.SystemRoot
 if(!/^c:\\windows$/i.test(root))return
 const child=launch(root+'\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
  ['-NoLogo','-NoProfile','-NonInteractive','-Command',counters],
  {windowsHide:true,env:{SystemRoot:root},cwd:root,stdio:['pipe','pipe','ignore']})
 let pending='',closed=false,watch
 function close(){
  if(closed)return
  closed=true
  clearTimeout(watch)
  signal.removeEventListener('abort',close)
  child.stdin.destroy()
  child.stdout.destroy()
  if(child.exitCode==null&&!child.killed)try{child.kill()}catch{}
 }
 signal.addEventListener('abort',close,{once:true})
 for(const stream of [child,child.stdout,child.stdin])stream.on('error',close)
 child.once('exit',close)
 child.stdout.on('data',chunk=>{
  pending+=chunk
  if(pending.length>96)return close()
  if(!pending.endsWith('\n'))return
  const m=/^(\d+) (\d+) (\d+)\r?\n$/.exec(pending)
  if(!m||!watch)return close()
  pressure(samples,Number(m[1]),Number(m[2]),Number(m[3]))
  pending=''
  clearTimeout(watch)
  watch=null
 })
 child.unref()
 child.stdout.unref?.()
 child.stdin.unref?.()
 return ()=>{
  if(watch||closed)return
  watch=setTimeout(close,10000)
  watch.unref?.()
  child.stdin.write('\n')
 }
}

function usage(){
 let total=0,idle=0
 for(const {times:t} of cpus()){
  total+=t.user+t.sys+t.nice+t.idle+t.irq
  idle+=t.idle
 }
 return {total,idle,process:process.resourceUsage(),at:Date.now(),tick:performance.now()}
}

export function createIncidentContext({dir,signal},{platform=process.platform,launch=spawn,probe=stat,read=readFile}={}){
 const samples=[],memory=[],probes=[]
 let prior,inFlight,poll,reading=false,attempted=false
 const began=performance.now()
 async function storage(){
  if(inFlight)return
  const start=performance.now()
  let ok=false
  try{
   const path=typeof dir==='function'?dir():dir
   if(!path)return
   inFlight={at:Date.now()}
   await probe(path)
   ok=true
  }catch{/* No paths or error text in the incident. */}
  finally{
   if(inFlight)record(probes,{at:Date.now(),ms:Math.round(performance.now()-start),ok})
   inFlight=null
  }
 }
 async function linux(){
  if(reading)return
  reading=true
  try{
   const text=await read('/proc/meminfo',{encoding:'ascii',signal})
   pressure(memory,Date.now(),Number(/^Committed_AS:\s+(\d+) kB$/m.exec(text)?.[1])*1024,
    Number(/^CommitLimit:\s+(\d+) kB$/m.exec(text)?.[1])*1024)
  }catch{/* /proc is optional. */}
  finally{reading=false}
 }
 function tick(){
  if(signal.aborted)return
  void storage()
  try{
   if(platform==='linux')void linux()
   if(platform==='win32'&&!attempted&&performance.now()-began>=30000){
    attempted=true
    poll=windowsReader(memory,signal,launch)
   }
   poll?.()
  }catch{/* A counter failure cannot interrupt playout. */}
  try{
   const next=usage(),sample={at:next.at,freeMiB:mib(freemem())}
   if(prior){
    const total=next.total-prior.total,ms=next.tick-prior.tick
    const a=prior.process,b=next.process
    sample.intervalMs=Math.round(ms)
    sample.timerLateMs=Math.max(0,sample.intervalMs-1000)
    if(total>0)sample.hostCpuPct=Math.round(100*(1-(next.idle-prior.idle)/total))
    if(ms>0)sample.processCpuPct=Math.round((b.userCPUTime-a.userCPUTime+b.systemCPUTime-a.systemCPUTime)/(10*ms))
    if(platform!=='win32'){
     sample.voluntarySwitches=b.voluntaryContextSwitches-a.voluntaryContextSwitches
     sample.involuntarySwitches=b.involuntaryContextSwitches-a.involuntaryContextSwitches
    }
   }
   prior=next
   record(samples,sample)
  }catch{/* Resource counters are optional. */}
 }
 if(!signal.aborted){
  const timer=setInterval(tick,1000)
  timer.unref?.()
  signal.addEventListener('abort',()=>clearInterval(timer),{once:true})
 }
 function snapshot(at,ms,threadCpuMs){
  const nearby=row=>row.at<=at&&at-row.at<=12000
  // Probe time includes libuv queueing and dashboard callback latency.
  // Thread time off CPU can include blocking, sleep or descheduling.
  const metadata=inFlight&&inFlight.at<=at?{pendingSince:inFlight.at}:probes.findLast(nearby)
  const threadOffCpuMs=Number.isFinite(threadCpuMs)?Math.max(0,Math.round(ms-threadCpuMs)):undefined
  return {from:Math.round(at-ms),threadOffCpuMs,sample:samples.findLast(nearby),metadata,commit:memory.findLast(nearby)}
 }
 return {snapshot}
}
