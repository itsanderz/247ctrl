import {readFileSync} from 'node:fs'

const day=86400000,week=7*day

// Use the same inclusive start, exclusive end interval in the preview and the
// running session. A UTC midnight belongs to exactly one weekday.
export function blockStarts(programs,from,until){
 const rows=[]
 for(let date=Math.floor(from/day)*day;date<until;date+=day){
  const weekday=new Date(date).getUTCDay()
  for(const program of programs){
   if(!program.time||!program.days.includes(weekday))continue
   const [h,m]=program.time.split(':').map(Number)
   const at=date+(h*60+m)*60000
   if(at>=from&&at<until)rows.push({program,at})
  }
 }
 return rows.sort((a,b)=>a.at-b.at)
}

const usable=v=>v&&!v.quarantined&&Number.isFinite(v.duration)&&v.duration>0
const check=(ok,message)=>{if(!ok)throw Error(message)}

// A repeat can have a new ID, an archive cut a new digest. Join identities
// transitively, including a copy of a cut. "source" itself is only a label
// (Upload, Folder, Twitch) and must never group unrelated recordings.
export function families(videos){
 const parent=videos.map((_,i)=>i),seen=new Map(),groups=new Map()
 function root(i){
  while(i!==parent[i]){
   parent[i]=parent[parent[i]]
   i=parent[i]
  }
  return i
 }
 for(const [i,v] of videos.entries()){
  for(const key of ['digest','archiveId','twitchId']){
   if(!v[key])continue
   const tag=key+'='+v[key]
   if(seen.has(tag))parent[root(i)]=root(seen.get(tag))
   else seen.set(tag,i)
  }
 }
 for(const [i,v] of videos.entries()){
  const family=root(i)
  if(!groups.has(family))groups.set(family,{items:[],aired:0})
  const row=groups.get(family)
  row.items.push(i)
  row.aired=Math.max(row.aired,v.lastAiredAt||0)
 }
 return [...groups.values()]
}

let kernel
function loadFit(){
 const module=new WebAssembly.Module(readFileSync(new URL('../bin/fit.wasm',import.meta.url)))
 const api=new WebAssembly.Instance(module).exports
 return {...api,bits:new Uint32Array(api.memory.buffer,api.changes(),2*(1+(api.capacity()>>>5)))}
}

// FFprobe duration is in decimal seconds. Round sub-microsecond candidates up
// and the target down, avoiding an extra tick from binary representation alone.
function micros(seconds,up){
 // Multiplication itself can round an adjacent double onto a whole tick.
 // Compare back in the source units before deciding which way to move.
 const nearest=Math.round(seconds*1e6)
 return up?nearest+Number(nearest/1e6<seconds):nearest-Number(nearest/1e6>seconds)
}
const durationUs=v=>micros(v.duration,true)
function gcd(a,b){
 while(b){const r=a%b;a=b;b=r}
 return a
}

export function fitSchedule(videos,{seconds,required='',rotate=false,profile}={}){
 check(Number.isFinite(seconds)&&seconds>=0&&seconds<=86400,'Choose a duration between 0 and 86,400 seconds.')
 check(Array.isArray(videos)&&videos.length<=10000,'Select up to 10,000 approved recordings.')
 check(videos.every(v=>typeof v?.id==='string'&&v.id)&&new Set(videos.map(v=>v.id)).size===videos.length,'Choose distinct recording IDs.')
 const mandatory=videos.findIndex(v=>v.id===required)
 profile??=videos[0]?.profile
 const valid=v=>usable(v)&&v.profile===profile
 check(required===''||mandatory>=0&&valid(videos[mandatory]),'The required recording is unavailable. Review the selection.')
 const target=micros(seconds,false),reserved=mandatory<0?0:durationUs(videos[mandatory])
 check(reserved<=target,'The required recording is longer than the available time.')
 const available=target-reserved
 const groups=families(videos)
 if(rotate){
  groups.sort((a,b)=>a.aired-b.aired)
  for(const {items} of groups)items.sort((a,b)=>(videos[a].lastAiredAt||0)-(videos[b].lastAiredAt||0))
 }

 // Match the tick to the media first. If every cut is a multiple of the
 // same unit, the bitset can solve the plan exactly even with fractions.
 const lengths=videos.map(v=>valid(v)&&v.duration<=seconds?durationUs(v):0)
 const options=[]
 let divisor=0,count=0,single=-1,longestSingle=0
 for(const {items} of groups){
  if(items.includes(mandatory))continue
  const cuts=items.filter(i=>lengths[i]>0&&lengths[i]<=available)
  if(!cuts.length)continue
  for(const i of cuts){
   divisor=gcd(divisor,lengths[i])
   if(lengths[i]>longestSingle){single=i;longestSingle=lengths[i]}
  }
  options.push(cuts)
  count+=cuts.length
 }
 const fit=kernel??=loadFit()
 const exact=divisor&&Math.floor(available/divisor)<=fit.capacity()
 const unit=exact?divisor:[1,2,4,5,10,20,25,50,100,200,250,500,1000,2000,2500,5000,10000,20000,25000,50000,100000,200000,250000,500000,1000000]
  .find(n=>available<=n*fit.capacity())
 const cap=Math.floor(available/unit),parent=new Uint16Array(cap+1)
 fit.reset(cap)
 let best=0
 for(const items of options){
  if(best===cap)break
  for(const i of items){
   const duration=lengths[i]
   const weight=Math.ceil(duration/unit)
   if(weight>cap)continue
   const changes=fit.offer(weight)
   for(let j=0;j<2*changes;j+=2){
    const base=fit.bits[j]*32
    for(let word=fit.bits[j+1];word;word&=word-1){
     parent[base+31-Math.clz32(word&-word)]=i+1
    }
   }
  }
  best=fit.commit()
 }
 const chosen=new Set()
 let remaining=available
 for(let t=best;t>0;){
  const i=parent[t]-1
  check(i>=0&&!chosen.has(i),'Could not verify the proposed fit.')
  chosen.add(i)
  remaining-=lengths[i]
  t-=Math.ceil(lengths[i]/unit)
 }
 // A coarse tick can exclude a recording that exactly fits the real slack.
 // Keep the best feasible single item if the rounded solution is shorter.
 if(longestSingle>available-remaining){
  chosen.clear()
  chosen.add(single)
  remaining=available-longestSingle
 }
 // Revisit unused families once at microsecond precision. For example a
 // 300.001 s required item leaves room for 299.999 s, even with 5 ms ticks.
 let order=[]
 for(const items of options){
  let pick=items.find(i=>chosen.has(i))
  if(pick===undefined&&!exact&&remaining>0){
   let longest=0
   for(const i of items){
    const duration=lengths[i]
    if(duration>longest&&duration<=remaining){longest=duration;pick=i}
   }
   remaining-=longest
  }
  if(pick!==undefined)order.push(pick)
 }
 // A better fill can require replacing chosen shows, not just appending.
 // The bounded second pass applies to all operator pools (up to 200 cuts).
 if(!exact&&count>0&&count<=200&&remaining>=divisor){
  const indices=[]
  for(const [family,items] of options.entries()){
   for(const i of items){
    fit.candidate(indices.length,lengths[i],family)
    indices.push(i)
   }
  }
  const n=fit.improve(count,available-available%divisor,available-remaining)
  if(n){
   const improved=Array.from({length:n},(_,j)=>indices[fit.selection(j)])
   const gap=available-improved.reduce((sum,i)=>sum+lengths[i],0)
   check(gap>=0&&gap<remaining,'Could not verify the refined fit.')
   order=improved
   remaining=gap
  }
 }
 if(!rotate)order.sort((a,b)=>a-b)
 if(mandatory>=0)order.unshift(mandatory)
 const used=order.reduce((sum,i)=>sum+durationUs(videos[i]),0)
 check(used<=target&&used+remaining===target,'Could not verify the proposed duration.')
 return {ids:order.map(i=>videos[i].id),duration:used/1e6,remaining:remaining/1e6}
}

