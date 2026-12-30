import {trimPlan,cut,incidents,outbox} from './studio.mjs'
import {audit,identity,journal,verifyMedia} from './reliability.mjs'
import {intake,prefetch} from './intake.mjs'
import {configureOBS} from './obs.mjs'
import {assistant} from './assistant.mjs'
import {vodId,download} from './twitch.js'
import {prepare,inspect} from './prepare.mjs'
import {symptoms} from './continuity.mjs'
import {caller} from './links.mjs'
import {supervise,verify,dueReceiver} from './supervisor.js'
import {createRelay} from './relay.js'
import http from 'node:http'
import fs from 'node:fs'
import {spawn,execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {pipeline} from 'node:stream/promises'
import {Transform} from 'node:stream'
import {createHmac,randomUUID,createHash,timingSafeEqual} from 'node:crypto'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
process.umask(0o077)
const port=Number(process.env.PORT||3247), bind=process.env.BIND||'127.0.0.1', hosted=process.env.SITE_ONLY==='1'
const origin=process.env.PUBLIC_ORIGIN||''
const verifier=process.env.ADMIN_DIGEST||''
const webhook=hosted?'':process.env.ALERT_WEBHOOK_URL
delete process.env.ALERT_WEBHOOK_URL
const alerts=[]
let observeIncidents
function notify(key,resolved){
 const content='247ctrl · '+key+(resolved?' recovered.':' needs attention. Check Mission Control.')
 alerts.unshift({id:randomUUID(),content})
 alerts.length=Math.min(12,alerts.length)
 note(content,resolved?'info':'warning')
 delivery?.push(content)
}
const resume=process.env.RESUME_BROADCAST==='1'
if(origin||verifier){
 if(hosted||bind!=='127.0.0.1'||!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin)||!/^[a-f0-9]{64}$/.test(verifier))throw Error('Invalid private dashboard configuration')
}
function authorized(header=''){
 if(!/^Basic [A-Za-z0-9+/=]{1,256}$/.test(header))return false
 const digest=createHash('sha256').update(Buffer.from(header.slice(6),'base64')).digest()
 return timingSafeEqual(digest,Buffer.from(verifier,'hex'))
}
const dir=process.env.DATA_DIR||'data'
fs.mkdirSync(dir,{recursive:true})
const file=dir+'/state.json',run=promisify(execFile)
const state=!hosted&&fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{videos:[],outputs:[]}
const save=()=>{fs.writeFileSync(file+'.tmp',JSON.stringify(state),{flush:true});fs.renameSync(file+'.tmp',file)}
let jobs=[],events=[],busy=false
const installed=tool=>process.env.PATH.split(':').some(d=>{
 try{fs.accessSync(d+'/'+tool,fs.constants.X_OK);return true}catch{return false}
})
const tools=['ffmpeg','ffprobe'].every(installed),twitch=installed('yt-dlp')
const logFile=dir+'/activity.json'
let logSaved=true
if(!hosted&&fs.existsSync(logFile)){
 try{events=JSON.parse(fs.readFileSync(logFile)).slice(0,200).filter(e=>Number.isFinite(e?.at)&&typeof e.message==='string')}catch{logSaved=false}
}
function note(message,level='info'){
 events.unshift({message,level,at:Date.now()})
 events.length=Math.min(events.length,200)
 try{
  fs.writeFileSync(logFile+'.tmp',JSON.stringify(events))
  fs.renameSync(logFile+'.tmp',logFile)
  logSaved=true
 }catch{logSaved=false}
}
const delivery=webhook?outbox(dir,webhook,note):null
if(delivery)setInterval(delivery.tick,1000).unref()
let closing=false
function forgetPlan(){
 if(!state.switchPlan||closing)return
 delete state.switchPlan
 try{save()}catch{note('Could not clear switch on disk. Check storage.','error')}
}
const feedbackFile=dir+'/feedback.jsonl'
let receipts=[]
function link(key){
 try{const u=new URL(process.env[key]);if(u.protocol==='https:'&&!u.username&&!u.password)return u.href}catch{}
 return ''
}
function check(cond,msg){if(!cond)throw new Error(msg)}
let relay
const receiptsLog=hosted?null:journal(dir)

