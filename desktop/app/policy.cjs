function safeToStop(s){
 return s?.mode==='idle'&&Array.isArray(s.jobs)&&s.jobs.length===0&&!s.armed&&!s.importing&&!s.standby&&!s.busy&&!s.preparing
}
function classify(s){
 if(s?.app!=='247')return 'conflict'
 return s.ready?'ready':'missing'
}
// libuv reads its setting when the process first uses the pool. Supply it
// only to the playback child, before Electron loads any of its modules.
function playbackPool(env,platform=process.platform,cpus=require('node:os').availableParallelism()){
 if(platform!=='win32'||cpus<8||Object.keys(env).some(k=>k.toUpperCase()==='UV_THREADPOOL_SIZE'))return {}
 return {UV_THREADPOOL_SIZE:'8'}
}
// The desktop owns just one utility process. Losing a heartbeat alone
// doesn't mean its media thread has stopped. Require a full minute of
// consecutive, near-idle samples from the same process as well. Chromium
// maintenance threads can use fractions of a millisecond even when JS is
// frozen. Allow at most 2 ms of CPU in the entire minute, never per tick.
function serviceWatch(){
 let last,start,armed=false
 return {
  heartbeat(automatic){armed=automatic===true;last=start=null},
  stalled(metric,now){
   const cpu=metric?.cpu?.cumulativeCPUUsage,created=metric?.creationTime
   if(!armed||!Number.isFinite(cpu)||cpu<=0||!Number.isFinite(created)||!Number.isFinite(now)){
    last=start=null;return false
   }
   const step=now-last?.now
   if(!last||last.created!==created||cpu<last.cpu||step<=0||step>8000||cpu-start.cpu>0.002)start={now,cpu}
   last={now,cpu,created}
   if(now-start.now<60000)return false
   armed=false
   return true
  }
 }
}
module.exports={safeToStop,classify,playbackPool,serviceWatch}
