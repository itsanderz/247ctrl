// Defaults for real-time tests. A shorter explicit duration is useful when
// rehearsing the harness itself. All deadlines use the monotonic start time.
import assert from 'node:assert/strict'
import {createServer} from 'node:net'
import {once} from 'node:events'

const usage='Usage: node scripts/benchmark-playout.mjs [--archive [--recovery] | --stress [--slow-disk] [--slow-reader] | --stall-dashboard | --endurance [--switch-faults | --certify]] [--trace-packets] [--seconds N | --minutes N | --hours N]'
const scales=new Map([['--seconds',1],['--minutes',60],['--hours',3600]])

export function playoutPlan(args){
 const flags=new Set()
 let duration
 for(let i=0;i<args.length;i++){
  const arg=args[i]
  if(scales.has(arg)){
   const value=args[++i]
   assert(duration===undefined&&/^\d+$/.test(value),usage)
   duration=Number(value)*scales.get(arg)
  }else{
   assert(['--stress','--slow-disk','--slow-reader','--trace-packets','--stall-dashboard','--endurance','--archive','--recovery','--switch-faults','--certify'].includes(arg)&&!flags.has(arg),usage)
   flags.add(arg)
  }
 }
 const stress=flags.has('--stress'),endurance=flags.has('--endurance'),timed=stress||endurance
 const archive=timed||flags.has('--archive'),recovery=timed||flags.has('--recovery')
 const slowDisk=flags.has('--slow-disk'),slowReader=flags.has('--slow-reader')
 assert(!(stress&&endurance)&&(!recovery||archive)&&(!(slowDisk||slowReader)||stress),usage)
 const seconds=duration??(stress?1800:endurance?172800:120)
 assert(Number.isSafeInteger(seconds*1000)&&seconds>=(timed?150:6),usage+' (minimum 150 seconds for stress or soak, otherwise 6)')
 const stallDashboard=flags.has('--stall-dashboard')
 const switchFaults=flags.has('--switch-faults'),certify=flags.has('--certify')
 assert(!switchFaults||endurance,usage)
 assert(!certify||endurance&&!switchFaults&&seconds>=172800,usage+' (certification requires at least 48 hours without fault injection)')
 const tracePackets=flags.has('--trace-packets')||certify||switchFaults
 assert(!stallDashboard||!archive&&seconds>=15,usage)
 const mode=certify?'certification':switchFaults?'switch-faults':stress?'stress':endurance?'soak':stallDashboard?'dashboard-fault':'benchmark'
 return {stress,endurance,timed,archive,recovery,seconds,slowDisk,slowReader,stallDashboard,tracePackets,switchFaults,certify,mode}
}

// The OS releases this local lease even if a runner crashes. It coordinates
// updated runners only. Older benchmarks and unrelated host work are invisible.
export async function reserveBenchmark(port=32471){
 const lease=createServer(socket=>socket.destroy())
 try{
  lease.listen({host:'127.0.0.1',port,exclusive:true})
  await once(lease,'listening')
 }catch(error){
  if(error.code==='EADDRINUSE')throw Error('Another playback benchmark or service holds loopback port '+port+'. Run these trials separately.')
  throw error
 }
 return lease
}

export function* recoveryCycles({stress,seconds},start){
 const duration=seconds*1000
 const interval=stress?600000:3600000
 for(let cycle=0;duration-cycle>=150000;cycle+=interval){
  const pause=start+(stress?Math.min(cycle+500000,duration-100000):cycle+60000)
  yield {pause,idleMs:70000,finish:pause+(stress?100000:80000)}
 }
}