function sampleReceiver(job){
 const began=performance.now()
 const slot=jobs.indexOf(job)+1
 verify(job,ok=>{
  const at=Date.now()
  if(!receiptsLog.append({slot,at,elapsedMs:Math.round(performance.now()-began),confirmed:ok,issues:job.issues}))
   note('Receiver history could not be saved. Check free space.','warning')
  const key=[ok,...job.issues].join()
  if(job.lastVerified!==key&&job.issues.length)note('Destination '+slot+' • Sample detected '+job.issues.join(', ')+'.','warning')
  if(job.lastVerified!==key&&!job.issues.length)note('Destination '+slot+(ok?' • Receiver audio and video sampled.':' • Receiver unconfirmed. Check the platform preview.'),ok?'info':'warning')
  job.lastVerified=key
 })
}
function releaseIfFailed(){
 if(relay&&jobs.every(j=>j.status==='failed')){
  relay.stop();relay=null;note('All publishers failed. Live and backup readers stopped.','error')
 }
}
const uploads=intake(dir)
if(!hosted){
 const sweep=()=>{
  if(!busy)try{uploads.expire()}catch{note('Could not clear expired upload. Check storage permissions.','warning')}
 }
 sweep()
 setInterval(sweep,3600000).unref()
}
let uncache
function stop(){
 forgetPlan()
 observeIncidents=null
 standby=null
 uncache?.()
 if(jobs.length)note('Stop requested.')
 relay?.stop();relay=null
 for(const j of [...jobs])j.stop()
}
function validURL(value){
 if(caller(value))return true
 if(typeof value!=='string'||!/^(rtmp|rtmps):\/\/[^\s/]+\/\S+$/.test(value))return false
 try{return Boolean(new URL(value).hostname)}catch{return false}
}
let importing=null,controller
async function digestFile(path,signal){
 const hash=createHash('sha256')
 for await(const chunk of fs.createReadStream(path,{signal}))hash.update(chunk)
 return hash.digest('hex')
}
async function optimize(id,name,path,preset){
 const prepared=path+'.ready'
 controller=new AbortController()
 importing={phase:'Optimizing',bytes:fs.statSync(path).size,preset}
 try{
  const result=await prepare(path,prepared,preset,controller.signal)
  const digest=await digestFile(prepared,controller.signal)
  fs.renameSync(prepared,path)
  await register(id,name,path,null,digest)
  note('Prepared '+result.width+'×'+result.height+' · '+Math.round(result.before/1e6)+' MB → '+Math.round(result.after/1e6)+' MB')
 }catch(e){
  note(controller.signal.aborted?'Optimization cancelled':e.code?'Conversion failed. Check FFmpeg and free space.':e.message,'warning')
  fs.rmSync(path,{force:true})
 }finally{
  fs.rmSync(prepared,{force:true});controller=null;importing=null;busy=false
 }
}
async function register(id,name,path,twitchId,digest){
      const size=fs.statSync(path).size
      check(size>0&&size<=100e9,'Use a video up to 100 GB.')
      // Identical uploads share disk blocks but remain independently removable.
      const prior=digest&&state.videos.find(v=>!v.quarantined&&v.digest===digest&&v.size===size)
      let reusable=false
      if(prior){
       try{reusable=(await verifyMedia(dir,prior)).status==='verified'}catch{}
       if(!reusable){prior.quarantined=true;save();note('A stored copy failed verification. Check the library before starting.','warning')}
      }
      if(reusable){
        const link=path+'.link'
        try{fs.linkSync(dir+'/'+prior.id+'.mp4',link);fs.renameSync(link,path)}
        catch{fs.rmSync(link,{force:true})}
      }
      const {stdout}=await run('ffprobe',['-v','error','-protocol_whitelist','file','-f','mov','-show_streams','-show_format','-of','json',path],{timeout:30000})
      const {streams,format}=JSON.parse(stdout),v=streams.find(s=>s.codec_type==='video'),a=streams.find(s=>s.codec_type==='audio')
      check(v?.codec_name==='h264'&&a?.codec_name==='aac'&&Number(format.duration)>0,'Use H.264 video with AAC audio.')
      check(['yuv420p','yuvj420p'].includes(v.pix_fmt)&&!v.disposition?.attached_pic&&a.profile==='LC'&&[1,2].includes(a.channels)&&['44100','48000'].includes(a.sample_rate),'Use 8-bit 4:2:0 video and mono or stereo AAC-LC at 44.1 or 48 kHz.')
      check(streams.length===2&&streams[0]===v,'Use exactly one video track followed by one audio track.')
      const profile=[v.width,v.height,v.avg_frame_rate,v.time_base,a.sample_rate,a.channels].join('/')
      check(!state.videos.length||state.videos[0].profile===profile,'Match the first clip’s resolution, frame rate, time base and audio settings.')
      state.videos.push({id,name,size,profile,digest,frames:Number(v.nb_frames)||null,duration:+format.duration,...(twitchId?{twitchId}:{})})
      try{save()}catch(e){state.videos.pop();throw e}
      note('Recording added.')
}
async function importTwitch(twitchId,limit=100e9){
 const id=randomUUID(),path=dir+'/'+id+'.mp4'
 busy=true
 controller=new AbortController()
 importing={twitchId,bytes:0,phase:'Downloading'}
 try{
  await download(twitchId,path,importing,controller.signal,limit)
  importing.phase='Checking'
  await register(id,'Twitch VOD '+twitchId,path,twitchId,await digestFile(path,controller.signal))
 }catch(e){
  note(e.code?'Could not validate or save Twitch video.':e.message,'warning')
  fs.rmSync(path,{force:true})
 }finally{busy=false;importing=null;controller=null}
}
const files={'/':'index.html','/dashboard':'dashboard.html','/style.css':'style.css','/app.js':'app.js','/dashboard.js':'dashboard.js','/dusk.png':'dusk.png','/geist.woff2':'geist.woff2','/geist-mono.woff2':'geist-mono.woff2','/mark.svg':'mark.svg'}
function sendFile(res,path,req){
 const size=fs.statSync(path).size
 res.setHeader('Content-Type',({html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',png:'image/png',svg:'image/svg+xml',woff2:'font/woff2',mp4:'video/mp4'})[path.split('.').pop()]||'text/plain')
 let start=0,end=size-1
 if(req){
  res.setHeader('Accept-Ranges','bytes')
  const range=req.headers.range
  if(range){
   const match=/^bytes=(\d*)-(\d*)$/.exec(range)
   if(match){
    start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]))
    if(match[1]&&match[2])end=Math.min(end,Number(match[2]))
   }
   if(!match||start>end||!Number.isSafeInteger(start)){
    res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()
   }
   res.statusCode=206
   res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)
  }
 }
 res.setHeader('Content-Length',end-start+1)
 if(req?.method==='HEAD'||!size)return res.end()
 void pipeline(fs.createReadStream(path,{start,end}),res).catch(()=>res.destroy())
}
let testing=false,standby=null
let currentQueue='',editable=false,runId=''
const ids=list=>JSON.stringify(list.map(v=>v.id))
function queueFile(list){
 return list.map(v=>{
  check(!v.quarantined,'A recording failed verification. Remove or restore it and check the library.')
  try{identity(dir,v)}catch{throw Error('A recording is missing or has changed. Check the library.')}
  return "file '"+v.id+".mp4'"
 }).join('\n')+'\n'
}
function canUpdate(){
 return !!(editable&&relay&&!standby&&jobs.length&&!relay.state.pending&&currentQueue!==ids(state.videos))
}
function updateQueue(d,restore=false){
 check(!busy&&(restore||canUpdate())&&d.review===review(),'Queue changed or unavailable. Review it again.')
 const when=d.when??'now'
 check(['now','end','time'].includes(when),'Choose when to apply the queue.')
 if(when==='time'&&pilot.enabled()&&state.pilot?.recipe?.creator)throw Error('Encore may stop when you go live. Choose Now or After this clip.')
 if(when==='time'&&!restore)check(Number.isSafeInteger(d.at)&&d.at>Date.now()&&d.at<=Date.now()+7*86400000,'Choose a future time within seven days.')
 const list=state.videos.slice(),key=ids(list),path=dir+'/next-'+randomUUID()+'.txt'
 fs.writeFileSync(path,queueFile(list),{flag:'wx'})
 try{
  const persistent=when==='time'&&(pilot.enabled()||resume&&!testing)
  if(persistent&&!restore){
   state.switchPlan={before:JSON.parse(currentQueue),after:key,at:d.at,test:testing,auto:pilot.enabled()}
   save()
  }
  relay.replace(path,()=>{
   check(key===ids(state.videos)&&!busy,'Queue changed during preparation.')
   queueFile(list)
   fs.renameSync(path,dir+'/queue.txt')
  },(ok,cancelled)=>{
   forgetPlan()
   if(closing)return
   if(!ok){
    try{fs.rmSync(path,{force:true})}catch{}
    if(cancelled)return note('Planned queue change cancelled.')
    note('Queue switch cancelled. Check matching encoders and keyframe spacing.','warning')
    return
   }
   currentQueue=key
   uncache?.()
   if(process.env.READ_AHEAD!=='0')uncache=prefetch(dir,list,()=>jobs.length>0)
   note('Updated the playing queue.')
  },{when,at:d.at,clips:list,persistent,restore})
 }catch(e){if(!restore)forgetPlan();fs.rmSync(path,{force:true});throw e}
}
// Keep credentials, labels and untrusted free text outside the assistant boundary.
function diagnostics(){
 const now=Date.now()
 const age=at=>at?Math.max(0,now-at):null
 const elapsed=state.videos.reduce((sum,v)=>sum+v.duration,0)
 const bytes=state.videos.reduce((sum,v)=>sum+v.size,0)
 const freeBytes=diskFree()
 const mode=!jobs.length?'idle':testing?'test':'broadcast'
 const source=relay?.state
 const recent=events.slice(0,20).map(({at,level,message})=>{
  let event='other'
  if(message==='Source • live')event='live'
  else if(message==='Source • playlist')event='playlist'
  else if(message.includes('retry in '))event=message.includes('stalled')?'stall':'retry'
  else if(message.endsWith('Output progress resumed.'))event='recovered'
  else if(message.startsWith('Started '))event='start'
  else if(message==='Stop requested.')event='stop'
  else if(message.startsWith('Resumed after'))event='restart'
  else if(message.includes('Twitch')||message.includes('VOD'))event='import'
  else if(level==='error')event='failure'
  else if(level==='warning')event='warning'
  else if(message==='Recording added.'||message==='Repeat added to queue.')event='queue'
  return {ageMs:age(at),event,slot:Number(message.match(/^(?:Started )?destination ([1-5])\b/)?.[1])||null}
 })
 return {app:'247',schema:1,ready:tools,twitch,mode,importing:!!importing,logSaved,
  queued:state.videos.length,configured:state.outputs.length,freeBytes,playlistBytes:bytes,durationSeconds:elapsed,
  quality:source?.quality,liveConfigured:!!state.live,source:source?.source||(!jobs.length?'idle':state.live?'waiting':'playlist'),
  live:source?.live||'inactive',switches:source?.switches||0,sourceAgeMs:age(source?.changed),
  outputs:jobs.map(j=>({status:j.status,frame:j.frame||null,outputUs:j.outputUs||null,
   missed:j.missed||0,awaitingReceiver:!!j.awaitingReceiver,issues:j.issues,peakDriftMs:j.peakDriftMs,delivery:j.delivery,checkedAgeMs:age(j.checked),degraded:!!j.degraded,rate:j.rate,fps:j.fps||null,progressAgeMs:age(j.updated),retries:j.retries,retryInMs:j.nextRetry?Math.max(0,j.nextRetry-now):null})),
  recent}
}
// Bind the dashboard review to this process and the exact private routing configuration.
const reviewKey=randomUUID()
function review(){
 return createHmac('sha256',reviewKey).update(JSON.stringify([snapshot(),state.outputs,resume,runId,currentQueue])).digest('hex')
}
function diskFree(){
 try{const disk=fs.statfsSync(dir);return disk.bavail*disk.bsize}catch{return null}
}
async function rehearsal(){
 const tmp=fs.mkdtempSync(dir+'/.sample-')
 try{
  const file=tmp+'/sample.mp4'
  const ff=(...args)=>run('ffmpeg',['-nostdin','-hide_banner','-nostats',...args],{timeout:15000,killSignal:'SIGKILL'})
  await ff('-f','lavfi','-i','testsrc2=s=480x270:r=24','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','3','-c:v','libx264','-preset','ultrafast','-threads','2','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',file)
  const {stdout,stderr}=await ff('-stream_loop','1','-i',file,'-map','0:v','-map','0:a','-af','volumedetect','-progress','pipe:1','-f','null','-')
  const frames=Number([...stdout.matchAll(/^frame=(\d+)/gm)].at(-1)?.[1])
  const peak=Number(stderr.match(/max_volume: (-?[\d.]+) dB/)?.[1])
  check(frames>=144&&peak>-60,'Could not verify the sample picture and audio.')
  return {frames,clip:fs.readFileSync(file,'base64')}
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
function snapshot(){
 return JSON.stringify([state.videos.map(v=>v.id),state.outputs.map(o=>o.id),state.live,state.qualityPolicy])
}
function promotionReady(){
 const r=relay?.state
 return Boolean(standby&&jobs.length===(standby.active||1)&&testing===!standby.active&&
  jobs.every(j=>j.status==='running'&&!j.degraded&&Date.now()-j.updated<2500)&&r?.backup==='ready'&&
  (r.source==='playlist'||r.source==='live'&&r.live==='healthy'&&!r.quality?.holding)&&
  !pilot.enabled()&&standby.snapshot===snapshot())
}
function promote(d){
 check(d.confirm===true&&standby&&d.session===standby.session,'Confirm this standby session first.')
 check(promotionReady(),'Standby is not ready or the queue changed. Check the source and restart standby.')
 if(resume){state.broadcast=true;save()}
 const {active,expected}=standby
 standby=null;testing=false;observeIncidents??=incidents(notify)
 if(!active){
  const rehearsal=jobs[0]
  jobs=[]
  rehearsal.stop()
 }
 publish(false,expected,state.outputs.slice(active))
 note('Standby promoted. Check receiver playback.')
}
function broadcast(test,playlist=state.videos,scheduled=false,warm=false,subset=null){
    let active=0
    if(subset!==null){
     check(!resume&&!test&&!scheduled&&!warm&&Array.isArray(subset)&&subset.length>0&&subset.length<state.outputs.length&&subset.every((id,i)=>id===state.outputs[i].id),'Choose the first configured outputs in order and disable automatic resume.')
     active=subset.length
    }
    check(!warm||test&&!scheduled&&state.outputs.length,'Standby requires a manual local test and a configured output.')
    check(tools&&state.videos.length,'Install FFmpeg and add a clip first.')
    check(test||state.outputs.length,'Add an output first.')
    const plan=state.switchPlan
    if(plan&&plan.at>Date.now()){
     check(plan.auto===scheduled&&plan.test===test&&plan.after===ids(playlist)&&process.env.SHARED_READER!=='0','Scheduled playlist changed. Stop and review the queue.')
     playlist=plan.before.map(id=>state.videos.find(v=>v.id===id))
     check(playlist.length&&playlist.every(Boolean),'Check the scheduled recordings.')
    }else forgetPlan()
    fs.writeFileSync(dir+'/queue.txt',queueFile(playlist))
    currentQueue=ids(playlist);runId=randomUUID()
    const recipe=state.pilot?.recipe
    editable=!active&&!warm&&(!scheduled||!!recipe?.continuous&&recipe.order==='playlist'&&!recipe.limit)
    if(resume&&!test&&!scheduled){state.broadcast=true;save()}
    testing=test
    observeIncidents=test?null:incidents(notify)
    const [, ,num,den]=playlist[0]?.profile?.split('/')||[]
    const expected=Number(num)/Number(den)
    if(active||warm||state.live||process.env.SHARED_READER==='1'||editable&&process.env.SHARED_READER!=='0')relay=createRelay(dir,state.live,note,state.qualityPolicy,expected,playlist,test&&!scheduled&&!warm)
    if(state.switchPlan){
     try{updateQueue({when:'time',at:plan.at,review:review()},true)}
     catch(e){relay.stop();relay=null;throw e}
     note('Restored scheduled switch.')
    }
    standby=warm||active?{active,session:randomUUID(),snapshot:snapshot(),expected}:null
    publish(test,expected,active?state.outputs.slice(0,active):state.outputs)
    uncache?.()
    if(process.env.READ_AHEAD!=='0')uncache=prefetch(dir,playlist,()=>jobs.length>0)
}
function publish(test,expected,outputs){
    for(const o of test?[{name:'Local test'}]:outputs){
      const label=test?'local test':'destination '+(jobs.length+1)
      jobs.push(supervise(o,dir,relay,(message,level)=>note(label+' • '+message,level),j=>{jobs=jobs.filter(x=>x!==j)},releaseIfFailed,expected))
      note('Started '+label)
    }
}
let pilot,interval
if(!hosted){
 const {autopilot,discoverer}=await import('./workflow.mjs')
 const {TWITCH_CLIENT_ID:id,TWITCH_CLIENT_SECRET:secret}=process.env
 delete process.env.TWITCH_CLIENT_SECRET
 const twitchAPI=id&&secret?discoverer(id,secret):null
 pilot=autopilot({state,save,note,stop,cancel:()=>controller?.abort(),play:(test,list)=>broadcast(test,list,true),
  inspect:()=>({busy,running:!!jobs.length,ready:tools,get free(){return diagnostics().freeBytes}}),
  watch:twitchAPI?login=>twitchAPI(login,true):null,discover:twitch?twitchAPI:null,ingest:id=>importTwitch(id,10e9)})
}
const nativeCodex=!hosted&&!origin&&bind==='127.0.0.1'&&process.env.OPEN_247==='1'&&installed('codex')
let connecting=false
const handleAssistant=hosted?null:assistant(dir,diagnostics,nativeCodex)
const renderSite=origin?null:(await import('./site.mjs')).site(hosted)
const server=http.createServer(async(req,res)=>{
 const url=req.url.split('?')[0],post=req.method==='POST'
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'self'; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
 const json=(o,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(o))}
 try{
  if(origin&&req.headers.host!==new URL(origin).host)return json({},403)
  if(!origin&&!hosted&&!['localhost','127.0.0.1'].some(h=>req.headers.host===h+':'+port))return json({},403)
  if(/^Bearer /i.test(req.headers.authorization||'')&&url!=='/mcp')return json({},403)
  if(url==='/api/connect-codex'){
   if(!nativeCodex||!post||req.headers.origin!=='http://'+req.headers.host||req.headers['x-247']!=='1'||req.headers.authorization||connecting)return json({},403)
   connecting=true
   try{
    const {stdout}=await run(process.execPath,['mcp.mjs','--codex'],{timeout:12000})
    return json({existing:stdout.includes('already registered')})
   }catch{return json({error:'Could not register Codex.'},503)}
   finally{connecting=false}
  }
  if(handleAssistant&&(url==='/mcp'||url==='/api/assistants'||url.startsWith('/oauth/')||url.startsWith('/.well-known/oauth-'))){
    try{return await handleAssistant(req,res,json,origin||'http://'+req.headers.host,url,!origin||authorized(req.headers.authorization))}
    catch{return json({error:'invalid_request'},400)}
  }
  if(origin){
    if(url==='/_ready'&&req.method==='GET')return json({ready:tools},tools?200:503)
    if(!authorized(req.headers.authorization)){
      res.setHeader('WWW-Authenticate','Basic realm="247"')
      return json({},401)
    }
    if(url==='/'){res.writeHead(302,{Location:'/dashboard'});return res.end()}
  }
  if(post&&(req.headers['x-247']!=='1'||(!hosted&&req.headers.origin&&req.headers.origin!==(origin||'http://'+req.headers.host))))return json({},403)
  if(!hosted||!process.env.SITE_URL||url.startsWith('/api/'))res.setHeader('X-Robots-Tag','noindex, nofollow')
  if(['GET','HEAD'].includes(req.method)&&renderSite?.(req,res,url))return
  if(!post&&!origin&&['/channel.js','/signal.svg','/agents.js','/countdown.js','/creator.css'].includes(url))return sendFile(res,'public'+url)
  if(!hosted&&url==='/api/join')return json({},404)
  if(!hosted&&!post&&url==='/api/workflow')return json(pilot.view())
  if(!hosted&&!post&&['/launch.js','/intake.js','/workflow.js','/workflow.css'].includes(url))return sendFile(res,'public'+url)
  if(!post&&!origin&&url==='/docs.md')return sendFile(res,'docs/guide.md')
  if(!post&&!origin&&['/docs','/docs/','/docs.css','/docs.js','/dashboard-preview.png'].includes(url)){
    return sendFile(res,url==='/docs'||url==='/docs/'?'public/docs.html':'public'+url)
  }
  if(!post&&!origin&&url==='/deploy'){
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src https:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    res.setHeader('Referrer-Policy','no-referrer')
    return sendFile(res,'deploy/index.html')
  }
  if(!post&&!origin&&['/deploy.js','/deploy.css','/payload.js'].includes(url))return sendFile(res,'deploy'+url)
  if(!post&&Object.hasOwn(files,url)&&(!origin||fs.existsSync('public/'+files[url]))&&!(hosted&&url==='/dashboard'))return sendFile(res,'public/'+files[url])
  if(!post&&url==='/license')return sendFile(res,'LICENSE')
  if(!post&&url==='/source'){
    const members=origin?['studio.mjs','reliability.mjs','intake.mjs','obs.mjs','workflow.mjs','assistant.mjs','diagnostic-tools.mjs','server.js','supervisor.js','continuity.mjs','links.mjs','prepare.mjs','relay.js','twitch.js','package.json','LICENSE','public']:JSON.parse(fs.readFileSync('docs/source.json'))
    if(!origin)for(const name of members)check(fs.lstatSync(name).isFile(),'Missing source file.')
    res.writeHead(200,{'Content-Type':'application/gzip','Content-Disposition':'attachment; filename="247.tar.gz"'})
    const tar=spawn('tar',['-czf','-',...members],{env:{...process.env,COPYFILE_DISABLE:'1'}})
    tar.stdout.pipe(res);return
  }
  if(!post&&url==='/api/site')return json({hosted,community:link('COMMUNITY_URL'),coffee:link('COFFEE_URL'),sponsor:link('SPONSOR_URL'),repo:link('REPO_URL')})
  if(!origin&&!post&&url==='/community')return sendFile(res,'public/community.html')
  if(!origin&&!post&&url==='/community.js')return sendFile(res,'public/community.js')
  if(!origin&&!post&&url==='/roadmap')return sendFile(res,'docs/roadmap.md')
  if(!origin&&!post&&url==='/changes')return sendFile(res,'CHANGELOG.md')
  if(!hosted&&!post&&url==='/api/report'){
    res.setHeader('Content-Disposition','attachment; filename="247-health.json"')
    return json(diagnostics())
  }
  if(!hosted&&!post&&url==='/api/receivers')return json(receiptsLog.view())
  if(!hosted&&!post&&url==='/api/logs'){
    res.setHeader('Content-Disposition','attachment; filename="247-activity.json"')
    return json(events)
  }
  if(!origin&&!post&&url==='/setup-prompt')return sendFile(res,'SETUP.txt')
  if(!hosted&&!origin&&req.method==='GET'&&url==='/api/diagnostics')return json(diagnostics())
  if(!hosted&&!post&&url==='/api/health')return json({app:'247',ready:tools,twitch},tools?200:503)
  if(!hosted&&!post&&url==='/api/state')return json({alerts,alertBacklog:delivery?.count||0,webhook:!!webhook,queueChanged:canUpdate(),serverTime:Date.now(),review:review(),freeBytes:diskFree(),resume,armed:pilot.enabled(),standby:standby?{active:standby.active,session:standby.session,ready:promotionReady()}:null,pausedUpload:fs.existsSync(dir+'/.upload.json'),localOBS:!origin&&bind==='127.0.0.1',mode:jobs.length?(testing?'test':'broadcast'):'idle',importing,twitch,videos:state.videos.map(({digest,...v})=>v),liveConfigured:Boolean(state.live),qualityPolicy:state.qualityPolicy||[],relay:relay?.state,outputs:state.outputs.map(({name,id})=>({name,id})),jobs,events:events.slice(0,40),logSaved,tools})
  if(!hosted&&!post&&url.startsWith('/video/')){
    const v=state.videos.find(x=>x.id===url.slice(7));if(v)return sendFile(res,dir+'/'+v.id+'.mp4',req)
  }
  if(!post||(hosted&&!['/api/join','/api/feedback'].includes(url)))return json({},404)
  if(state.switchPlan&&['/api/chunk','/api/upload'].includes(url))throw Error('Cancel the scheduled switch before editing the playlist.')
  if(url==='/api/chunk'){
    check(!busy,'Wait for the active transfer.')
    busy=true
    try{return json(await uploads.append(req.headers['x-id'],Number(req.headers['x-offset']),req.headers['x-hash'],req))}
    finally{busy=false}
  }
  if(url==='/api/upload'){
    check(!busy,'Wait for the current transfer.')
    const preset=req.headers['x-prepare']||'original'
    check(['original','1080','720'].includes(preset),'Unknown preparation mode.')
    check(preset==='original'||(!jobs.length&&!pilot.enabled()),'Stop playout and pause Autopilot before conversion.')
    const size=Number(req.headers['content-length']);check(size>0&&size<=10e9,'Choose an MP4 up to 10 GB.')
    const id=randomUUID(),path=dir+'/'+id+'.mp4'
    busy=true
    try{
      const name=decodeURIComponent(req.headers['x-name']||'Video').slice(0,140)
      const hash=createHash('sha256')
      const track=new Transform({transform(chunk,_,next){hash.update(chunk);next(null,chunk)}})
      await pipeline(req,track,fs.createWriteStream(path,{flags:'wx'}))
      if(preset!=='original'){
        void optimize(id,name,path,preset)
        return json({ok:true},202)
      }
      await register(id,name,path,null,hash.digest('hex'))
    }finally{if(!importing){busy=false;if(!state.videos.some(v=>v.id===id))fs.rmSync(path,{force:true})}}
    return json({ok:true})
  }
  req.setEncoding('utf8');let body='';for await(const c of req){body+=c;check(body.length<=4096,'Request too large')}
  const d=JSON.parse(body||'{}')
  if(state.switchPlan&&['/api/transfer','/api/move','/api/repeat','/api/twitch'].includes(url))throw Error('Cancel the scheduled switch before editing the playlist.')
  if(url==='/api/transfer'){
    check(!busy,'Wait for the active transfer.')
    if(d.action==='discard'){uploads.discard();return json({ok:true})}
    if(d.action==='begin')return json(uploads.begin(d))
    check(d.action==='finish','Unknown transfer action.')
    busy=true
    try{
     const m=await uploads.finish(d.id)
     let preset=m.preset
     if(preset==='auto'){
      const {v}=await inspect(m.part)
      preset=v.width>1920||v.height>1080?'1080':'original'
     }
     check(preset==='original'||(!jobs.length&&!pilot.enabled()),'Stop playout and pause Autopilot before conversion. Reselect to finish.')
     const path=dir+'/'+m.id+'.mp4'
     if(state.videos.some(v=>v.id===m.id)){uploads.discard();return json({ok:true})}
     if(fs.existsSync(path)){
      const staged=fs.statSync(m.part),prior=fs.statSync(path)
      check(staged.dev===prior.dev&&staged.ino===prior.ino,'Discard the previous upload and retry.')
     }else fs.linkSync(m.part,path)
     try{
      if(preset!=='original'){
       uploads.discard()
       void optimize(m.id,m.name,path,preset)
       return json({ok:true},202)
      }
      await register(m.id,m.name,path,null,m.digest)
      uploads.discard()
      return json({ok:true})
     }finally{if(!importing&&!state.videos.some(v=>v.id===m.id))fs.rmSync(path,{force:true})}
    }finally{if(!importing)busy=false}
  }
  if(url==='/api/obs'&&!origin&&bind==='127.0.0.1'){
    check(!busy&&!jobs.length&&!pilot.enabled(),'Stop playout and pause Autopilot first.')
    busy=true
    try{await configureOBS(d.target,d.password);return json({ok:true})}
    finally{busy=false}
  }
  if(!origin&&url==='/api/feedback'){
    const message=typeof d.message==='string'?d.message.trim():''
    const email=typeof d.email==='string'?d.email.trim():''
    check(['Idea','Bug','Feedback','Sponsorship'].includes(d.kind)&&message.length>=8&&message.length<=1500,'Choose a topic and write 8–1500 characters.')
    check(!email||(email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)),'Check your email.')
    receipts=receipts.filter(at=>Date.now()-at<60000)
    if(receipts.length>=30||fs.existsSync(feedbackFile)&&fs.statSync(feedbackFile).size>=10485760)return json({error:'Inbox busy. Save your message and try again later.'},429)
    const id=randomUUID()
    fs.appendFileSync(feedbackFile,JSON.stringify({id,at:new Date(),kind:d.kind,message,email})+'\n',{mode:0o600})
    receipts.push(Date.now())
    return json({id},201)
  }
  if(url==='/api/join'){
    const email=String(d.email||'').trim().toLowerCase()
    check(email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Enter a valid email address.')
    const list=dir+'/waitlist.jsonl'
    if(!fs.existsSync(list)||!fs.readFileSync(list,'utf8').includes(JSON.stringify(email)))fs.appendFileSync(list,JSON.stringify({email,at:new Date()})+'\n')
    return json({ok:true})
  }
  if(url==='/api/twitch/cancel'){
    check(['Downloading','Optimizing'].includes(importing?.phase),'No active download.')
    controller.abort();return json({ok:true})
  }
  if(url==='/api/workflow'){
   if(d.action==='preview')return json({...pilot.configure(d),names:state.outputs.map(o=>o.name),review:review()})
   if(d.action==='arm'&&d.recipe?.target==='broadcast'&&(req.headers.origin||'review' in d))check(d.review===review(),'Channel changed. Preview the workflow again.')
   check(!busy||d.action!=='arm','Wait for media preparation.');return json(pilot.configure(d))}
  if(url==='/api/stop'){
   if('drill' in d)check(testing&&relay?.state.drill&&d.drill===review()&&!pilot.enabled(),'Rehearsal changed. Refresh the dashboard.')
   stop()
   if(resume)state.broadcast=false
   pilot.pause()
   if(resume)save()
   return json({ok:true})
  }
  if(url==='/api/queue/cancel'){
   check(relay?.state.pending&&relay.state.pending.id===d.id,'The planned change is no longer pending.')
   relay.cancel()
   return json({ok:true})
  }
  if(url==='/api/queue'){updateQueue(d);return json({ok:true},202)}
  if(url==='/api/promote'){
    promote(d)
    return json({ok:true})
  }
  if(url==='/api/retry'){
    const job=jobs.find(j=>j.outputId&&j.outputId===d.id)
    check(job&&!testing,'Choose a destination waiting to retry.')
    job.retry()
    return json({ok:true})
  }
  if(url==='/api/verify'){
    check(d.id&&!testing&&!jobs.some(j=>j.probe),'Only one broadcast check can run at a time.')
    const job=jobs.find(j=>j.outputId===d.id&&j.monitor)
    check(job,'Choose a monitored destination.')
    sampleReceiver(job)
    return json({ok:true},202)
  }
  const staging=['/api/twitch','/api/move','/api/repeat'].includes(url)
  check((staging||!jobs.length)&&!busy,'Stop playout before making changes.')
  check(staging||!pilot.enabled(),'Pause Autopilot before changing destinations, deleting clips or starting manually.')
  const i=state.videos.findIndex(v=>v.id===d.id)
  if(url==='/api/trim'){
   const v=state.videos[i]
   check(v&&!v.quarantined&&tools,'Choose an available recording.')
   check(d.action==='preview'||d.action==='save','Choose preview or save.')
   busy=true
   const id=randomUUID(),out=dir+'/'+id+'.mp4'
   try{
    const source=identity(dir,v)
    const plan=await trimPlan(source.path,v,d.start,d.end)
    const token=createHmac('sha256',reviewKey).update(JSON.stringify([source.key,v.id,plan])).digest('hex')
    if(d.action==='preview')return json({from:plan.from,to:plan.to,token})
    check(token===d.token,'Recording or selection changed. Check the cut again.')
    await cut(source.path,out,plan,Math.min(100e9,(diskFree()??0)-1e9))
    check(identity(dir,v).key===source.key,'Recording changed. Try again.')
    await register(id,'Clip · '+v.name.slice(0,170)+' · '+plan.from+'–'+plan.to+'s',out,null,await digestFile(out))
    return json({ok:true,id})
   }finally{
    busy=false
    if(!state.videos.some(x=>x.id===id))fs.rmSync(out,{force:true})
   }
  }
  if(url==='/api/rehearse'){
   check(tools&&!state.videos.length,'Use Local test with your own playlist.')
   busy=true
   try{return json(await rehearsal())}
   catch{throw Error('Sample failed. Check free space and FFmpeg support for H.264 and AAC.')}
   finally{busy=false}
  }
  if(url==='/api/audit'){
    busy=true
    try{
     const report=await audit(dir,state.videos)
     const failures=new Set(report.failed)
     state.videos.forEach((v,i)=>{if(failures.has(i+1))v.quarantined=true;else delete v.quarantined})
     save()
     note('Library check • '+report.verified+' verified, '+report.failed.length+' failed, '+report.unknown+' without checksums.',report.failed.length?'warning':'info')
     return json(report)
    }finally{busy=false}
  }
  if(url==='/api/twitch'){
    const id=vodId(d.url)
    check(id,'Paste a Twitch video link such as https://www.twitch.tv/videos/123456.')
    check(d.authorized===true,'Confirm that you have permission to use this video.')
    check(!state.videos.some(v=>v.twitchId===id),'That Twitch VOD is already in the playlist.')
    void importTwitch(id)
    return json({ok:true},202)
  }
  if(url==='/api/quality'){
    check(state.live,'Save a live source first.')
    const policy=d.policy
    check(Array.isArray(policy)&&policy.every(x=>[...symptoms,'observe'].includes(x)),'Choose valid monitoring options.')
    state.qualityPolicy=policy.length?[...new Set(['observe',...policy])]:[]
    save()
    return json({ok:true})
  }
  if(url==='/api/live'){
    check(d.url===''||validURL(d.url),'Enter a full live RTMP, RTMPS or SRT caller URL.')
    check(!state.outputs.some(o=>o.url===d.url||o.monitor&&o.monitor===d.url),'Use separate live and destination URLs.')
    if(!d.url||state.live!==d.url)state.qualityPolicy=[]
    state.live=d.url
  }else if(url==='/api/output'){
    check(validURL(d.url)&&d.url!==state.live&&!state.outputs.some(o=>o.url===d.url),'Use a unique RTMP, RTMPS or SRT caller destination.')

    check(typeof d.name==='string'&&d.name.trim()&&d.name.length<50,'Enter a destination name.')
    check(state.outputs.length<5,'Up to five outputs.')
    check(!d.monitor||(validURL(d.monitor)&&d.monitor!==state.live&&!state.outputs.some(o=>o.monitor===d.monitor)),'Use a unique receiver playback URL.')
    state.outputs.push({id:randomUUID(),name:d.name.trim(),url:d.url,monitor:d.monitor||undefined,autoCheck:Boolean(d.monitor&&d.autoCheck===true)})
  }else if(url==='/api/drop')state.outputs=state.outputs.filter(x=>x.id!==d.id)
  else if(url==='/api/repeat'&&i>=0){
    const v=state.videos[i],id=randomUUID(),path=dir+'/'+id+'.mp4'
    try{fs.linkSync(dir+'/'+v.id+'.mp4',path)}
    catch{throw Error('This storage does not support sharing the clip. Check file access and hard link support.')}
    state.videos.push({...v,id})
    try{save()}catch(e){state.videos.pop();fs.rmSync(path,{force:true});throw e}
    note('Repeat added to queue.')
    return json({ok:true})
  }
  else if(url==='/api/remove'&&i>=0){state.videos.splice(i,1);save();fs.rmSync(dir+'/'+d.id+'.mp4',{force:true})}
  else if(url==='/api/move'&&i>=0){const j=i+(d.down?1:-1);if(state.videos[j])[state.videos[i],state.videos[j]]=[state.videos[j],state.videos[i]]}
  else if(url==='/api/start'){
    if('review' in d||(d.test!==true&&req.headers.origin))check(d.review===review(),'Your channel changed. Review the current sources and destinations again.')
    if('initialOutputs' in d)check(d.confirm===true&&d.initialOutputs!==null,'Confirm the initial output selection.')
    broadcast(d.test===true,state.videos,false,d.standby===true,d.initialOutputs)
  }else return json({},404)
  save();return json({ok:true})
 }catch(e){if(!res.headersSent)json({error:e.code?'Could not read media or save data. Check the file and disk space.':e.message},400)}
})
server.requestTimeout=6*3600*1000
server.listen(port,bind,()=>{
 if(pilot){
  const tick=()=>{try{
   pilot.tick()
  }catch{stop();clearInterval(interval);note('Autopilot stopped. Check workflow and disk.','error');return}
  try{
   if(!testing&&!jobs.some(j=>j.probe)){
    const due=dueReceiver(jobs)
    if(due)sampleReceiver(due)
   }
  }catch{note('Receiver check unavailable. Publishing continues.','warning')}}
  const watchIncidents=setInterval(()=>{if(observeIncidents&&jobs.length)observeIncidents(jobs,relay?.state)},1000)
  watchIncidents.unref()
  interval=setInterval(tick,5000)
  tick()
 }
 if(!hosted&&resume&&state.broadcast===true&&!pilot.enabled()){
  try{broadcast(false);note('Resumed after restart')}catch{note('Could not resume. Check media and destinations.','error')}
 }
 const url=origin?origin+'/dashboard':'http://127.0.0.1:'+port+'/dashboard'
 console.log(hosted?'247 listening on port '+port:'247 dashboard • '+url)
 if(!hosted&&bind==='127.0.0.1'&&process.env.OPEN_247==='1'&&process.env.NO_BROWSER!=='1'&&
    (process.platform==='darwin'||process.env.DISPLAY||process.env.WAYLAND_DISPLAY)){
  const opener=spawn(process.platform==='darwin'?'open':'xdg-open',[url],{stdio:'ignore'})
  opener.on('error',()=>console.log('Open '+url));opener.unref()
 }
})
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{closing=true;clearInterval(interval);controller?.abort();stop();server.close();server.closeAllConnections()})
