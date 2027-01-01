// GET duration and time between accepted dashboard states are separate.
// Only an intentional dashboard freeze or switch hold can explain an excess.
// The host reports the actual blocked interval, sometimes one IPC tick later.
export function dashboardTiming(plan){
 const allowance=plan.stallDashboard?3500:plan.switchFaults?1500:0
 const pending=[]
 const values={http:{maxMs:0,outsideHoldMs:0},freshness:{maxMs:0,outsideHoldMs:0}}
 let holds=[],through=-Infinity
 function score({metric,at,ms}){
  let overlap=0
  for(const hold of holds){
   const shared=Math.min(at+ms,hold.at+hold.ms)-Math.max(at,hold.at)
   overlap=Math.max(overlap,shared)
  }
  const outside=ms-Math.min(allowance,overlap)
  if(outside>metric.outsideHoldMs)metric.outsideHoldMs=outside
 }
 return {
  observe(name,at,ms){
   const metric=values[name]
   metric.maxMs=Math.max(metric.maxMs,ms)
   const event={metric,at,ms}
   if(!allowance||at+ms<=through)score(event)
   else{
    if(pending.length>=32)throw Error('Missing dashboard fault telemetry')
    pending.push(event)
   }
  },
  sample(at,injected){
   through=at
   holds=injected?.recentHolds||[]
   while(pending.length&&pending[0].at+pending[0].ms<=through)score(pending.shift())
  },
  report(ageMs,final=false){
   if(final)while(pending.length)score(pending.shift())
   const limits={budgetMs:2000,injectedBudgetMs:allowance}
   return {...limits,ageMs,http:{...values.http},freshness:{...values.freshness},pending:pending.length}
  }
 }
}

// Keep every failing dimension. An observer pause can explain a late report
// but can't turn it into a pass. Missing telemetry can't count as a zero gap.
export function gateFailures(plan,{dashboard,peaks,receivers,observerAgeMs,final}){
 const failures=[]
 const limit=plan.slowReader||plan.stallDashboard||plan.switchFaults||plan.certify?180:plan.slowDisk?500:2000
 for(const name of ['http','freshness']){
  const {maxMs,outsideHoldMs}=dashboard[name]
  if(!(maxMs>0&&maxMs<dashboard.budgetMs+dashboard.injectedBudgetMs&&outsideHoldMs<dashboard.budgetMs))
   failures.push('dashboard.'+name)
 }
 if(!(dashboard.ageMs<dashboard.budgetMs+(final?0:dashboard.injectedBudgetMs)))failures.push('dashboard.age')
 for(const kind of ['driver','publisherVideo','publisherAudio']){
  const ms=peaks[kind]?.ms
  if(!(ms>0&&ms<limit))failures.push(kind)
 }
 if(!(observerAgeMs<limit))failures.push('driver.age')
 if(receivers.length!==5)failures.push('receiver count')
 receivers.forEach((sink,i)=>{
  const prefix='receiver '+(i+1)+'.'
  if(!(sink.maxGapMs>0&&sink.maxGapMs<limit))failures.push(prefix+'video')
  if(!(sink.maxAudioGapMs>0&&sink.maxAudioGapMs<limit))failures.push(prefix+'audio')
  if(sink.videoDiscontinuities!==0)failures.push(prefix+'timestamps')
 })
 return failures
}

// The service also returns output configuration summaries and other private
// information. Persist only known incident kinds and bounded numeric fields.
const kinds=new Set(['queue-commit','queue-rollback','playback-loop','dashboard-loop',
 'publisher-video','publisher-audio','engine-error','engine-exit','engine-timeout'])
function counters(source,names){
 if(!source)return
 return Object.fromEntries(names.split(' ').filter(k=>Number.isFinite(source[k])).map(k=>[k,source[k]]))
}
export function incidentReport({playbackIncidents}){
 if(!Array.isArray(playbackIncidents))return null
 return playbackIncidents.slice(0,20).map(row=>{
  const context=row?.context
  return {kind:kinds.has(row?.kind)?row.kind:'other',
   ...counters(row,'at ms slot cpuPct threadCpuMs rssMiB reserveMs underruns slowReads queueBytes'),
   context:context?{
    ...counters(context,'from threadOffCpuMs'),
    sample:counters(context.sample,'at freeMiB intervalMs timerLateMs hostCpuPct processCpuPct voluntarySwitches involuntarySwitches'),
    metadata:context.metadata?{...counters(context.metadata,'at ms pendingSince'),
     ok:typeof context.metadata.ok==='boolean'?context.metadata.ok:undefined}:undefined,
    commit:counters(context.commit,'at usedMiB limitMiB pct')
   }:undefined}
 })
}
