import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'

export const retryDelay = failures => Math.min(30000,2000 * 1.5 ** (failures-1))
export const playlist = dir => ['-re','-stream_loop','-1','-f','concat','-safe','1','-i',dir+'/queue.txt']
export const copy = ['-map','0:v:0','-map','0:a:0','-c','copy']
export const quiet = ['-hide_banner','-loglevel','error','-nostdin']

// Each output owns its timer and process. Only public counters enter API state.
export function supervise(output,dir,relay,note,remove,onFailed){
 const job={name:output.name,frame:0,fps:0,updated:0,retries:0,failures:0,nextRetry:0,lastError:''}
 let proc,timer,watch,stopped=false,reason
 function start(){
  Object.assign(job,{status:'starting',started:Date.now(),outputUs:0,frame:0,updated:0,fps:0,nextRetry:0})
  reason=''
  const input=relay?['-analyzeduration','500000','-f','flv','-i','pipe:0']:playlist(dir)
  const target=output.url?['-f','flv',output.url]:['-f','null','-']
  proc=spawn('ffmpeg',[...quiet,'-progress','pipe:1',...input,...copy,...target],{stdio:[relay?'pipe':'ignore','pipe','ignore']})
  const child=proc
  const detach=relay?.subscribe(child)
  child.on('error',()=>{reason='Could not launch FFmpeg'})
  createInterface({input:child.stdout}).on('line',line=>{
   if(stopped)return
   const [key,value]=line.split('=')
   if(key==='fps')job.fps=Number(value)
   // Some FFmpeg builds omit video counters for stream copy. Once real
   // frame counts are available, audio timestamps must not mask a video stall.
   const n=Number(value)
   if(!Number.isFinite(n))return
   if(key==='frame'&&n>job.frame)job.frame=n
   else if(key==='out_time_us'&&!job.frame&&n>job.outputUs)job.outputUs=n
   else return
   if(!job.updated&&job.retries){note('Output progress resumed.');job.lastError=''}
   job.updated=Date.now();job.status='running'
   if(job.updated-job.started>60000)job.failures=0
  })
  watch=setInterval(()=>{
   if(Date.now()-(job.updated||job.started)>(job.updated?10000:20000)){
    reason='Frame progress stalled';child.kill('SIGKILL')
   }
  },1000)
  child.once('close',code=>{
   clearInterval(watch);detach?.();proc=null
   if(stopped){remove(job);return}
   job.lastError=reason||'Publisher exited ('+(code??'signal')+')'
   if(++job.failures>15||!output.url&&!relay){
    job.status='failed';onFailed?.();note('Failed. Stop and check settings.','error');return
   }
   const delay=Math.round(retryDelay(job.failures))
   job.status='retrying';job.nextRetry=Date.now()+delay;job.retries++
   note(job.lastError+' • retry in '+Math.ceil(delay/1000)+'s','warning')
   timer=setTimeout(start,delay)
  })
 }
 Object.defineProperty(job,'stop',{value(){
  if(stopped)return
  stopped=true;job.status='stopping';clearTimeout(timer);clearInterval(watch)
  if(!proc)return remove(job)
  proc.kill('SIGTERM')
  setTimeout(()=>proc?.kill('SIGKILL'),2500).unref()
 }})
 start()
 return job
}
