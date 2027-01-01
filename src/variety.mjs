import {recordingKey} from './playout.mjs'

const day=86400e6, samples=96

// Each pass plays every selected entry, starting at a different position.
// Score seven daily visits at each quarter hour after a fresh start. Index
// just the original pass so trying another shift never copies the library.
export function varietyPlan(list){
 const n=list.length,ends=new Float64Array(n+1)
 for(let i=0;i<n;i++){
  ends[i+1]=ends[i]+Math.round(list[i].duration*1e6)
  if(!(ends[i+1]>ends[i]&&Number.isSafeInteger(ends[i+1])))return {items:list}
 }
 if(!n)return {items:list}
 const length=ends[n]
 function visit(t,step){
  const pass=Math.floor(t/length)%7
  const offset=(ends[pass*step%n]+t%length)%length
  let lo=0,hi=n
  while(lo<hi){
   const mid=Math.floor((lo+hi)/2)
   if(ends[mid+1]<=offset)lo=mid+1
   else hi=mid
  }
  return list[lo]
 }
 function week(slot,step){
  return Array.from({length:7},(_,d)=>visit(d*day+slot*day/samples,step))
 }
 const score=step=>Array.from({length:samples},(_,i)=>new Set(week(i,step).map(recordingKey)).size)
 const sum=counts=>counts.reduce((a,b)=>a+b,0)
 const base=score(0)
 let best=base,shift=0
 // Keep at least half a pass between occurrences of an entry, including
 // the wrap from pass seven to one. Bound the search on large libraries.
 const steps=new Set()
 for(let i=1;i<=12;i++){
  steps.add(i)
  steps.add(Math.floor(n*i/24))
 }
 for(const step of steps){
  if(sum(best)===samples*7||length>=7*day)break
  const last=6*step%n
  if(!step||step>Math.floor(n/2)||last&&last<Math.max(2,Math.floor(n/2)))continue
  let repeat=false
  for(let i=0;i<7;i++){
   const end=(i*step+n-1)%n,start=(i+1)%7*step%n
   if(recordingKey(list[end])===recordingKey(list[start]))repeat=true
  }
  if(repeat)continue
  const counts=score(step)
  if(sum(counts)>sum(best)&&counts.every((count,i)=>count>=base[i])){
   best=counts
   shift=step
  }
 }
 const items=shift?Array.from({length:7*n},(_,i)=>list[(i+Math.floor(i/n)*shift)%n]):list
 // Show the smallest gain, so the example doesn't cherry-pick a good slot.
 let slot=0
 for(let i=1;i<samples;i++)if(best[i]-base[i]<best[slot]-base[slot])slot=i
 const row=(counts,step)=>({
  total:sum(counts),distinct:counts[slot],titles:week(slot,step).map(v=>v.name)
 })
 return {items,variety:{samples,minutes:slot*1440/samples,passes:shift?7:1,
  playlist:row(base,0),proposed:row(best,shift)}}
}