// A rotating show's first pass may be shorter on a day with another start
// nearby. Cap the occurrence only. The saved pool and budget stay unchanged.
export function cappedFit(fit,at,next){
 check(Number.isFinite(fit.seconds)&&fit.seconds>=0&&fit.seconds<=86400,'Review the saved fill duration.')
 return next===undefined?fit:{...fit,seconds:Math.min(fit.seconds,(next-at)/1000)}
}

// Restrict each new request to the operator's saved pool. Keep an unavailable
// cut in the identity graph so it still connects its source to any copies.
export function refitSchedule({pool,seconds,required},videos,isAvailable=()=>true,byId=new Map(videos.map(v=>[v.id,v]))){
 check(Array.isArray(pool)&&pool.length>0&&pool.length<=200,'Review the saved fill pool.')
 const records=[]
 for(const id of pool){
  const v=byId.get(id)
  if(!v)continue
  if(!usable(v)||v.profile!==videos[0]?.profile||!isAvailable(v))records.push({...v,quarantined:true})
  else records.push(v)
 }
 return fitSchedule(records,{seconds,required,rotate:true,profile:videos[0]?.profile})
}

// Forecast one full pass at each requested start. A session waits for a
// boundary, so even a clean draft is not a guarantee of actual air time.
export function previewWeek(programs,videos,now=Date.now(),isAvailable=()=>true){
 const byId=new Map(videos.map(v=>[v.id,v])),lengths=new Map(),availability=new Map()
 function available(v){
  if(!availability.has(v))availability.set(v,isAvailable(v))
  return availability.get(v)
 }
 const starts=blockStarts(programs,now,now+week)
 let following=0
 const rows=starts.map(({program,at})=>{
  const {id,name,ids}=program
  while(following<starts.length&&starts[following].at<=at)following++
  const next=starts[following]?.at??starts[0].at+week
  let fit
  if(program.fit){
   try{fit=cappedFit(program.fit,at,next)}catch{}
  }
  if(!lengths.has(program))lengths.set(program,new Map())
  const spans=lengths.get(program)
  if(!spans.has(fit?.seconds)){
   let duration=0
   if(program.fit){
    // Snapshot only. Future airings and file changes can alter the next fill.
    if(fit)try{duration=durationUs(refitSchedule(fit,videos,available,byId))}catch{}
   }else{
    for(const key of ids){
     const v=byId.get(key)
     if(!usable(v)||v.profile!==videos[0]?.profile||!available(v)){duration=0;break}
     duration+=durationUs(v)
    }
   }
   spans.set(fit?.seconds,Math.ceil(duration/1000))
  }
  const span=spans.get(fit?.seconds)
  return {id,name,at,end:at+span,conflict:false,missing:!span}
 })
 // Include spillover from before the preview and the first start after it.
 // A long earlier block can still overlap a non-adjacent start.
 let latest=rows.reduce((end,row)=>Math.max(end,row.end-week),-Infinity)
 for(const [i,row] of rows.entries()){
  const next=rows[i+1]?.at??rows[0].at+week
  row.conflict=row.at<latest||row.end>next||row.at===next||row.at===rows[i-1]?.at
  latest=Math.max(latest,row.end)
 }
 return rows
}
