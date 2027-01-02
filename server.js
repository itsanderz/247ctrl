import {headerSize,readHeader} from './public/demo-project.js'
import crash from './src/crash.cjs'
import {createSharing,featureFor} from './src/sharing.mjs'
import {createEvents,youtubeOutput} from './src/youtube-events.mjs'
import {createServices,serviceEnvironment,tikTokReader} from './src/channel-services.mjs'
import {createDesk} from './src/operations.mjs'
import {renditions} from './src/renditions.mjs'
import {createProgram} from './src/program.mjs'
import {createArchive} from './src/archive.mjs'
import {trimPlan,cut,incidents,outbox} from './src/studio.mjs'
import {audit,identity,journal,prepareQueue,verifyMedia} from './src/reliability.mjs'
import {intake,prefetch} from './src/intake.mjs'
import {configureOBS} from './src/obs.mjs'
import {assistant} from './src/assistant.mjs'
import {vodId,download,vodLimit} from './src/twitch.js'
import {prepare,inspect} from './prepare.mjs'
import {symptoms} from './src/continuity.mjs'
import {caller} from './src/links.mjs'
import {supervise,verify,dueReceiver} from './src/supervisor.js'
import {createEngine} from './src/engine.mjs'
import {reclaimPlaylists,createPlayoutClock} from './src/playlists.mjs'
import {advancing,bookmark,playoutGate,recordingKey} from './src/playout.mjs'
import {createActivityLog,createCheckpoint,createHistoryWriter,createStateEdits,createVault,prepareSwitch,withStateSnapshot} from './src/vault.mjs'
import {conform,probeAny,needsConform} from './src/conform.mjs'
import {createBus} from './src/bus.mjs'
import {generateStinger} from './src/stinger.mjs'
import {createAudience} from './src/audience.mjs'
import {buildPresetUrl,fetchTwitchVods,fetchTwitchAirDate,validAirDate,checkCoopRoster,createChatHub,youtubeLifecycleStatus} from './src/platforms.mjs'
import {allowedRoots,scanLibraryRoot,resolveSafeLibraryFile,libraryChanges} from './src/library.mjs'
import {detectDeadAir} from './src/analyze.mjs'
import {exportManifest,validateManifest} from './src/manifest.mjs'
import {DEFAULT_BLOCKS,validateBlocks,renderXmltv,guideTransition} from './src/epg.mjs'
import {validateCue} from './src/cues.mjs'
import {analyzeAffiliateCue,buildChatSnippet,detectViewerRegion,resolveGeoDestination,AMAZON_STOREFRONTS} from './src/affiliate.mjs'
import {defaultRotatorState,validateSponsorSlot,exportBrandReportCsv,createSponsorRotator} from './src/rotator.mjs'
import {SUPPORT_LINKS,getHostingProviders,ONE_LINE_INSTALL} from './src/providers.mjs'
import {parseCaptions,MAX_VTT_BYTES} from './src/captions.mjs'
import {createEditorial,stationIdentity} from './src/editorial.mjs'
import {trackHotspot} from './src/hotspots.mjs'
import {createRemotePairing} from './src/pairing.mjs'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import {spawn,execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {pipeline} from 'node:stream/promises'
import {Transform} from 'node:stream'
import {createHmac,randomUUID,createHash,timingSafeEqual} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {maintenance,maxPatch} from './src/maintenance.mjs'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
process.umask(0o077)
const port=Number(process.env.PORT||3247), bind=process.env.BIND||'127.0.0.1', hosted=process.env.SITE_ONLY==='1'
const origin=process.env.PUBLIC_ORIGIN||''
const verifier=process.env.ADMIN_DIGEST||''
delete process.env.ADMIN_DIGEST
const managed=!hosted&&!origin&&bind==='127.0.0.1'&&process.env.DESKTOP_MAINTENANCE_TOKEN?.length>=24
const serviceGate=managed?maintenance({
 token:process.env.DESKTOP_MAINTENANCE_TOKEN,key:process.env.DESKTOP_UPDATE_PUBLIC_KEY,
 version:JSON.parse(fs.readFileSync('package.json','utf8')).version,
 blocker:()=>{
  if(closing||jobs.length||pendingStart||standby||state.broadcast||state.switchPlan||relay?.state.pending)return 'Playback is active or starting.'
  if(pilot.enabled())return 'Autopilot is armed.'
  if(busy||importing||editorial.pending||savingRatings||airHistory.pending||activity.pending||trashClips.size||
     edits.pending||playhead.pending||receiptsLog.pending||desk.pending)return 'Finish media work or review your draft first.'
  const next=program.view(true).next
  if(next&&next.at<=Date.now()+10*60000)return 'A scheduled show starts soon.'
  return null
 }
}):null
delete process.env.DESKTOP_MAINTENANCE_TOKEN
delete process.env.DESKTOP_UPDATE_PUBLIC_KEY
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
const credentials={clientId:process.env.TWITCH_CLIENT_ID,broadcasterId:process.env.TWITCH_BROADCASTER_ID,accessToken:process.env.TWITCH_USER_ACCESS_TOKEN}
const services=createServices({config:serviceEnvironment(process.env),credentials})
const heartbeat=process.env.HEARTBEAT_URL?{url:process.env.HEARTBEAT_URL,token:process.env.HEARTBEAT_TOKEN,fallbackSeconds:Number(process.env.HEARTBEAT_FALLBACK_SECONDS)}:null
delete process.env.TWITCH_USER_ACCESS_TOKEN
delete process.env.HEARTBEAT_URL
delete process.env.HEARTBEAT_TOKEN
const dir=process.env.DATA_DIR||'data'
fs.mkdirSync(dir,{recursive:true})
const appVersion=JSON.parse(fs.readFileSync('package.json','utf8')).version
const sharing=!hosted&&!origin&&bind==='127.0.0.1'?createSharing(dir,appVersion):null
let currentMode=()=>'startup'
if(!hosted){
 crash.history(dir)
 crash.monitor(()=>dir,appVersion,'server',()=>currentMode())
}
const file=dir+'/state.json',run=promisify(execFile)
const vault=hosted?null:createVault(dir)
const activity=createActivityLog(hosted?null:dir+'/activity.json')
const {events,note}=activity
const bus=hosted?null:createBus()
const youtubeApiKey=hosted?'':(process.env.YOUTUBE_API_KEY||'')
delete process.env.YOUTUBE_API_KEY
const state=!hosted&&fs.existsSync(file)?vault.decryptState(JSON.parse(fs.readFileSync(file))):{videos:[],outputs:[]}
state.settings??={channelName:'247ctrl Channel',mainChannelUrl:'',disclosure:'[Rerun] Recorded earlier',bumpersEnabled:false,chatVotingChannel:'',kickChatChannel:'',youtubeLiveChatId:'',coopRoster:[],amazonTag:'',amazonGeoTags:{},utmSource:''}
state.settings.amazonGeoTags??={}
state.ratings??={}
state.cues??={}
state.epgBlocks??=DEFAULT_BLOCKS
// Keep station identity stable across renames and restarts, independent of
// private host names and secrets. An existing DVR mapping can be retained.
const stationId=hosted?null:stationIdentity(dir,process.env.XMLTV_CHANNEL_ID)
state.rotator??=defaultRotatorState()
const pairing=hosted?null:createRemotePairing({dir,vault})
const library=libraryChanges(state)
// Only GET polls reuse these results. Any save or committed queue switch
// drops the cache. Mutating endpoints always check the current queue directly.
let stateRevision=randomUUID(),pollCache={},storageCache={}
let broadcastStartedAt=0
let tikTok=null,tikTokStatus='off'
const chatSession=randomUUID()
let chatHub=null,chatHubStatus={twitch:'',kick:'',youtube:''},chatVoterStatus=''
const rotator=hosted?null:createSponsorRotator({
 getRotator:()=>state.rotator,
 getSettings:()=>state.settings,
 getShortBase:()=>origin||'',
 updateSlot:(slot,update)=>edits.edit(({rotator})=>{
  const index=rotator.slots.findIndex(s=>s.id===slot.id&&s.url===slot.url)
  check(index>=0,'Sponsor slot changed. Refresh the dashboard.')
  const slots=rotator.slots.slice()
  slots[index]=update(slots[index])
  return {patch:{rotator:{...rotator,slots}},value:slots[index]}
 }),
 onError:()=>note('Could not save a sponsor impression. Check storage.','warning'),
 onChange:()=>{if(hasViewers())sendGuide(audience.guide(),false);bus?.emit('admin','state',{at:Date.now()})}
})
const historyWarning=()=>note('Could not save air history. Check storage.','warning')
const airHistory=createHistoryWriter(file,historyWarning)
const playhead=createCheckpoint(dir+'/playhead.json','playhead')
const snapshots={file,revision:()=>stateRevision,committed:airHistory.supersede}
const edits=hosted?null:createStateEdits(snapshots,state,vault.serializeState,changes=>{
 invalidateState()
 for(const change of changes)library.record(change)
 publishState()
})
let savingRatings=0
const audience=hosted?null:createAudience({
 getState:()=>({
  channelName:state.settings?.channelName,
  epgId:stationId,
  mainChannelUrl:state.settings?.mainChannelUrl,
  disclosure:state.settings?.disclosure,
  settings:state.settings,
  shortBase:origin||'',
  mode:jobs.length?(testing?'test':'broadcast'):'idle',
  encoreLive:Boolean(pilot?.encoreLive),
  ...playback(),
  // The guide summary also depends on settings and sponsor slots.
  libraryRevision:stateRevision,
  videos:state.videos,
  ratings:state.ratings,
  cues:state.cues,
  rotatorSlots:state.rotator?.slots||[],
  epgBlocks:state.epgBlocks,
  chatVoting:Boolean(tikTok||state.settings?.chatVotingChannel||state.settings?.kickChatChannel||state.settings?.youtubeLiveChatId),
  chatPlatforms:[
   ...(tikTok?['TikTok']:[]),
   ...(state.settings?.chatVotingChannel?['Twitch']:[]),
   ...(state.settings?.kickChatChannel?['Kick']:[]),
   ...(state.settings?.youtubeLiveChatId?['YouTube']:[])
  ]
 }),
 getRotatorCue:()=>rotator?.currentActive()||null,
 async commitRating(id,record,apply){
  savingRatings++
  try{
   return await withStateSnapshot(snapshots,'rating',()=>{
    check(!closing&&(state.videos.some(v=>v.id===id)||playback().playout?.some(v=>v.id===id)),'Recording changed. Refresh the guide.')
    return vault.serializeState({...state,ratings:{...state.ratings,[id]:record}})
   },promote=>{
    check(!closing,'Playback is stopping.')
    promote()
    invalidateState()
    return apply()
   })
  }finally{savingRatings--}
 },
 onRateSaved:videoId=>publishState({rating:videoId}),
 onChange:g=>{if(hasViewers())sendGuide(g,false);bus?.emit('admin','state',{at:Date.now()})}
})
// One clock check for all connected viewers. A reaction or poll update
// doesn't require every viewer to download another 24-hour schedule.
function hasViewers(){return bus&&(bus.count('public')+bus.count('rail'))}
let lastGuide,guideCache
// Only the default public projection is shared. Never reuse an expanded
// guide, a different playback occurrence or a prior state revision.
function publicSchedule(){
 const {source,playout,clipPosition,remainingMs}=playback()
 const second=Math.floor(Date.now()/1000)
 const key=[stateRevision,second,source,clipPosition,Math.ceil((remainingMs||0)/1000),testing].join(':')
 if(guideCache?.key!==key||guideCache.playout!==playout)
  guideCache={key,playout,schedule:audience.epg()}
 return guideCache
}
function watchGuide(g){
 const slots=publicSchedule().schedule.slots.slice(0,24).map(
  ({live,accent,startMs,endMs,durationSec,title,blockName,rating,productCount})=>
   ({live,accent,startMs,endMs,durationSec,title,blockName,rating,productCount}))
 return {...g,rail:{slots}}
}
function sendGuide(g,scheduleChanged=true,clockTick=false){
 const {current,changed,emit}=guideTransition(lastGuide,g,scheduleChanged,clockTick)
 lastGuide=current
 if(!emit)return
 if(changed)guideCache=undefined
 const event=changed?g:{...g,epgUnchanged:true}
 bus.emit('public','guide',event)
 if(bus.count('rail'))bus.emit('rail','guide',changed?watchGuide(g):event)
}
function syncChatVoter(){
 if(hosted)return
 const cfg={
  twitchChannel:state.settings?.chatVotingChannel||'',
  kickChannel:state.settings?.kickChatChannel||'',
  youtubeChatId:state.settings?.youtubeLiveChatId||'',
  youtubeApiKey,google:services.youtube?services.google:undefined
 }
 const key=JSON.stringify([cfg.twitchChannel,cfg.kickChannel,cfg.youtubeChatId,Boolean(cfg.youtubeApiKey)])
 if(chatHub&&chatHub.key===key)return
 if(chatHub){chatHub.stop();chatHub=null;desk.command({action:'clear'})}
 chatHubStatus={twitch:'',kick:'',youtube:''}
 chatVoterStatus=''
 if(!cfg.twitchChannel&&!cfg.kickChannel&&!cfg.youtubeChatId)return
 chatHub=createChatHub({
  ...cfg,
  onMessage:desk.receive,
  onVote:({user,choice})=>{
   if(!audience?.active)return
   try{audience.vote(choice,user)}catch{}
  },
  onRate:({user,stars})=>{
   try{Promise.resolve(audience.rate(stars,user)).catch(()=>{})}catch{}
  },
  onReact:({kind})=>{
   try{audience.react(kind)}catch{}
  },
  onStatus:st=>{
   chatHubStatus=st
   const active=Object.entries(st).filter(([,v])=>v).map(([k,v])=>`${k}:${v}`)
   chatVoterStatus=active.join(' · ')
   bus?.emit('admin','state',{at:Date.now()})
  }
 })
}
function invalidateState(){
 // Invalidate in-memory views even if writing the new state fails.
 stateRevision=randomUUID()
 pollCache={}
}
function persistState(){
 invalidateState()
 try{
  const payload=vault?vault.serializeState(state):JSON.stringify(state)
  fs.writeFileSync(file+'.tmp',payload,{mode:0o600,flush:true})
  fs.renameSync(file+'.tmp',file)
  airHistory.supersede()
 }catch(e){
  // Some operations roll back and others retain in-memory changes.
  library.reset()
  throw e
 }
}
function publishState(change){
 library.record(change)
 bus?.emit('admin','state',{at:Date.now()})
 // A relay handoff completes its first frame in the same task as the save.
 if(hasViewers())queueMicrotask(()=>sendGuide(audience.guide()))
}
const save=change=>{
 persistState()
 publishState(change)
}
const desk=hosted?null:createDesk({dir,state,save,credentials,heartbeat})
const versions=hosted?null:renditions({dir,state,save,digestFile})
const youtubeEvents=hosted?null:createEvents({state,save,services,note,runtime:()=>({jobs,testing})})
function chatState(){
 const {messages,...rest}=desk.chat()
 return {...rest,session:chatSession,chat:{...chatHubStatus,tiktok:tikTokStatus},tiktok:!!tikTok,
  messages:messages.map(m=>({id:m.id,at:m.at,platform:m.platform,user:m.display||m.user,text:m.text,reply:services.available(m)}))}
}
function setTikTok(enabled){
 tikTok?.stop();tikTok=null
 if(!enabled)return
 tikTok=tikTokReader({receive:desk.receive,status:s=>{tikTokStatus=s},command:c=>{
  try{
   if(c.type==='vote'&&audience.active)audience.vote(c.choice,c.user)
   if(c.type==='rate')Promise.resolve(audience.rate(c.stars,c.user)).catch(()=>{})
   if(c.type==='react')audience.react(c.kind)
  }catch{}
 }})
}
const readers=new Map()
let preparingQueue
function stopReaders(){
 preparingQueue?.abort(Error('Queue preparation cancelled.'))
 engine?.stop();engine=null
 readers.clear()
 relay=null
}
syncChatVoter()
let jobs=[],busy=false
// Soft-delete staging buffer for Undo Toast (clips purge automatically after 30s)
const trashClips=new Map()
function purgeTrash(id){
 const rec=trashClips.get(id)
 if(!rec)return
 clearTimeout(rec.timer)
 trashClips.delete(id)
 fs.rmSync(rec.trashPath,{force:true})
 if(rec.vttTrashPath)fs.rmSync(rec.vttTrashPath,{force:true})
 if(rec.sourceTrashPath)fs.rmSync(rec.sourceTrashPath,{force:true})
}
function captionFile(v,ext='.vtt'){
 if(!v?.hasCaptions||v.quarantined||!/^[-\w]+$/.test(v.id))return
 const file=dir+'/'+v.id+ext
 const info=fs.lstatSync(file,{throwIfNoEntry:false})
 if(info?.isFile()&&info.nlink===1&&info.size<=(ext==='.vtt'?MAX_VTT_BYTES:2*1024*1024))return file
}
const installed=tool=>(process.env.PATH||'').split(path.delimiter).some(d=>{
 if(!d)return false
 const file=path.join(d.replace(/^"|"$/g,''),process.platform==='win32'?tool+'.exe':tool)
 try{fs.accessSync(file,fs.constants.X_OK);return fs.statSync(file).isFile()}catch{return false}
})
const tools=['ffmpeg','ffprobe'].every(installed),twitch=installed('yt-dlp')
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
let relay,engine
const playbackIncidents=[]
async function rebuildPlayback(index,signal){
 const current=activeList
 check(!closing&&current[index]&&jobs.length,'Playback stopped.')
 const list=current.slice(index).concat(current.slice(0,index))
 const stage=await versions.stage(list,readers,note,signal)
 try{
  const finalize=await stage.validate(signal)
  signal.throwIfAborted()
  check(!closing&&current===activeList&&jobs.length,'Playback changed.')
  finalize()
 }finally{stage.cleanup()}
}
const receiptsLog=hosted?null:journal(dir)

function sampleReceiver(job){
 const began=performance.now()
 const slot=jobs.indexOf(job)+1
 const p=playback(),v=p.playout?.[p.clipPosition-1],start=v?.duration-p.remainingMs/1000-30
 const compare=state.outputs.find(o=>o.id===job.outputId)?.compare
 let reference=null
 if(compare&&start>=0&&p.remainingMs>20000){
  const began=relay?.state.clip?.began
  const current=()=>jobs.includes(job)&&playback().playout?.[playback().clipPosition-1]?.id===v.id&&began===relay?.state.clip?.began
  try{reference={start,path:identity(dir,v).path,current,report:result=>{
   desk.picture(job,result)
   if(result==='different')note('Destination '+slot+' • Pictures differ. Check the player and stream delay.','warning')
  }}}catch{}
 }
 if(!reference)delete job.picture
 verify(job,ok=>{
  const at=Date.now()
  desk.sample(job,ok,at)
  void receiptsLog.append({slot,at,elapsedMs:Math.round(performance.now()-began),confirmed:ok,issues:job.issues}).then(saved=>{
   if(!saved)note('Receiver history could not be saved. Check free space.','warning')
  })
  const key=[ok,...job.issues].join()
  if(job.lastVerified!==key&&job.issues.length)note('Destination '+slot+' • Sample detected '+job.issues.join(', ')+'.','warning')
  if(job.lastVerified!==key&&!job.issues.length)note('Destination '+slot+(ok?' • Receiver audio and video sampled.':' • Receiver unconfirmed. Check the platform preview.'),ok?'info':'warning')
  job.lastVerified=key
 },reference)
}
function releaseIfFailed(){
 if(relay&&jobs.every(j=>j.status==='failed')){
  stopReaders();note('All publishers failed. Live and backup readers stopped.','error')
 }
}
const uploads=intake(dir)
if(!hosted){
 const sweep=()=>{
  if(!busy)try{storageCache={};uploads.expire()}catch{note('Could not clear expired upload. Check storage permissions.','warning')}
 }
 sweep()
 setInterval(sweep,3600000).unref()
}
let uncache
function serviceBeat(automatic=false){
 if(!managed||!process.parentPort)return
 // The desktop may already have exited. Losing IPC must never prevent Stop.
 try{process.parentPort.postMessage({type:'service-heartbeat',automatic})}catch{}
}
function stop(){
 // Revoke permission before a slow final checkpoint or pause can block.
 serviceBeat()
 program?.clear()
 pendingStart?.abort(Error('Playback start cancelled.'))
 trackPlayout(true)
 positionStore=null;lastPlay=''
 forgetPlan()
 observeIncidents=null
 standby=null
 uncache?.()
 if(jobs.length)note('Stop requested.')
 stopReaders()
 activeList=[]
 directClock=null
 for(const j of [...jobs])j.stop()
}
function validURL(value){
 if(caller(value))return true
 if(typeof value!=='string'||!/^(rtmp|rtmps):\/\/[^\s/]+\/\S+$/.test(value))return false
 try{return Boolean(new URL(value).hostname)}catch{return false}
}
let importing=null,controller,lastTwitchImport=null
async function digestFile(path,signal){
 const hash=createHash('sha256')
 for await(const chunk of fs.createReadStream(path,{signal}))hash.update(chunk)
 return hash.digest('hex')
}
// A demo is one local, reviewed import. Stage every clip under a new ID and
// publish the library in one save only after the entire playlist is playable.
async function importDemo(req,res){
 const total=Number(req.headers['content-length'])
 const unchanged=()=>check(!closing&&tools&&!state.broadcast&&!state.videos.length&&!state.outputs.length&&
  !state.live&&!jobs.length&&!standby&&!state.switchPlan&&!pilot.enabled()&&!fs.existsSync(dir+'/.upload.json')&&
  req.headers['x-demo-review']===review(),'Use an empty, idle channel to continue your preview.')
 unchanged()
 check(Number.isSafeInteger(total)&&total>4,'Choose a complete .247demo project.')
 check(diskFree()>=total+1e9,'Keep at least 1 GB free after adding your videos.')
 busy=true
 const staged=[],videos=[],abort=new AbortController()
 const cancel=()=>abort.abort()
 res.once('close',cancel)
 const input=req[Symbol.asyncIterator]()
 let chunk=Buffer.alloc(0),saved=false
 async function* take(size){
  while(size){
   if(!chunk.length){
    const part=await input.next()
    check(!part.done,'The project is incomplete.')
    chunk=part.value
   }
   const n=Math.min(chunk.length,size)
   yield chunk.subarray(0,n)
   chunk=chunk.subarray(n)
   size-=n
  }
 }
 async function bytes(size){
  const parts=[]
  for await(const part of take(size))parts.push(part)
  return Buffer.concat(parts)
 }
 try{
  const header=await bytes(headerSize(await bytes(4)))
  const {clips,index,seconds,loop,destinations}=readHeader(header,total)
  check(clips.every(clip=>clip.size<=100e9),'Use videos up to 100 GB each.')
  for(const clip of clips){
   const id=randomUUID(),path=dir+'/'+id+'.mp4'
   staged.push(path)
   await pipeline(take(clip.size),fs.createWriteStream(path,{flags:'wx'}),{signal:abort.signal})
   videos.push({id,path,name:clip.name})
  }
  check(!chunk.length&&(await input.next()).done,'Unexpected data after the saved playlist.')
  const ready=[]
  for(const {id,path,name} of videos){
   abort.signal.throwIfAborted()
   const target=ready[0]?.profile
   if(needsConform(await probeAny(path),target)){
    const prepared=path+'.conformed'
    staged.push(prepared)
    await conform(path,prepared,target,abort.signal)
    fs.renameSync(prepared,path)
   }
   const media=await recordingInfo(path,target)
   ready.push({id,name,...media,size:fs.statSync(path).size,digest:await digestFile(path,abort.signal)})
  }
  abort.signal.throwIfAborted()
  unchanged()
  const previous=state.demo
  state.videos.push(...ready)
  state.demo={ids:ready.map(v=>v.id),index,seconds:Math.min(seconds,ready[index].duration),loop,destinations}
  library.reset()
  try{save();saved=true}
  catch(error){state.videos.length=0;state.demo=previous;throw error}
 }finally{
  res.off('close',cancel)
  if(!saved)for(const path of staged)try{fs.rmSync(path,{force:true})}catch{}
  busy=false
  pollCache={}
 }
}
async function conformJob(id,name,path,targetProfile){
 const prepared=path+'.conformed'
 controller=new AbortController()
 importing={phase:'Optimizing',bytes:fs.statSync(path).size,preset:'conform'}
 bus?.emit('admin','state',{at:Date.now()})
 try{
  const result=await conform(path,prepared,targetProfile,controller.signal)
  const digest=await digestFile(prepared,controller.signal)
  fs.renameSync(prepared,path)
  await register(id,name,path,null,digest)
  note('Auto-conformed '+name+' to '+result.width+'×'+result.height+' for seamless stream copy.')
 }catch(e){
  note(controller.signal.aborted?'Auto-conform cancelled':e.code?'Auto-conform failed. Check FFmpeg and free space.':e.message,'warning')
  fs.rmSync(path,{force:true})
 }finally{
  fs.rmSync(prepared,{force:true});controller=null;importing=null;busy=false
  bus?.emit('admin','state',{at:Date.now()})
 }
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
async function recordingInfo(path,target){
 const {stdout}=await run('ffprobe',['-v','error','-protocol_whitelist','file','-f','mov','-show_streams','-show_data_hash','sha256','-show_format','-of','json',path],{timeout:30000})
 const {streams,format}=JSON.parse(stdout),v=streams.find(s=>s.codec_type==='video'),a=streams.find(s=>s.codec_type==='audio')
 check(v?.codec_name==='h264'&&a?.codec_name==='aac'&&Number(format.duration)>0,'Use H.264 video with AAC audio.')
 check(['yuv420p','yuvj420p'].includes(v.pix_fmt)&&!v.disposition?.attached_pic&&a.profile==='LC'&&[1,2].includes(a.channels)&&['44100','48000'].includes(a.sample_rate),'Use 8-bit 4:2:0 video and mono or stereo AAC-LC at 44.1 or 48 kHz.')
 check(streams.length===2&&streams[0]===v,'Use exactly one video track followed by one audio track.')
 const profile=[v.width,v.height,v.avg_frame_rate,v.time_base,a.sample_rate,a.channels].join('/')
 check(!target||target===profile,'Match the first clip’s resolution, frame rate, time base and audio settings.')
 return {profile,encoder:v.extradata_hash&&a.extradata_hash?v.extradata_hash+a.extradata_hash:undefined,
  frames:Number(v.nb_frames)||null,duration:+format.duration}
}
async function register(id,name,path,twitchId,digest,airDate,extra={}){
      const size=fs.statSync(path).size
      check(size>0&&size<=100e9,'Use a video up to 100 GB.')
      // Identical uploads share disk blocks but remain independently removable.
      const prior=digest&&state.videos.find(v=>!v.quarantined&&v.digest===digest&&v.size===size)
      let reusable=false
      if(prior){
       try{reusable=(await verifyMedia(dir,prior)).status==='verified'}catch{}
       if(!reusable){prior.quarantined=true;save({videos:[prior]});note('A stored copy failed verification. Check the library before starting.','warning')}
      }
      if(reusable){
        const link=path+'.link'
        try{fs.linkSync(dir+'/'+prior.id+'.mp4',link);fs.renameSync(link,path)}
        catch{fs.rmSync(link,{force:true})}
      }
      const media=await recordingInfo(path,state.videos[0]?.profile)
      const entry=extra.archiveId&&archive.find(extra.archiveId)
      if(entry){
       check(!state.switchPlan&&!entry.approved,'This recording was approved or a switch is pending.')
       entry.approved=id
      }
      state.videos.push({id,name,size,...media,digest,...extra,...(twitchId?{twitchId}:{}),...(validAirDate(airDate)?{airDate}:{})})
      // Complete a retry in the same write that adds the recording. Keep
      // pilot.last so removal cannot trigger an unsolicited second import.
      const pending=twitchId&&state.pilot?.archive?.id===twitchId?state.pilot.archive:null
      if(pending)delete state.pilot.archive
      try{save({videos:[state.videos.at(-1)],order:{id,index:state.videos.length-1}})}catch(e){
       if(entry)delete entry.approved
       if(pending)state.pilot.archive=pending
       state.videos.pop()
       throw e
      }
      note('Recording added.')
}
async function importTwitch(twitchId,limit=vodLimit,airDate='',reviewTitle=null){
 const id=randomUUID(),path=dir+'/'+id+'.mp4'
 busy=true
 controller=new AbortController()
 importing={twitchId,bytes:0,phase:'Downloading'}
 lastTwitchImport=null
 try{
  await download(twitchId,path,importing,controller.signal,limit)
  importing.phase='Checking'
  const [digest,date]=await Promise.all([
   digestFile(path,controller.signal),
   airDate||(!twitchCreds?'':fetchTwitchAirDate(twitchId,twitchCreds.id,twitchCreds.secret).catch(()=>''))
  ])
  if(controller.signal.aborted)throw Error('Twitch import cancelled.')
  if(reviewTitle!==null)await archive.stage({id,name:reviewTitle||'Twitch VOD '+twitchId,source:'Twitch',twitchId,digest,airDate:date})
  else await register(id,'Twitch VOD '+twitchId,path,twitchId,digest,date)
  lastTwitchImport={id:twitchId,added:true}
 }catch(e){
  const reason=controller.signal.aborted?'Twitch import cancelled.':e.code||e instanceof SyntaxError?'Could not validate or save Twitch video. Check the file and disk space.':e.message
  lastTwitchImport={id:twitchId,added:false,reason}
  if(reviewTitle===null&&state.pilot?.archive?.id===twitchId){
   state.pilot.archive.reason=reason
   try{save()}catch{note('Could not save the import result. Check storage.','warning')}
  }
  note(reason,'warning')
  try{fs.rmSync(path,{force:true})}catch{note('Could not remove the partial Twitch download. Check storage.','warning')}
 }finally{
  busy=reviewTitle!==null;importing=null;controller=null
  bus?.emit('admin','state',{at:Date.now()})
 }
 return lastTwitchImport
}
const files={'/demo-project.js':'demo-project.js','/':'index.html','/dashboard':'dashboard.html','/watch':'watch.html','/remote':'remote.html','/remote/pair':'pair.html','/pair.js':'pair.js','/icons.js':'icons.js','/sw.js':'sw.js','/style.css':'style.css','/remote.css':'remote.css','/manifest.webmanifest':'manifest.webmanifest','/app.js':'app.js','/dashboard.js':'dashboard.js','/watch.js':'watch.js','/remote.js':'remote.js','/channel-mode.js':'channel-mode.js','/channel-mode.css':'channel-mode.css','/dusk.png':'dusk.png','/geist.woff2':'geist.woff2','/geist-mono.woff2':'geist-mono.woff2','/mark.svg':'mark.svg'}
function sendFile(res,path,req){
 const size=fs.statSync(path).size
 res.setHeader('Content-Type',({html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',png:'image/png',svg:'image/svg+xml',woff2:'font/woff2',mp4:'video/mp4',webmanifest:'application/manifest+json; charset=utf-8'})[path.split('.').pop()]||'text/plain')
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
currentMode=()=>!jobs.length?'idle':testing?'test':'broadcast'
let currentQueue='',editable=false,runId=''
let activeList=[],directClock=null,positionStore,lastPlay='',lastWrite=0
function trackPlayout(final=false){
 const now=Date.now()
 if(!activeList.length)return
 const {clipPosition,remainingMs}=playback()
 const video=activeList[clipPosition-1]
 if(!video)return
 // A publisher may have stalled on the previous recording. Only advance
 // history and the bookmark after progress on this occurrence.
 const gate=relay&&playoutGate(relay.state,jobs,lastWrite,now)
 if(gate&&!gate.ready)return
 const boundary=lastPlay!==clipPosition||remainingMs>lastRemaining+500
 lastPlay=clipPosition;lastRemaining=remainingMs
 if(positionStore&&pilot?.enabled()&&(final||boundary||gate?.due)){
  void positionStore.write(relay.state.clip,now)
  lastWrite=now
 }
 if(!testing&&boundary){
  const key=recordingKey(video)
  const videos=state.videos.filter(v=>recordingKey(v)===key)
  for(const v of videos)v.lastAiredAt=now
  for(const v of state.shelf||[])if(recordingKey(v)===key)v.lastAiredAt=now
  // Invalidate older rating/caption snapshots before their next commit.
  // The filesystem requests keep a graceful shutdown alive through fsync.
  invalidateState()
  try{airHistory.write(vault.serializeState(state))}catch{historyWarning()}
  publishState({videos})
 }
}
let lastRemaining=0
const ids=list=>JSON.stringify(list.map(v=>v.id))
// Only the committed queue can supply a position. A live input or missing
// progress must never expose cues from a backup reader or an edited draft.
function playback(){
 if(!jobs.length)return {source:'idle'}
 const source=relay?.state.source||'playlist'
 const clip=relay?(source==='playlist'&&relay.state.backup==='ready'&&jobs.some(j=>advancing(j))?relay.state.clip:null):directClock?.(jobs)
 return {source,playout:clip?activeList:[],clipPosition:clip?.position,
  remainingMs:clip?.remainingMs,estimated:!!clip&&(!relay||clip.estimated)}
}
function queueFile(list){
 return list.map(v=>{
  check(!v.quarantined,'A recording failed verification. Remove or restore it and check the library.')
  try{identity(dir,v)}catch{throw Error('A recording is missing or has changed. Check the library.')}
  return "file '"+v.id+".mp4'"
 }).join('\n')+'\n'
}
function canUpdate(cache={}){
 return !!(editable&&relay&&!standby&&jobs.length&&!relay.state.pending&&
  (cache.changed??=activeList.length!==state.videos.length||activeList.some((v,i)=>v.id!==state.videos[i].id)))
}
function updateQueue(d,restore=false,proposal=null){
 check(!busy&&(restore||proposal&&editable&&relay&&!standby&&!relay.state.pending||canUpdate())&&d.review===review(),'Queue changed or unavailable. Review it again.')
 const when=d.when??'now'
 check(['now','end','time'].includes(when),'Choose when to apply the queue.')
 if(when==='time'&&pilot.enabled()&&state.pilot?.recipe?.creator)throw Error('Encore may stop when you go live. Choose Now or After this clip.')
 if(when==='time'&&!restore)check(Number.isSafeInteger(d.at)&&d.at>Date.now()&&d.at<=Date.now()+7*86400000,'Choose a future time within seven days.')
 return stageChange(d,when,restore,proposal)
}
async function stageChange(d,when,restore,proposal){
 const list=proposal||state.videos.slice(),before=ids(state.videos),key=ids(list)
 const reader=relay,began=reader.state.clip?.began
 const pending=preparingQueue=new AbortController()
 busy=true
 let nextPosition,stage,promote,commitFailed=false
 try{
  stage=await versions.stage(list,readers,note,pending.signal)
  pending.signal.throwIfAborted()
  check(!closing&&reader===relay&&(restore||jobs.length)&&!reader.state.pending&&d.review===review(),'Queue changed during preparation. Review it again.')
  if(when==='end')check(reader.state.clip?.began===began,'The clip ended during preparation. Review the current clip and try again.')
  if(when==='time'&&d.at<=Date.now()){
   if(restore){stage.cleanup();return false}
   throw Error('The switch time passed during preparation. Choose a future time.')
  }
  const persistent=when==='time'&&(pilot.enabled()||resume&&!testing)
  if(persistent&&!restore){
   state.switchPlan={before:JSON.parse(currentQueue),after:key,at:d.at,test:testing,auto:pilot.enabled()}
   save()
  }
  const replace=stage.entries.length?(...args)=>engine.replace(stage.entries,...args):(...args)=>reader.replace(stage.path,...args)
  replace(finalize=>{
   commitFailed=true
   check(!closing&&reader===relay&&before===ids(state.videos)&&!busy,'Queue changed during preparation.')
   finalize(keys=>{
    if(positionStore)nextPosition=bookmark(dir,state.pilot,list,runFps,note,keys,playhead)
   },()=>{
    if(proposal)program.commit(list,promote)
    else if(persistent)promote()
    if(persistent)delete state.switchPlan
    if(proposal||persistent)invalidateState()
   })
   commitFailed=false
  },(ok,cancelled)=>{
   if(ok){
    activeList=list;lastPlay='';positionStore=nextPosition
    currentQueue=key
    pollCache={}
    lastGuide=undefined
    if(proposal||persistent)publishState()
    else if(hasViewers())queueMicrotask(()=>sendGuide(audience.guide()))
   }
   forgetPlan()
   if(!ok)stage.cleanup()
   if(closing)return
   if(!ok){
    if(cancelled)return note('Planned queue change cancelled.')
    if(commitFailed)return note('Queue switch cancelled. The previous playlist is still playing. Check the recordings and free space.','warning')
    note('Queue switch cancelled. Check matching encoders and keyframe spacing.','warning')
    return
   }
   uncache?.()
   if(process.env.READ_AHEAD!=='0')uncache=prefetch(dir,list,()=>jobs.length>0)
   note('Updated the playing queue.')
  },{when,at:d.at,clips:list,persistent,restore,validate:async signal=>{
   commitFailed=true
   if(proposal||persistent)promote=await prepareSwitch(snapshots,()=>{
    const draft={...state,...(proposal?program.projection(list):{})}
    if(persistent)delete draft.switchPlan
    return vault.serializeState(draft)
   },signal)
   return stage.validate(signal)
  }})
  return true
 }catch(e){stage?.cleanup();if(!restore)forgetPlan();throw e}
 finally{preparingQueue=null;busy=false}
}
// Keep credentials, labels and untrusted free text outside the assistant boundary.
async function diagnostics(){
 const {freeBytes}=await storageStatus(false)
 const now=Date.now()
 const age=at=>at?Math.max(0,now-at):null
 const elapsed=state.videos.reduce((sum,v)=>sum+v.duration,0)
 const bytes=state.videos.reduce((sum,v)=>sum+v.size,0)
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
 return {app:'247',schema:1,ready:tools,twitch,mode,importing:!!importing,logSaved:activity.saved,
  queued:state.videos.length,configured:state.outputs.length,freeBytes,playlistBytes:bytes,durationSeconds:elapsed,
  playbackIncidents,buffer:source?.buffer,
  quality:source?.quality,liveConfigured:!!state.live,source:source?.source||(!jobs.length?'idle':state.live?'waiting':'playlist'),
  live:source?.live||'inactive',switches:source?.switches||0,sourceAgeMs:age(source?.changed),
  outputs:jobs.map(j=>({status:j.status,frame:j.frame||null,outputUs:j.outputUs||null,
   missed:j.missed||0,awaitingReceiver:!!j.awaitingReceiver,issues:j.issues,peakDriftMs:j.peakDriftMs,delivery:j.delivery,checkedAgeMs:age(j.checked),degraded:!!j.degraded,rate:j.rate,fps:j.fps||null,progressAgeMs:age(j.updated),retries:j.retries,retryInMs:j.nextRetry?Math.max(0,j.nextRetry-now):null})),
  recent}
}
// Bind the dashboard review to this process and the exact private routing configuration.
const reviewKey=randomUUID()
function review(){
 return createHmac('sha256',reviewKey).update(JSON.stringify([snapshot(),state.outputs,resume,runId,currentQueue,state.programs,state.programAutomation?.blocks===true,Object.values(state.youtubeEvents||{}).map(e=>[e.video,e.start,e.end,e.privacy,e.bound,e.paused])])).digest('hex')
}
function diskFree(){
 try{const disk=fs.statfsSync(dir);return disk.bavail*disk.bsize}catch{return null}
}
// A caption edit invalidates state, but must not force synchronous disk
// reads on the next dashboard refresh. Coalesce even cold display probes.
// Transfer changes retire the entire sample, including any late result.
// File admission always performs its own fresh checks.
function storageStatus(share){
 const sample=storageCache,age=performance.now()-sample.at
 const reuse=share&&sample.fields&&age<2000
 if(reuse&&age<1000)return sample.fields
 if(!sample.read){
  const cacheable=!busy
  let timer
  const probe=Promise.all([
   fs.promises.statfs(dir).then(d=>d.bavail*d.bsize,()=>null),
   fs.promises.access(dir+'/.upload.json').then(()=>true,()=>false)
  ]).then(([freeBytes,pausedUpload])=>{
   clearTimeout(timer)
   sample.read=null
   if(storageCache!==sample)return {freeBytes:null,pausedUpload:false}
   const fields={freeBytes,pausedUpload}
   if(cacheable&&!busy){sample.fields=fields;sample.at=performance.now()}
   return fields
  })
  // One deadline per probe. A slow disk must not pin dashboard progress
  // or queue more work on every poll. Accept the result when it arrives.
  const timeout=new Promise(resolve=>{
   timer=setTimeout(()=>resolve({freeBytes:null,pausedUpload:storageCache===sample&&!!sample.fields?.pausedUpload}),250)
  })
  sample.read=Promise.race([probe,timeout])
 }
 return reuse?sample.fields:sample.read
}
// Only cache display labels. Scan and attachment authorize against fresh roots.
let rootLabels=[],labelsExpire=0
function libraryLabels(){
 if(Date.now()>=labelsExpire){
  rootLabels=allowedRoots().map(r=>path.basename(r)||'Library')
  labelsExpire=Date.now()+30000
 }
 return rootLabels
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
function promotionReady(cache={}){
 const r=relay?.state,now=Date.now()
 return Boolean(standby&&jobs.length===(standby.active||1)&&testing===!standby.active&&
  jobs.every(j=>advancing(j,now)&&!j.degraded&&now-j.updated<2500)&&r?.backup==='ready'&&
  (r.source==='playlist'||r.source==='live'&&r.live==='healthy'&&!r.quality?.holding)&&
  !pilot.enabled()&&(cache.matchesStandby??=standby.snapshot===snapshot()))
}
function rememberBroadcast(){
 if(!resume||state.broadcast===true)return
 state.broadcast=true
 // An unrelated later save must never arm a start that was rejected.
 try{save()}catch(e){state.broadcast=false;throw e}
}
function cancelFailedResume(){
 // A shutdown can interrupt async recording checks. Preserve the existing
 // intent for the next boot unless the operator explicitly requested Stop.
 if(closing||state.broadcast!==true)return
 state.broadcast=false
 delete state.switchPlan
 stop()
 try{save()}catch{note('Could not clear automatic restart. Fix storage before restarting.','error')}
}
function promote(d){
 check(d.confirm===true&&standby&&d.session===standby.session,'Confirm this standby session first.')
 check(promotionReady(),'Standby is not ready or the queue changed. Check the source and restart standby.')
 rememberBroadcast()
 const {active,expected}=standby
 standby=null;testing=false;observeIncidents??=incidents(notify)
 if(!active){
  const rehearsal=jobs[0]
  jobs=[];lastPlay=''
  rehearsal.stop()
 }
 try{publish(false,expected,state.outputs.slice(active))}
 catch(e){cancelFailedResume();throw e}
 note('Standby promoted. Check receiver playback.')
}
let runFps,pendingStart
async function broadcast(test,playlist=state.videos,scheduled=false,warm=false,subset=null,canStart=()=>true){
    check(!pendingStart&&!closing&&!serviceGate?.locked,'Playback start unavailable.')
    let active=0
    if(subset!==null){
     check(!resume&&!test&&!scheduled&&!warm&&Array.isArray(subset)&&subset.length>0&&subset.length<state.outputs.length&&subset.every((id,i)=>id===state.outputs[i].id),'Choose the first configured outputs in order and disable automatic resume.')
     active=subset.length
    }
    check(!warm||test&&!scheduled&&state.outputs.length,'Standby requires a manual local test and a configured output.')
    check(tools&&state.videos.length,'Install FFmpeg and add a clip first.')
    check(test||state.outputs.length,'Add an output first.')
    const plan=state.switchPlan,requested=playlist
    if(plan&&plan.at>Date.now()){
     check(plan.auto===scheduled&&plan.test===test&&plan.after===ids(playlist)&&process.env.SHARED_READER!=='0','Scheduled playlist changed. Stop and review the queue.')
     const byId=new Map()
     for(const video of state.videos)if(!byId.has(video.id))byId.set(video.id,video)
     playlist=plan.before.map(id=>byId.get(id))
     check(playlist.length&&playlist.every(Boolean),'Check the scheduled recordings.')
    }else forgetPlan()
    playlist=playlist.slice()
    const [, ,num,den]=playlist[0]?.profile?.split('/')||[]
    const expected=Number(num)/Number(den)
    const recipe=state.pilot?.recipe
    const remember=scheduled&&recipe?.resumePosition&&state.pilot.session
    check(!remember||process.env.SHARED_READER!=='0'&&expected>0,'Resume requires the shared reader and a known frame rate.')
    const position=remember?bookmark(dir,state.pilot,playlist,expected,note,undefined,playhead):null
    const saved=position?.restore()
    const first=saved?(saved.index+(saved.frame?1:0))%playlist.length:0
    const ordered=first?playlist.slice(first).concat(playlist.slice(0,first)):playlist
    let queue
    if(ordered.length>=512&&!busy){
     // Keep edits locked while yielding to disk I/O. Stop and shutdown can
     // still interrupt the scan. Never commit a stale or expired start.
     const reviewed=review()
     pendingStart=new AbortController()
     busy=true
     try{
      queue=await prepareQueue(dir,ordered,pendingStart.signal)
      check(!closing&&!jobs.length&&canStart()&&reviewed===review(),'Playback changed during preparation. Review it again.')
     }finally{pendingStart=null;busy=false}
    }else queue=queueFile(ordered)
    const alternate=state.outputs.some(o=>o.rate)
    check(!alternate||!state.live&&!warm&&!active&&!remember,'Prepared versions require playlist input without standby, staged rollout or position resume.')
    const folders=alternate?versions.queues(ordered,state.outputs):null
    fs.writeFileSync(dir+'/queue.txt',queue)
    if(!test&&!scheduled)rememberBroadcast()
    positionStore=position
    runFps=expected
    if(saved)note('Resuming recording '+(saved.index+1)+' near '+Math.floor(saved.frame/expected)+'s.')
    currentQueue=ids(playlist);runId=randomUUID();pollCache={}
    editable=!active&&!warm&&(!scheduled||!!recipe?.continuous&&recipe.order==='playlist'&&!recipe.limit)
    testing=test
    observeIncidents=test?null:incidents(notify)
    if(alternate||remember||active||warm||state.live||process.env.SHARED_READER==='1'||editable&&process.env.SHARED_READER!=='0')
     engine=createEngine(note,rebuildPlayback,{incidents:playbackIncidents,
      onFault:(reason,error,exitCode)=>crash.capture(dir,appVersion,'playback',reason,{error,exitCode,mode:currentMode()})})
    if(alternate){
     for(const {rate=0} of state.outputs)if(!readers.has(rate)){
      readers.set(rate,engine.reader(folders.get(rate)||dir,null,[],expected,playlist))
     }
     relay=readers.values().next().value
    }else if(engine)relay=engine.reader(dir,state.live,state.qualityPolicy,expected,playlist,test&&!scheduled&&!warm,saved)
    if(state.switchPlan){
     try{
      const pending=await updateQueue({when:'time',at:plan.at,review:review()},true)
      check(!closing&&canStart(),'Playback changed during preparation. Review it again.')
      if(pending===false){
       // The switch fell due during validation. No sender has started.
       // Use the same reviewed playlist as a restart after the due time.
       stopReaders()
       return broadcast(test,requested,scheduled,warm,subset,canStart)
      }
     }
     catch(e){stopReaders();throw e}
     note('Restored scheduled switch.')
    }
    standby=warm||active?{active,session:randomUUID(),snapshot:snapshot(),expected}:null
    activeList=playlist;lastPlay=''
    directClock=relay?null:createPlayoutClock(playlist)
    broadcastStartedAt=test?0:Date.now()
    publish(test,expected,active?state.outputs.slice(0,active):state.outputs)
    bus?.emit('admin','state',{at:Date.now()})
    if(hasViewers())sendGuide(audience.guide())
    uncache?.()
    if(process.env.READ_AHEAD!=='0')uncache=prefetch(dir,playlist,()=>jobs.length>0)
}
function publish(test,expected,outputs){
    const local=readers.size?[...readers.keys()].map(rate=>({name:'Local test · '+(rate||'original'),rate})):[{name:'Local test'}]
    for(const o of test?local:outputs){
      const label=test?'local test':'destination '+(jobs.length+1)
      const start=engine?.publish||supervise
      jobs.push(start(o,dir,readers.get(o.rate||0)||relay,(message,level)=>note(label+' • '+message,level),j=>{jobs=jobs.filter(x=>x!==j)},releaseIfFailed,expected))
      note('Started '+label)
    }
}
let pilot,interval,twitchCreds=null,twitchAPI=null
if(!hosted){
 const {autopilot,discoverer}=await import('./src/workflow.mjs')
 const {TWITCH_CLIENT_ID:id,TWITCH_CLIENT_SECRET:secret}=process.env
 delete process.env.TWITCH_CLIENT_SECRET
 if(id&&secret)twitchCreds={id,secret}
 twitchAPI=id&&secret?discoverer(id,secret):null
 pilot=autopilot({state,save,note,stop,cancel:()=>controller?.abort(),play:(test,list,canStart)=>broadcast(test,list,true,false,null,canStart),
  clearPosition:()=>{
   playhead.cancel()
   try{fs.rmSync(dir+'/playhead.json',{force:true})}catch{note('Could not remove the inactive position file.','warning')}
  },
  inspect:()=>({closing,busy:busy||!!state.switchPlan,running:!!jobs.length||!!pendingStart,ready:tools,shared:process.env.SHARED_READER!=='0',get free(){return diskFree()}}),
  watch:twitchAPI?login=>twitchAPI(login,true):null,discover:twitch?twitchAPI:null,ingest:importTwitch})
}
function isAvailable(v){
 try{
  identity(dir,v)
  for(const rate of readers.keys())if(rate&&!versions.find(v,rate))return false
  return true
 }catch{return false}
}
const editorial=hosted?null:createEditorial({dir,state,review,isAvailable,store:{
 ...snapshots,
 serialize(video,fields){
  // Do not expose pending captions to the dashboard or other saves.
  const update=list=>list.map(v=>v===video?{...v,...fields}:v)
  return vault.serializeState({...state,videos:update(state.videos),shelf:update(state.shelf)})
 },
 publish(change){
  invalidateState()
  publishState(change)
 }
}})
const program=hosted?null:createProgram({state,save,reset:library.reset,audience,note,isAvailable,
 runtime:()=>{
  const p=playback(),position=p.clipPosition
  const extra=state.videos.at(-1)
  const offer=extra?.archiveId&&[...readers.keys()].every(rate=>!rate||versions.find(extra,rate))&&activeList.length>=2&&activeList.length+1===state.videos.length&&activeList.every((v,i)=>v.id===state.videos[i].id)?extra:null
  return {position,offer,current:p.playout?.[position-1],occurrence:relay?.state.clip?.began,remaining:p.remainingMs,
   running:!!jobs.length,testing:!!testing,armed:pilot.enabled(),editable:!!(jobs.length&&editable&&relay&&!standby&&relay.state.backup==='ready'&&p.source==='playlist'),
   locked:busy||!!state.switchPlan||!!relay?.state.pending,changed:canUpdate(pollCache),review:pollCache.review??=review()}
 },
 switchAtEnd:list=>updateQueue({review:review(),when:'end'},false,list)})
const archive=hosted?null:createArchive({state,dir,save,digestFile,diskFree,register,note,
 isLive:login=>twitchAPI(login,true),
 fetchVods:login=>fetchTwitchVods(login,twitchCreds?.id,twitchCreds?.secret),
 ingest:(id,date,title)=>importTwitch(id,vodLimit,date,title)})
async function archiveJob(task){
 check(!busy&&!state.switchPlan&&!relay?.state.pending,'Wait for the current transfer or scheduled switch.')
 busy=true
 try{return await task()}finally{busy=false;pollCache={};bus.emit('admin','state',{at:Date.now()})}
}
const nativeCodex=!hosted&&!origin&&bind==='127.0.0.1'&&process.env.OPEN_247==='1'&&installed('codex')
let connecting=false
const handleAssistant=hosted?null:assistant(dir,diagnostics,nativeCodex)
// Desktop downloads carry their exact Git revision instead of the website and development tree.
const desktopRevision=!origin&&!hosted&&fs.existsSync('docs/revision.txt')?fs.readFileSync('docs/revision.txt','utf8').trim():null
if(desktopRevision!==null&&!/^[a-f0-9]{40}$/.test(desktopRevision))throw Error('Invalid desktop revision')
let newsletter
if(hosted&&process.env.NEWSLETTER_ENABLED==='1'){
 const {settings,openNewsletter}=await import('./src/newsletter.mjs')
 newsletter=await openNewsletter(dir,settings(process.env))
}
const renderSite=origin||desktopRevision?null:(await import('./src/site.mjs')).site(hosted,newsletter)
const server=http.createServer(async(req,res)=>{
 const url=req.url.split('?')[0],post=req.method==='POST'
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 const film=hosted&&['/','/docs','/docs/'].includes(url)&&[process.env.WINDOWS_TUTORIAL_ID,process.env.LINUX_TUTORIAL_ID].some(id=>/^[\w-]{11}$/.test(id||''))
 res.setHeader('Content-Security-Policy',"default-src 'self'; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"+(film?"; frame-src https://www.youtube-nocookie.com":''))
 const json=(o,status=200)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(o))}
 const isRemoteSurface=u=>u==='/remote'||u==='/state.js'||u==='/remote.js'||u==='/remote.css'||u==='/icons.js'||u==='/sw.js'||u==='/manifest.webmanifest'||u==='/style.css'||u==='/geist.woff2'||u==='/geist-mono.woff2'||u==='/mark.svg'||u==='/epg.xml'||u==='/api/state'||u==='/api/events'||u==='/api/start'||u==='/api/stop'||u==='/api/move'||u==='/api/queue'||u==='/api/stinger'||u==='/api/cues'||u==='/api/cues/pin'||u==='/api/cues/restore'||u==='/api/affiliate/preview'||u==='/api/sponsors/trigger'||u==='/api/sponsors/clear'||u==='/api/sponsors/config'||u==='/api/sponsors/restore'||u==='/api/hotspots/track'||u==='/api/twitch'||u==='/api/retry'||u==='/api/workflow'||u.startsWith('/api/audience/')
 const isPublicSurface=u=>u==='/watch'||u==='/watch.js'||u==='/icons.js'||u==='/epg.xml'||u==='/style.css'||u==='/mark.svg'||u==='/geist.woff2'||u==='/geist-mono.woff2'||u.startsWith('/api/public/')||u.startsWith('/go/')||u.startsWith('/captions/')
 const isPairSurface=u=>u==='/remote/pair'||u==='/pair.js'||u==='/icons.js'||u==='/remote.css'||u==='/mark.svg'||u==='/geist.woff2'||u==='/geist-mono.woff2'||u==='/api/remote/claim'||u==='/api/remote/poll'
 const isLoopbackPeer=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
 const isLoopbackHost=!origin&&!hosted&&isLoopbackPeer&&['localhost','127.0.0.1'].some(h=>req.headers.host===h+':'+port)
 let tracked=false
 try{
  if(url==='/api/maintenance'){
   if(!post||!serviceGate||!isLoopbackHost||req.headers.origin||req.headers['x-247']!=='1'||!serviceGate.authorized(req))return json({},404)
   let size=0
   const chunks=[]
   for await(const chunk of req){
    size+=chunk.length
    if(size>maxPatch)return json({},413)
    chunks.push(chunk)
   }
   try{
    const outcome=serviceGate.change(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    return json(outcome,outcome.ready?200:409)
   }catch{return json({ready:false,reason:'Maintenance request rejected.'},400)}
  }
  if(serviceGate&&(post||url.startsWith('/go/'))){
   if(serviceGate.locked)return json({error:'Finishing an update. Try again shortly.'},503)
   tracked=true
   serviceGate.enter()
  }
  if(origin&&req.headers.host!==new URL(origin).host)return json({},403)
  if(!origin&&!hosted&&!isLoopbackHost){
    // Zero-trust LAN / Tailscale mode when bound to 0.0.0.0:
    // Unpaired devices on Wi-Fi can only reach pairing handshake or public /watch TV Guide.
    if(bind==='127.0.0.1')return json({},403)
    const pairedLan=pairing?.verifyRequest(req)
    if(!isPairSurface(url)&&!isPublicSurface(url)&&!(pairedLan&&isRemoteSurface(url)))return json({error:'Pair this device from Mission Control first.'},401)
  }
  if(/^Bearer /i.test(req.headers.authorization||'')&&url!=='/mcp'&&!(pairing?.verifyRequest(req)&&isRemoteSurface(url)))return json({},403)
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
    if(isPairSurface(url)){} // Fragment pairing handshake allowed before cookie exists
    else{
      const pairedRemote=pairing?.verifyRequest(req)
      if(!authorized(req.headers.authorization)&&!(pairedRemote&&isRemoteSurface(url))){
        res.setHeader('WWW-Authenticate','Basic realm="247"')
        return json({},401)
      }
      if(url==='/'){res.writeHead(302,{Location:'/dashboard'});return res.end()}
    }
  }
  const reqOrigin=req.headers.origin
  const expectedOrigin=origin||(req.headers.host?(req.socket.encrypted?'https://':'http://')+req.headers.host:'http://127.0.0.1:'+port)
  if(post&&(req.headers['x-247']!=='1'||(!hosted&&reqOrigin&&reqOrigin!==expectedOrigin)))return json({},403)
  if(url==='/api/sharing'){
   if(!sharing||!isLoopbackHost)return json({},404)
   if(req.method==='GET')return json(sharing.view())
   if(!post||reqOrigin!==expectedOrigin||req.headers['content-type']?.split(';')[0]!=='application/json')return json({},403)
  }
  if(url==='/api/newsletter'){
    if(!post||!newsletter)return json({},404)
    if(reqOrigin!==newsletter.origin||req.headers['content-type']?.split(';')[0]!=='application/json')return json({},403)
    let body=''
    req.setEncoding('utf8')
    for await(const chunk of req){body+=chunk;if(body.length>1024)return json({},413)}
    let input
    try{input=JSON.parse(body)}catch{return json({},400)}
    try{
      const result=await newsletter.handle(input)
      return json(result.body,result.status)
    }catch{return json({ok:false},503)}
  }
  if(!hosted||!process.env.SITE_URL||url.startsWith('/api/'))res.setHeader('X-Robots-Tag','noindex, nofollow')
  if(isLoopbackHost&&serviceGate?.serve(req,res))return
  if(desktopRevision&&!post){
    if(url==='/'||url==='/source'){
      const location=url==='/'?'/dashboard':'https://github.com/itsanderz/247ctrl/archive/'+desktopRevision+'.tar.gz'
      res.writeHead(302,{Location:location,'Referrer-Policy':'no-referrer'})
      return res.end()
    }
    if(url==='/setup-skill.md')return sendFile(res,'skills/setup-247/SKILL.md')
    if(url==='/operate-skill.md')return sendFile(res,'skills/operate-247/SKILL.md')
    if(['/llms.txt','/llm.txt','/LLM.txt','/llms-full.txt'].includes(url)){
      res.setHeader('Content-Type','text/plain; charset=utf-8')
      const links='# 247ctrl desktop\n\n[Setup](/setup-skill.md) · [Operations](/operate-skill.md) · [Guide](/docs.md) · [API](/openapi.json) · [Source](/source)\n'
      return res.end(url==='/llms-full.txt'?links+'\n'+fs.readFileSync('docs/guide.md','utf8'):links)
    }
    if(['/app.js','/dusk.png','/dashboard-preview.png'].includes(url))return json({},404)
  }
  if(['GET','HEAD'].includes(req.method)&&renderSite?.(req,res,url))return
  if(!post&&!origin&&!desktopRevision&&['/channel.js','/signal.svg','/agents.js','/countdown.js','/creator.css','/pseo.css','/tools-pseo.js'].includes(url))return sendFile(res,'public'+url)
  if(!hosted&&url==='/api/join')return json({},404)
  if(!hosted&&!post&&url==='/api/desk'){
   const variants=await versions.stats()
   const p=playback(),clip=p.playout?.[p.clipPosition-1]||(!jobs.length?state.videos[0]:null)
   const delivery=desk.view(clip)
   delivery.outputs.forEach((item,i)=>{if(youtubeOutput(state.outputs[i]))item.youtube=youtubeEvents.view(item.id)})
   return json({...delivery,...chatState(),review:review(),variants,canPrepare:!busy&&(!jobs.length||editable)&&!state.switchPlan&&!relay?.state.pending,locked:!!(busy||jobs.length||pilot.enabled()),
    preview:clip?.name||'',watching:state.pilot?.recipe?.creator||'',channels:{twitch:state.settings.chatVotingChannel,kick:state.settings.kickChatChannel,youtube:state.settings.youtubeLiveChatId}})
  }
  if(!hosted&&!post&&url==='/api/chat')return json(chatState())
  if(!hosted&&!post&&url==='/api/program')return json(program.view(new URLSearchParams(req.url.split('?')[1]).get('status')==='1'))
  if(!hosted&&!post&&url.startsWith('/api/editorial/draft/')){
   const draft=editorial.text(url.split('/').at(-1))
   res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'})
   return res.end(draft)
  }
  if(!hosted&&!post&&url.startsWith('/api/editorial/media/')){
   const v=[...state.videos,...state.shelf].find(x=>x.id===url.split('/').at(-1)&&!x.quarantined)
   check(v,'Recording unavailable.')
   return sendFile(res,identity(dir,v).path,req)
  }
  if(!hosted&&!post&&url==='/api/archive')return json({...archive.view(),busy,roots:libraryLabels(),twitch:!!twitchCreds&&twitch})
  if(!hosted&&!post&&url.startsWith('/api/archive/media/'))return sendFile(res,archive.media(url.split('/').at(-1)),req)
  if(!hosted&&!post&&url==='/api/workflow')return json(pilot.view())
  if(!hosted&&!post&&['/state.js','/launch.js','/intake.js','/workflow.js','/workflow.css','/archive.js','/archive.css'].includes(url))return sendFile(res,'public'+url)
  if(!post&&!origin&&url==='/docs.md')return sendFile(res,'docs/guide.md')
  if(!post&&!origin&&['/docs','/docs/','/docs.css','/docs.js','/dashboard-preview.png'].includes(url)){
    return sendFile(res,url==='/docs'||url==='/docs/'?'public/docs.html':'public'+url)
  }
  if(!post&&!origin&&url==='/deploy'){
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self' https:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    res.setHeader('Referrer-Policy','no-referrer')
    return sendFile(res,'deploy/index.html')
  }
  if(!post&&!origin&&['/deploy.js','/deploy.css','/payload.js','/providers-ui.js'].includes(url))return sendFile(res,'deploy'+url)
  if(!post&&!origin&&url==='/api/providers')return json({providers:getHostingProviders(),oneLineInstall:ONE_LINE_INSTALL,support:SUPPORT_LINKS})
  if(!post&&Object.hasOwn(files,url)&&(!origin||fs.existsSync('public/'+files[url]))&&!(hosted&&['/dashboard','/watch','/remote','/remote/pair','/pair.js','/watch.js','/remote.js','/remote.css','/sw.js','/manifest.webmanifest','/channel-mode.js','/channel-mode.css'].includes(url))){
    if(url==='/sw.js')res.setHeader('Service-Worker-Allowed','/')
    return sendFile(res,'public/'+files[url])
  }
  if(!post&&url==='/license')return sendFile(res,'LICENSE')
  if(!post&&!origin&&url==='/install.sh'&&fs.existsSync('install.sh')){
    res.writeHead(200,{'Content-Type':'text/x-shellscript; charset=utf-8'})
    return res.end(fs.readFileSync('install.sh'))
  }
  if(!post&&url==='/source'){
    const members=origin?['src/studio.mjs','src/reliability.mjs','src/intake.mjs','src/obs.mjs','src/workflow.mjs','src/variety.mjs','src/archive.mjs','src/archive-media.mjs','src/whisper-setup.mjs','src/archive-search.mjs','src/editorial.mjs','src/engine.mjs','src/incident-context.mjs','src/maintenance.mjs','src/scheduling.mjs','bin/build-fit.mjs','bin/fit.cpp','bin/fit.wasm','src/program.mjs','src/operations.mjs','src/channel-services.mjs','src/youtube-events.mjs','src/renditions.mjs','watch-channel.mjs','src/assistant.mjs','src/diagnostic-tools.mjs','src/vault.mjs','src/conform.mjs','src/bus.mjs','src/stinger.mjs','src/audience.mjs','src/platforms.mjs','src/library.mjs','src/analyze.mjs','src/manifest.mjs','src/qr.mjs','bin/build-wasm.mjs','bin/build-qr.mjs','bin/build-rank.mjs','bin/rank.cpp','bin/rank.wasm','bin/qr-encode.cpp','bin/qr-encode.wasm','src/epg.mjs','src/crash.cjs','src/sharing.mjs','src/cues.mjs','src/affiliate.mjs','src/rotator.mjs','src/providers.mjs','src/captions.mjs','src/hotspots.mjs','src/pairing.mjs','server.js','src/supervisor.js','src/continuity.mjs','src/links.mjs','prepare.mjs','src/relay.js','src/playlists.mjs','src/playout.mjs','src/twitch.js','package.json','LICENSE','public']:JSON.parse(fs.readFileSync('docs/source.json'))
    if(!origin)for(const name of members)check(fs.lstatSync(name).isFile(),'Missing source file.')
    res.writeHead(200,{'Content-Type':'application/gzip','Content-Disposition':'attachment; filename="247.tar.gz"'})
    const tar=spawn('tar',['-czf','-',...members],{env:{...process.env,COPYFILE_DISABLE:'1'}})
    tar.stdout.pipe(res);return
  }
  if(!post&&url==='/api/site')return json({hosted,community:link('COMMUNITY_URL'),coffee:link('COFFEE_URL')||SUPPORT_LINKS.coffee,twitchSupport:link('TWITCH_SUPPORT_URL')||SUPPORT_LINKS.twitch,sponsor:link('SPONSOR_URL'),repo:link('REPO_URL')||SUPPORT_LINKS.repo})
  if(!origin&&!post&&url==='/community')return sendFile(res,'public/community.html')
  if(!origin&&!post&&url==='/community.js')return sendFile(res,'public/community.js')
  if(!origin&&!post&&url==='/roadmap')return sendFile(res,'docs/roadmap.md')
  if(!origin&&!post&&url==='/changes')return sendFile(res,'CHANGELOG.md')
  if(!origin&&!post&&url==='/known-issues')return sendFile(res,'docs/KNOWN_ISSUES.md')
  if(!origin&&!post&&url==='/openapi.json'){
    res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'})
    return res.end(fs.readFileSync('openapi.json'))
  }
  if(!origin&&!post&&url==='/sdk/client.mjs')return sendFile(res,'sdk/client.mjs')
  if(!origin&&!post&&url==='/sdk/client.py')return sendFile(res,'sdk/client.py')
  if(!hosted&&!post&&url==='/api/crash-report'){
    const d=await diagnostics()
    const metric=n=>Number.isFinite(n)?Math.round(n):null
    const bundle={
      schema:'247ctrl.crash.v1',
      version:appVersion,
      generatedAt:new Date().toISOString(),
      runtime:{node:process.version,platform:process.platform,arch:process.arch,uptimeSec:Math.round(process.uptime())},
      crashes:crash.history(dir).map(({at,...item})=>({...item,hoursAgo:Math.max(0,Math.floor((Date.now()-at)/3600000))})),
      diagnostics:{mode:d.mode,ready:!!d.ready,queued:d.queued,configured:d.configured,
       outputs:d.outputs.map(o=>({fps:metric(o.fps),retries:metric(o.retries),degraded:!!o.degraded})),
       recent:d.recent.slice(0,8).map(e=>e.event),
       incidents:playbackIncidents.slice(0,5).map(e=>({
        kind:['engine-error','engine-exit','engine-timeout','playback-loop','dashboard-loop','publisher-audio','publisher-video','queue-commit','queue-rollback'].includes(e.kind)?e.kind:'other',
        ms:metric(e.ms),reserveMs:metric(e.reserveMs),rssMiB:metric(e.rssMiB),cpuPct:metric(e.cpuPct)}))},
      rotatorEnabled:Boolean(state.rotator?.enabled),
      rotatorSlotsCount:(state.rotator?.slots||[]).length,
      cuesCount:Object.values(state.cues||{}).reduce((s,l)=>s+(l?.length||0),0),
      captionedClips:state.videos.filter(v=>v.hasCaptions).length,
      knownIssuesUrl:'https://github.com/itsanderz/247ctrl/blob/main/docs/KNOWN_ISSUES.md'
    }
    res.setHeader('Content-Disposition','attachment; filename="247-crash-report.json"')
    return json(bundle)
  }
  if(!hosted&&!post&&url==='/api/report'){
    res.setHeader('Content-Disposition','attachment; filename="247-health.json"')
    return json(await diagnostics())
  }
  if(!hosted&&!post&&url==='/api/receivers')return json(receiptsLog.view())
  if(!hosted&&!post&&url==='/api/logs'){
    res.setHeader('Content-Disposition','attachment; filename="247-activity.json"')
    return json(await activity.snapshot())
  }
  if(!origin&&!post&&url==='/setup-prompt')return sendFile(res,'docs/SETUP.txt')
  if(!hosted&&!origin&&req.method==='GET'&&url==='/api/diagnostics')return json(await diagnostics())
  if(!hosted&&!post&&url==='/api/health')return json({app:'247',ready:tools,twitch},tools?200:503)
  if(!hosted&&!post&&url==='/api/events'){bus.subscribe('admin',req,res,{at:Date.now()});return}
  if(!hosted&&!post&&url==='/api/public/events'){
   if(hasViewers()>=bus.maxClients)return json({},503)
   const rail=new URLSearchParams(req.url.split('?')[1]).get('rail')==='24'
   const g=audience.guide()
   bus.subscribe(rail?'rail':'public',req,res,rail?watchGuide(g):g)
   return
  }
  if(!hosted&&!post&&url==='/api/public/guide')return json(audience.guide())
  if(!hosted&&!post&&url==='/api/public/epg'){
   if(new URLSearchParams(req.url.split('?')[1]).get('hours')==='24')return json(audience.epg(true))
   const reply=publicSchedule()
   reply.body??=Buffer.from(JSON.stringify(reply.schedule))
   res.writeHead(200,{'content-type':'application/json'})
   return res.end(reply.body)
  }
  if(!hosted&&!post&&url==='/epg.xml'){
    const guide=audience.epg(true)
    res.writeHead(200,{'Content-Type':'application/xml; charset=utf-8','X-247-Guide-Truncated':String(guide.truncated)})
    return res.end(renderXmltv(guide))
  }
  if(!hosted&&!post&&url.startsWith('/captions/')&&url.endsWith('.vtt')){
    const vid=decodeURIComponent(url.slice(10,-4))
    const v=state.videos.find(x=>x.id===vid)
    const vttPath=captionFile(v)
    if(!vttPath)return json({error:'Captions not found.'},404)
    res.writeHead(200,{'Content-Type':'text/vtt; charset=utf-8'})
    return res.end(fs.readFileSync(vttPath))
  }
  if(!hosted&&!post&&url.startsWith('/api/public/captions/')){
    const vid=decodeURIComponent(url.slice(21))
    const v=state.videos.find(x=>x.id===vid)
    const vttPath=captionFile(v)
    if(!vttPath)return json({videoId:vid,cues:[]})
    try{return json({videoId:vid,vttUrl:'/captions/'+encodeURIComponent(vid)+'.vtt',cues:parseCaptions(fs.readFileSync(vttPath,'utf8'))})}
    catch{return json({videoId:vid,cues:[]})}
  }
  if(!hosted&&!post&&url==='/api/sponsors/report.csv'){
    res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="247-brand-report.csv"'})
    return res.end(exportBrandReportCsv(state.rotator?.slots||[],state.settings))
  }
  if(!hosted&&!post&&url.startsWith('/go/')){
    const cueId=decodeURIComponent(url.slice(4))
    const qRegion=new URL(req.url,'http://x').searchParams.get('region')||''
    const viewerRegion=detectViewerRegion(req.headers,qRegion)
    if(cueId.startsWith('rot-')){
      const slotId=cueId.slice(4)
      const slot=(state.rotator?.slots||[]).find(s=>s.id===slotId)
      if(!slot)return json({error:'Sponsor link not found.'},404)
      const geo=resolveGeoDestination(slot.url,state.settings,viewerRegion)
      const dest=geo.resolvedUrl||slot.url
      if(!dest||!/^https:\/\/[^\s]+$/i.test(dest))return json({error:'Sponsor slot has no valid HTTPS destination.'},404)
      await rotator.recordClick(slot,geo.region)
      res.writeHead(302,{Location:dest,'Referrer-Policy':'no-referrer','X-247-Region':geo.region})
      return res.end()
    }
    let stored=null,owner
    for(const [id,list] of Object.entries(state.cues||{})){
      const found=list.find(c=>c.id===cueId)
      if(found){stored=found;owner=id;break}
    }
    const pinned=audience.getPinnedCue()
    const targetCue=stored||(pinned&&pinned.id===cueId?pinned:null)
    if(!targetCue)return json({error:'Drop link not found.'},404)
    const geo=resolveGeoDestination(targetCue.url,state.settings,viewerRegion)
    const dest=geo.resolvedUrl||targetCue.url
    if(!dest||!/^https:\/\/[^\s]+$/i.test(dest))return json({error:'Drop has no valid HTTPS destination.'},404)
    if(stored){
      await edits.edit(({cues})=>{
       const list=cues[owner]?.slice()||[]
       const index=list.findIndex(c=>c.id===cueId&&c.url===stored.url)
       check(index>=0,'Drop link changed. Refresh the guide.')
       const cue=list[index],region=geo.region
       list[index]={...cue,clicks:(Number(cue.clicks)||0)+1,
        clicksByRegion:{...cue.clicksByRegion,[region]:(Number(cue.clicksByRegion?.[region])||0)+1}}
       return {patch:{cues:{...cues,[owner]:list}},change:{cues:owner}}
      })
    }
    res.writeHead(302,{Location:dest,'Referrer-Policy':'no-referrer','X-247-Region':geo.region})
    return res.end()
  }
  if(!hosted&&!post&&url==='/api/manifest'){
    res.setHeader('Content-Disposition','attachment; filename="channel.247.json"')
    return json(exportManifest(state))
  }
  if(!hosted&&!post&&url==='/api/library'){
    const roots=allowedRoots()
    check(roots.length,'Set MEDIA_LIBRARY_DIRS to browse a read-only local library.')
    const idx=Math.max(0,Math.min(roots.length-1,Number(new URL(req.url,'http://x').searchParams.get('root')||0)))
    const offset=Number(new URL(req.url,'http://x').searchParams.get('offset')||0)
    check(Number.isSafeInteger(offset)&&offset>=0,'Choose a valid folder page.')
    return json(await scanLibraryRoot(roots[idx],state.videos[0]?.profile||null,120,probeAny,offset))
  }
  if(!hosted&&!post&&url==='/api/twitch/vods'){
    check(twitchCreds,'Configure TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET on the server to browse Twitch VODs.')
    const login=new URL(req.url,'http://x').searchParams.get('login')||''
    return json(await fetchTwitchVods(login,twitchCreds.id,twitchCreds.secret))
  }
  if(!hosted&&!post&&url==='/api/coop/status'){
    check(twitchCreds,'Configure TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET to check a Co-Op roster.')
    return json(await checkCoopRoster(state.settings?.coopRoster||[],twitchCreds.id,twitchCreds.secret))
  }
  if(!hosted&&!post&&url==='/api/state'){
    const revision=req.headers['x-247-library']
    const deltas=revision&&req.headers['x-247-delta']==='1'
    const storage=await storageStatus(deltas&&!busy)
    const youtubeCount=state.outputs.filter(o=>/^rtmps?:\/\/(?:[\w-]+\.)*youtube\.com(?::\d+)?\//i.test(o.url||'')).length
    const hasYouTube=youtubeCount>0
    const yt=hasYouTube&&jobs.length&&!testing?youtubeLifecycleStatus(broadcastStartedAt):{warning:false,message:''}
    // The opt-in dashboard clients keep their last complete library. Other
    // callers still receive a standalone snapshot including all EPG slots.
    const fields=deltas?library.snapshot(revision):revision===stateRevision?{}:library.snapshot()
    // Older delta clients know only the library revision. Omit configuration
    // solely when the caller confirms it has this exact saved state as well.
    const settings=deltas&&req.headers['x-247-state']===stateRevision?{}:{
     settings:state.settings,epg:revision?{blocks:state.epgBlocks}:audience.epg(),
     rotator:state.rotator,outputs:state.outputs.map(({name,id,rate,sync})=>{
      const e=state.youtubeEvents[id]
      return {name,id,...(rate?{rate}:{}),...(sync?{sync}:{}),...(e?{youtube:{start:e.start,end:e.end,privacy:e.privacy,status:e.status}}:{})}
     }),
     qualityPolicy:state.qualityPolicy||[],amazonStorefronts:Object.keys(AMAZON_STOREFRONTS)
    }
    return json({
     ...fields,...settings,libraryRevision:deltas?library.revision:revision?stateRevision:undefined,
     stateRevision:deltas?stateRevision:undefined,
     alerts,alertBacklog:delivery?.count||0,webhook:!!webhook,queueChanged:canUpdate(pollCache),serverTime:Date.now(),
     queueEditable:!!(editable&&relay&&!standby&&jobs.length&&!relay.state.pending&&!busy&&relay.state.backup==='ready'),
     review:pollCache.review??=review(),...storage,resume,armed:pilot.enabled(),
     standby:standby?{active:standby.active,session:standby.session,ready:promotionReady(pollCache)}:null,
     demo:state.demo?.ids?.length===state.videos.length&&state.demo.ids.every((id,i)=>state.videos[i].id===id)?state.demo:null,
     localOBS:!origin&&bind==='127.0.0.1',watching:state.pilot?.recipe?.creator||'',
     mode:jobs.length?(testing?'test':'broadcast'):'idle',importing,twitch,lastTwitchImport,canBrowseTwitch:!!twitchCreds,
     liveConfigured:Boolean(state.live),relay:relay?.state,jobs,events:events.slice(0,40),logSaved:activity.saved,tools,
     audience:audience.guide(),activeSponsor:rotator.currentActive(),pairedRemotes:pairing.list(),
     pendingApprovals:pairing.pendingApprovals(),requireRemoteApproval:pairing.requireApproval,
     chatVoterStatus,chatHubStatus,
     youtubeOnly:hasYouTube&&youtubeCount===state.outputs.length,
     libraryRoots:libraryLabels(),youtubeWarning:yt.warning?yt.message:''
    })
  }
  if(!hosted&&!post&&url.startsWith('/video/')){
    const v=state.videos.find(x=>x.id===url.slice(7));if(v)return sendFile(res,dir+'/'+v.id+'.mp4',req)
  }
  if(!post||(hosted&&!['/api/join','/api/feedback'].includes(url)))return json({},404)
  const record=isLoopbackHost&&reqOrigin===expectedOrigin&&sharing?.begin()
  function measure(feature){
   if(feature&&record)res.once('finish',()=>record(feature,res.statusCode>=200&&res.statusCode<300))
  }
  if(url==='/api/upload')measure('upload')
  if(url==='/api/demo'){
   if(!isLoopbackHost||bind!=='127.0.0.1'||reqOrigin!==expectedOrigin)return json({},403)
   check(!busy,'Wait for the current transfer.')
   await importDemo(req,res)
   return json({ok:true})
  }
  if(url==='/api/chunk'||url==='/api/upload')storageCache={}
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
    // The welcome screen promises a private first clip. A stale chooser
    // must never stage a recording in an existing or active channel.
    if('x-first-review' in req.headers){
      check(preset==='conform'&&req.headers['x-first-review']===review()&&
       !jobs.length&&!state.videos.length&&!state.outputs.length&&!state.live&&
       !pilot.enabled()&&!fs.existsSync(dir+'/.upload.json'),
       'Your channel changed. No file was added. Review the control room before uploading.')
    }
    check(['original','1080','720','conform'].includes(preset),'Unknown preparation mode.')
    check(preset==='original'||preset==='conform'||(!jobs.length&&!pilot.enabled()),'Stop playout and pause Autopilot before conversion.')
    const size=Number(req.headers['content-length']);check(size>0&&size<=10e9,'Choose an MP4 up to 10 GB.')
    const available=diskFree()
    check(available!==null,'Could not check free space on the server. Try again before uploading.')
    check(available>=size+1e9,'Keep at least 1 GB free on the server after the upload. Choose a smaller file or free up space.')
    const id=randomUUID(),path=dir+'/'+id+'.mp4'
    busy=true
    try{
      const name=decodeURIComponent(req.headers['x-name']||'Video').slice(0,140)
      const hash=createHash('sha256')
      const track=new Transform({transform(chunk,_,next){hash.update(chunk);next(null,chunk)}})
      await pipeline(req,track,fs.createWriteStream(path,{flags:'wx'}))
      if(preset==='conform'){
        const info=await probeAny(path)
        const targetProfile=state.videos[0]?.profile||null
        if(needsConform(info,targetProfile)){
          check(!jobs.length&&!pilot.enabled(),'Stop playout and pause Autopilot before auto-conforming a mismatched video.')
          void conformJob(id,name,path,targetProfile)
          return json({ok:true,conforming:true,id},202)
        }
        await register(id,name,path,null,hash.digest('hex'))
        return json({ok:true,conforming:false,id})
      }
      if(preset!=='original'){
        void optimize(id,name,path,preset)
        return json({ok:true},202)
      }
      await register(id,name,path,null,hash.digest('hex'))
    }finally{if(!importing){busy=false;if(!state.videos.some(v=>v.id===id))fs.rmSync(path,{force:true})}}
    return json({ok:true})
  }
  if(url==='/api/captions'){
    const vid=String(req.headers['x-video-id']||'').trim()
    const v=state.videos.find(x=>x.id===vid)
    check(v,'Choose an episode for these captions.')
    const revision=v.captionRevision
    req.setEncoding('utf8')
    let raw=''
    for await(const c of req){raw+=c;check(Buffer.byteLength(raw,'utf8')<=2*1024*1024,'Caption file must be under 2 MB.')}
    check(state.videos.includes(v)&&v.captionRevision===revision,'Recording changed while uploading captions.')
    const result=await editorial.upload(v,raw)
    note('Loaded '+result.count+' closed-caption lines.'+(result.skipped?' Check skipped blocks.':''),result.skipped?'warning':'info')
    return json(result)
  }
  req.setEncoding('utf8');let body='';for await(const c of req){body+=c;check(body.length<=(url==='/api/archive'||url==='/api/editorial'||url==='/api/program'||url==='/api/youtube'?256*1024:4096),'Request too large')}
  const d=JSON.parse(body||'{}')
  if(url==='/api/sharing'){
   sharing.configure(d.kind,d.enabled)
   return json(sharing.view())
  }
  measure(featureFor(url,d))
  if(url==='/api/editorial')return json(await editorial.action(d))
  if(url==='/api/chat'){
   if(d.action==='reply'){
    check(d.session===chatSession,'Refresh chat before replying.')
    return json(await services.reply(d,desk.chat))
   }
   check(d.action==='tiktok'&&typeof d.enabled==='boolean'&&desk.chat().reading,'Start reading chat first.')
   desk.command({action:'clear'})
   setTikTok(d.enabled)
   return json({ok:true})
  }
  if(url==='/api/youtube'){
   check(d.review===review(),'Refresh Delivery before managing this event.')
   await youtubeEvents.command(d)
   return json({ok:true,...youtubeEvents.view(d.id)})
  }
  if(url==='/api/desk'){
   if(d.action==='prepare'){
    check(d.review===review()&&(!jobs.length||editable),'Refresh delivery settings or wait for editable playback.')
    return json(await archiveJob(()=>versions.prepare(d.rate,[...state.videos,...state.shelf],!!jobs.length)))
   }
   check(['listen','clear','mute','output'].includes(d.action),'Unknown delivery action.')
   if(d.action==='output'){
    check(!busy&&!jobs.length&&!pilot.enabled()&&d.review===review(),'Stop playback, pause Autopilot and refresh delivery settings first.')
   }
   desk.command(d)
   if(d.action==='listen'&&!d.enabled)setTikTok(false)
   return json({ok:true})
  }
  if(url==='/api/program')return json({ok:true,message:await program.command(d)})
  if(url==='/api/archive'){
   if(d.action==='watch'&&d.login)check(twitch&&twitchCreds&&!state.pilot?.recipe?.channel,'Configure Twitch tools and clear automatic playlist discovery first.')
   if(d.action==='watch'&&!d.login){await archive.action(d);return json({ok:true})}
   const result=await archiveJob(async()=>{
    const result=await archive.action(d)
    if(d.action==='approve'&&readers.size){
     const v=state.videos.find(x=>x.id===result.id)
     try{
      for(const rate of readers.keys())if(rate)await versions.prepare(rate,[v],true)
     }catch{return {...result,warning:'Approved to the saved playlist. Prepare the missing qualities in Delivery before switching.'}}
    }
    return result
   })
   return json(result||{ok:true})
  }
  if(state.switchPlan&&['/api/transfer','/api/move','/api/repeat','/api/twitch'].includes(url))throw Error('Cancel the scheduled switch before editing the playlist.')
  if(url==='/api/transfer'){
    check(!busy,'Wait for the active transfer.')
    storageCache={}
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
     check(preset==='original'||preset==='review'||(!jobs.length&&!pilot.enabled()),'Stop playout and pause Autopilot before conversion. Reselect to finish.')
     const path=dir+'/'+m.id+'.mp4'
     if(archive.find(m.id)||state.videos.some(v=>v.id===m.id)){uploads.discard();return json({ok:true})}
     if(fs.existsSync(path)){
      const staged=fs.statSync(m.part),prior=fs.statSync(path)
      check(staged.dev===prior.dev&&staged.ino===prior.ino,'Discard the previous upload and retry.')
     }else fs.linkSync(m.part,path)
     try{
      if(preset==='review'){
       await archive.stage({id:m.id,name:m.name,digest:m.digest,source:'Upload'})
       uploads.discard()
       return json({ok:true,id:m.id})
      }
      if(preset!=='original'){
       uploads.discard()
       void optimize(m.id,m.name,path,preset)
       return json({ok:true},202)
      }
      await register(m.id,m.name,path,null,m.digest)
      uploads.discard()
      return json({ok:true})
     }finally{if(!importing&&!archive.find(m.id)&&!state.videos.some(v=>v.id===m.id))fs.rmSync(path,{force:true})}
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
  if(url==='/api/air-date'){
    const clip=state.videos.find(v=>v.id===d.id)
    check(clip,'Choose a video in your library.')
    check(d.airDate===''||validAirDate(d.airDate),'Enter a past or current date in YYYY-MM-DD format, or clear it.')
    const previous=clip.airDate
    if(d.airDate)clip.airDate=d.airDate
    else delete clip.airDate
    try{save({videos:[clip]})}catch(e){if(previous)clip.airDate=previous;else delete clip.airDate;throw e}
    return json({ok:true,airDate:d.airDate})
  }
  if(url==='/api/twitch/cancel'){
    check(['Downloading','Optimizing'].includes(importing?.phase),'No active download.')
    controller.abort();return json({ok:true})
  }
  if(url==='/api/workflow'){
   if(d.action==='arm'&&d.recipe?.channel)check(!state.archiveWatch,'Stop automatic inbox discovery before using direct Twitch rotation.')
   if(d.action==='preview')return json({...pilot.configure(d),names:state.outputs.map(o=>o.name),review:review()})
   if(d.action==='arm'&&d.recipe?.target==='broadcast'&&(req.headers.origin||'review' in d))check(d.review===review(),'Channel changed. Preview the workflow again.')
   check(!busy||d.action!=='arm','Wait for media preparation.');return json(await pilot.configure(d))}
  if(url==='/api/public/vote'){
    const voter=(req.socket.remoteAddress||'local')+':'+(req.headers['user-agent']||'').slice(0,32)
    return json(audience.vote(d.choice,voter))
  }
  if(url==='/api/public/rate'){
    const voter=(req.socket.remoteAddress||'local')+':'+(req.headers['user-agent']||'').slice(0,32)
    return json(await audience.rate(d.stars,voter,d.videoId))
  }
  if(url==='/api/public/react'){
    return json(audience.react(d.kind))
  }
  if(url==='/api/hotspots/track'){
    const v=state.videos.find(x=>x.id===d.videoId)
    check(v&&!v.quarantined,'Choose an available video to track.')
    const source=identity(dir,v)
    const hotspot=await trackHotspot(source.path,{
      concept:d.concept,point:d.point,atSec:d.atSec,durationSec:d.durationSec
    })
    return json({ok:true,hotspot})
  }
  if(url==='/api/affiliate/preview'){
    const aff=analyzeAffiliateCue(d,state.settings)
    const watchUrl=(origin||(req.headers.host?(req.socket.encrypted?'https://':'http://')+req.headers.host:''))+'/watch'
    return json({...aff,chatSnippet:buildChatSnippet({title:d.title,network:aff.network,isAffiliate:aff.isAffiliate,watchUrl})})
  }
  if(url==='/api/cues'){
    const {v,cue}=await edits.edit(({videos,cues,settings})=>{
     const v=videos.find(x=>x.id===d.videoId)
     check(v,'Choose an episode for this cue.')
     const cue=validateCue(d,settings)
     const list=cues[v.id]||[]
     check(list.length<30,'Up to 30 cues per episode.')
     const updated=[...list,cue].sort((a,b)=>a.atSec-b.atSec)
     return {patch:{cues:{...cues,[v.id]:updated}},change:{cues:v.id},value:{v,cue}}
    })
    note('Added '+cue.type+' cue “'+cue.title+'” to '+v.name+'.')
    return json({ok:true,cue,cues:state.cues[v.id]})
  }
  if(url==='/api/cues/delete'){
    const removed=await edits.edit(({cues})=>{
     const list=cues[d.videoId]
     const value=Array.isArray(list)&&list.find(c=>c.id===d.cueId)
     if(!value)return {patch:{},value:null}
     return {patch:{cues:{...cues,[d.videoId]:list.filter(c=>c.id!==d.cueId)}},change:{cues:d.videoId},value}
    })
    return json({ok:true,removed})
  }
  if(url==='/api/cues/restore'){
    const cue=await edits.edit(({videos,cues,settings})=>{
     const v=videos.find(x=>x.id===d.videoId)
     check(v,'Episode not found.')
     const cue=validateCue(d.cue,settings),list=cues[v.id]||[]
     if(list.some(c=>c.id===cue.id))return {patch:{},value:cue}
     check(list.length<30,'Up to 30 cues per episode.')
     const updated=[...list,cue].sort((a,b)=>a.atSec-b.atSec)
     return {patch:{cues:{...cues,[v.id]:updated}},change:{cues:v.id},value:cue}
    })
    return json({ok:true,cue})
  }
  if(url==='/api/cues/pin'){
    if(d.clear){audience.pinCue(null);rotator?.clear();return json({ok:true,activeCue:null})}
    const cue=d.cueId?Object.values(state.cues).flat().find(c=>c.id===d.cueId):validateCue(d,state.settings)
    check(cue,'Cue not found.')
    const pinned=audience.pinCue(cue,d.seconds||90)
    note('Pinned live on-screen '+cue.type+': '+cue.title)
    return json({ok:true,activeCue:pinned})
  }
  if(url==='/api/sponsors/slot'){
    const slot=await edits.edit(({rotator,settings})=>{
     const slot=validateSponsorSlot(d,settings)
     check(rotator.slots.length<25,'Up to 25 rotating sponsor/gear slots.')
     return {patch:{rotator:{...rotator,slots:[...rotator.slots,slot]}},value:slot}
    })
    rotator.schedule()
    note('Added rotating sponsor slot “'+slot.title+'”.')
    return json({ok:true,slot,rotator:state.rotator})
  }
  if(url==='/api/sponsors/delete'){
    const removed=await edits.edit(({rotator})=>({
     patch:{rotator:{...rotator,slots:rotator.slots.filter(s=>s.id!==d.id)}},
     value:rotator.slots.find(s=>s.id===d.id)||null
    }))
    rotator.schedule()
    return json({ok:true,removed,rotator:state.rotator})
  }
  if(url==='/api/sponsors/restore'){
    const slot=await edits.edit(({rotator,settings})=>{
     const slot=validateSponsorSlot(d.slot,settings)
     if(rotator.slots.some(s=>s.id===slot.id))return {patch:{},value:slot}
     check(rotator.slots.length<25,'Up to 25 rotating sponsor/gear slots.')
     return {patch:{rotator:{...rotator,slots:[...rotator.slots,slot]}},value:slot}
    })
    rotator.schedule()
    return json({ok:true,slot,rotator:state.rotator})
  }
  if(url==='/api/sponsors/config'){
    await edits.edit(state=>{
     const rotator={...state.rotator}
     if(typeof d.enabled==='boolean')rotator.enabled=d.enabled
     if(d.intervalMinutes!==undefined)rotator.intervalMinutes=Math.min(60,Math.max(1,Math.round(Number(d.intervalMinutes)||10)))
     if(d.durationSec!==undefined)rotator.durationSec=Math.min(180,Math.max(10,Math.round(Number(d.durationSec)||30)))
     return {patch:{rotator}}
    })
    rotator.schedule()
    note('Sponsor rotator '+(state.rotator.enabled?'enabled (every '+state.rotator.intervalMinutes+' min)':'paused')+'.')
    return json({ok:true,rotator:state.rotator})
  }
  if(url==='/api/sponsors/trigger'){
    audience.pinCue(null)
    const active=await rotator.trigger(d.slotId||null,d.seconds||null)
    note('Triggered sponsor lower-third: '+(active?.title||'Slot'))
    return json({ok:true,activeCue:active,rotator:state.rotator})
  }
  if(url==='/api/sponsors/clear'){
    rotator.clear()
    return json({ok:true})
  }
  if(url==='/api/epg/blocks'){
    await edits.edit(()=>({patch:{epgBlocks:validateBlocks(d.blocks)}}))
    note('Updated 24-hour EPG programming blocks.')
    return json({ok:true,epg:audience.epg()})
  }
  if(url==='/api/remote/pair'){
    return json(pairing.createInvite({origin,baseUrl:d.baseUrl,port,bind,topology:d.topology||'auto'}))
  }
  if(url==='/api/remote/claim'){
    const resClaim=pairing.claim({token:d.token,code:d.code,label:d.label})
    if(resClaim.status==='approved'){
      res.setHeader('Set-Cookie',`247_remote=${resClaim.secret}; Path=/; HttpOnly; SameSite=Strict${origin?'; Secure':''}; Max-Age=2592000`)
      bus?.emit('admin','state',{at:Date.now()})
      note('Paired mobile remote: '+resClaim.label)
      return json({status:'approved',id:resClaim.id,token:resClaim.secret})
    }
    bus?.emit('admin','state',{at:Date.now()})
    note('Mobile remote awaiting approval ('+resClaim.code+'): '+(d.label||'Phone'))
    return json(resClaim)
  }
  if(url==='/api/remote/poll'){
    const st=pairing.pollApproval(d.approvalId)
    if(st.status==='approved'){
      res.setHeader('Set-Cookie',`247_remote=${st.secret}; Path=/; HttpOnly; SameSite=Strict${origin?'; Secure':''}; Max-Age=2592000`)
      return json({status:'approved',token:st.secret})
    }
    return json(st)
  }
  if(url==='/api/remote/approve'){
    const r=pairing.approve(d.id||d.code,d.allow!==false)
    bus?.emit('admin','state',{at:Date.now()})
    note(r.status==='approved'?'Approved mobile remote: '+r.label:'Denied mobile remote pairing request.')
    return json(r)
  }
  if(url==='/api/remote/settings'){
    const v=pairing.setRequireApproval(d.requireApproval)
    bus?.emit('admin','state',{at:Date.now()})
    return json({ok:true,requireApproval:v})
  }
  if(url==='/api/remote/device/toggle'){
    const r=pairing.togglePause(d.id)
    bus?.emit('admin','state',{at:Date.now()})
    return json({ok:true,...r})
  }
  if(url==='/api/remote/device/revoke'){
    pairing.revokeDevice(d.id)
    bus?.emit('admin','state',{at:Date.now()})
    return json({ok:true})
  }
  if(url==='/api/remote/revoke'){
    pairing.revokeAll()
    bus?.emit('admin','state',{at:Date.now()})
    note('Revoked all paired mobile remote sessions.')
    return json({ok:true})
  }
  if(url==='/api/settings'){
    await edits.edit(({settings})=>({
     patch:{settings:validateManifest({schema:'247ctrl.channel.v1',channel:{...settings,...d}}).settings}
    }))
    syncChatVoter()
    return json({ok:true,settings:state.settings})
  }
  if(url==='/api/manifest'){
    const parsed=validateManifest(d)
    await edits.edit(()=>({patch:{settings:parsed.settings}}))
    syncChatVoter()
    note('Imported portable channel manifest.')
    return json({ok:true,settings:state.settings})
  }
  if(url==='/api/audience/poll'){
    const poll=program.open(d)
    note('Viewer next-episode poll opened.')
    return json({ok:true,poll})
  }
  if(url==='/api/audience/close')return json(program.finish(true))
  if(url==='/api/audience/apply')return json(await program.finish())
  if(url==='/api/output/preset'){
    check(!jobs.length&&!busy&&!pilot.enabled(),'Stop playout and pause Autopilot before adding destinations.')
    const targetUrl=buildPresetUrl(d.platform,d.streamKey)
    const label=String(d.name||(d.platform==='twitch'?'Twitch 24/7':d.platform==='youtube'?'YouTube Live':'Kick')).trim().slice(0,49)
    check(targetUrl!==state.live&&!state.outputs.some(o=>o.url===targetUrl),'That destination is already configured.')
    check(state.outputs.length<5,'Up to five outputs.')
    state.outputs.push({id:randomUUID(),name:label,url:targetUrl})
    save()
    note('Connected '+label+' destination (encrypted).')
    return json({ok:true})
  }
  if(url==='/api/stinger'){
    check(!busy&&tools,'Wait for active media work and confirm FFmpeg is installed.')
    busy=true
    const id=randomUUID(),out=dir+'/'+id+'.mp4'
    try{
      const nextClip=state.videos[0]
      const title=String(d.title||(nextClip?'Up Next: '+nextClip.name:'Starting Soon')).slice(0,80)
      const res=await generateStinger(out,{
        channelName:state.settings?.channelName||'247ctrl',
        headline:d.headline||'UP NEXT',
        title,
        subtitle:d.subtitle||state.settings?.disclosure||'[RERUN] Recorded earlier',
        duration:d.duration||4,
        targetProfile:state.videos[0]?.profile||null
      })
      const name='Bumper · '+title.slice(0,90)
      await register(id,name,out,null,await digestFile(out))
      note('Generated Zero-GPU broadcast bumper ('+Math.round(res.duration)+'s).')
      return json({ok:true,id,name,usedText:res.usedText})
    }finally{
      busy=false
      if(!state.videos.some(x=>x.id===id))fs.rmSync(out,{force:true})
    }
  }
  if(url==='/api/analyze'){
    check(!busy,'Wait for the active scan or media transfer.')
    check(!jobs.length&&!pilot.enabled(),'Stop playback and pause Autopilot before scanning.')
    const v=state.videos.find(x=>x.id===d.id)
    check(v&&!v.quarantined&&tools,'Choose an available recording.')
    const source=identity(dir,v)
    const scan=new AbortController(),cancel=()=>scan.abort()
    busy=true
    res.once('close',cancel)
    try{
     const report=await detectDeadAir(source.path,{noiseDb:d.noiseDb,minDuration:d.minDuration,totalDuration:v.duration},scan.signal)
     check(identity(dir,v).key===source.key,'Recording changed during the scan. Scan it again.')
     return json(report)
    }finally{
     res.off('close',cancel)
     busy=false
    }
  }
  if(url==='/api/library/attach'){
    check(!busy,'Wait for active media work.')
    const roots=allowedRoots()
    const root=roots[Number(d.rootIndex||0)]
    check(root,'No configured read-only library folder.')
    const real=resolveSafeLibraryFile(root,d.relPath)
    const id=randomUUID(),destPath=dir+'/'+id+'.mp4'
    const name=path.basename(real)
    let linked=false,created=false
    busy=true
    try{
      const info=await probeAny(real)
      const targetProfile=state.videos[0]?.profile||null
      if(needsConform(info,targetProfile)){
        check(!jobs.length&&!pilot.enabled(),'Stop playout and pause Autopilot before conforming a mismatched library clip.')
        await fs.promises.copyFile(real,destPath,fs.constants.COPYFILE_EXCL)
        created=true
        check(!jobs.length&&!pilot.enabled(),'Stop playout and pause Autopilot before conforming a mismatched library clip.')
        void conformJob(id,name,destPath,targetProfile)
        return json({ok:true,conforming:true},202)
      }
      try{await fs.promises.link(real,destPath);linked=true}
      catch{await fs.promises.copyFile(real,destPath,fs.constants.COPYFILE_EXCL)}
      created=true
      await register(id,name,destPath,null,await digestFile(destPath))
      return json({ok:true,id,linked})
    }finally{
      if(!importing){busy=false;if(created&&!state.videos.some(x=>x.id===id))fs.rmSync(destPath,{force:true})}
    }
  }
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
  if(url==='/api/queue'){await updateQueue(d);return json({ok:true},202)}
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
    await register(id,'Clip · '+v.name.slice(0,170)+' · '+plan.from+'–'+plan.to+'s',out,null,await digestFile(out),v.airDate)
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
     const videos=[]
     state.videos.forEach((v,i)=>{
      const failed=failures.has(i+1)
      if(v.quarantined===(failed?true:undefined))return
      if(failed)v.quarantined=true
      else delete v.quarantined
      videos.push(v)
     })
     save(videos.length?{videos}:undefined)
     note('Library check • '+report.verified+' verified, '+report.failed.length+' failed, '+report.unknown+' without checksums.',report.failed.length?'warning':'info')
     return json(report)
    }finally{busy=false}
  }
  if(url==='/api/twitch'){
    const id=vodId(d.url)
    check(id,'Paste a Twitch video link such as https://www.twitch.tv/videos/123456.')
    check(d.authorized===true,'Confirm that you have permission to use this video.')
    check(!archive.known(id),'That Twitch VOD is already in the playlist or archive.')
    check(d.airDate===undefined||d.airDate===''||validAirDate(d.airDate),'Enter a past or current original air date in YYYY-MM-DD format.')
    const pending=state.pilot?.archive
    void importTwitch(id,vodLimit,d.airDate||(pending?.id===id&&pending.airDate)||'')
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
  }else if(url==='/api/drop'){
   check(!youtubeEvents.managed(d.id),'Detach or cancel the YouTube event before removing this destination.')
   state.outputs=state.outputs.filter(x=>x.id!==d.id)
  }
  else if(url==='/api/repeat'&&i>=0){
    const v=state.videos[i],id=randomUUID(),path=dir+'/'+id+'.mp4'
    try{fs.linkSync(dir+'/'+v.id+'.mp4',path)}
    catch{throw Error('This storage does not support sharing the clip. Check file access and hard link support.')}
    state.videos.push({...v,id})
    const copied=[]
    try{
     for(const ext of ['.vtt','.caption-source']){
      const original=captionFile(v,ext),target=dir+'/'+id+ext
      if(ext==='.vtt'&&v.hasCaptions)check(original,'Check the recording captions before repeating it.')
      if(original){fs.copyFileSync(original,target,fs.constants.COPYFILE_EXCL);copied.push(target)}
     }
     save({videos:[state.videos.at(-1)],order:{id,index:state.videos.length-1}})
    }catch(e){state.videos.pop();for(const file of [path,...copied])fs.rmSync(file,{force:true});throw e}
    note('Repeat added to queue.')
    return json({ok:true})
  }
  else if(url==='/api/remove'&&i>=0){
    check(!state.programs.some(p=>p.ids.includes(d.id)||p.fit?.pool.includes(d.id)),'Remove this entry from saved playlists first.')
    editorial.forget(d.id)
    const [removed]=state.videos.splice(i,1)
    const original=removed.archiveId&&archive.find(removed.archiveId)
    if(original?.approved===removed.id)delete original.approved
    const cues=state.cues[removed.id]
    save({order:{id:removed.id,index:-1}})
    const mp4=dir+'/'+removed.id+'.mp4'
    const vtt=dir+'/'+removed.id+'.vtt'
    if(d.soft===true&&fs.existsSync(mp4)){
      const trashPath=dir+'/.trash-'+removed.id+'.mp4'
      const vttTrashPath=fs.existsSync(vtt)?dir+'/.trash-'+removed.id+'.vtt':''
      const source=dir+'/'+removed.id+'.caption-source'
      const sourceTrashPath=fs.existsSync(source)?dir+'/.trash-'+removed.id+'.caption-source':''
      fs.renameSync(mp4,trashPath)
      if(vttTrashPath)fs.renameSync(vtt,vttTrashPath)
      if(sourceTrashPath)fs.renameSync(source,sourceTrashPath)
      const timer=setTimeout(()=>purgeTrash(removed.id),30000)
      timer.unref?.()
      trashClips.set(removed.id,{video:removed,index:i,cues,trashPath,vttTrashPath,sourceTrashPath,timer})
      return json({ok:true,undoId:removed.id,name:removed.name})
    }
    fs.rmSync(mp4,{force:true})
    fs.rmSync(vtt,{force:true})
    fs.rmSync(dir+'/'+removed.id+'.caption-source',{force:true})
  }
  else if(url==='/api/restore'){
    const rec=trashClips.get(d.id)
    check(rec&&fs.existsSync(rec.trashPath),'Undo window expired.')
    clearTimeout(rec.timer)
    trashClips.delete(d.id)
    fs.renameSync(rec.trashPath,dir+'/'+rec.video.id+'.mp4')
    if(rec.vttTrashPath&&fs.existsSync(rec.vttTrashPath))fs.renameSync(rec.vttTrashPath,dir+'/'+rec.video.id+'.vtt')
    if(rec.sourceTrashPath&&fs.existsSync(rec.sourceTrashPath))fs.renameSync(rec.sourceTrashPath,dir+'/'+rec.video.id+'.caption-source')
    const idx=Math.min(rec.index,state.videos.length)
    state.videos.splice(idx,0,rec.video)
    const original=rec.video.archiveId&&archive.find(rec.video.archiveId)
    if(original&&!original.approved)original.approved=rec.video.id
    if(rec.cues)state.cues[rec.video.id]=rec.cues
    save({videos:[rec.video],order:{id:rec.video.id,index:idx},cues:rec.cues?rec.video.id:undefined})
    note('Restored '+rec.video.name+'.')
    return json({ok:true,video:rec.video})
  }
  else if(url==='/api/move'&&i>=0){
   const index=d.front===true?0:i+(d.down?1:-1)
   if(index!==i&&state.videos[index]){
    const video=state.videos[i]
    if(d.front===true)state.videos.unshift(state.videos.splice(i,1)[0])
    else [state.videos[i],state.videos[index]]=[state.videos[index],video]
    save({order:{id:video.id,index}})
   }
   return json({ok:true})
  }
  else if(url==='/api/start'){
    if('review' in d||(d.test!==true&&req.headers.origin))check(d.review===review(),'Your channel changed. Review the current sources and destinations again.')
    if('initialOutputs' in d)check(d.confirm===true&&d.initialOutputs!==null,'Confirm the initial output selection.')
    try{await broadcast(d.test===true,state.videos,false,d.standby===true,d.initialOutputs)}
    catch(e){if(resume&&d.test!==true)cancelFailedResume();throw e}
    // The restart intent was committed before launching the publishers.
    // A second save here could report failure with an active sender.
    return json({ok:true})
  }else return json({},404)
  save();return json({ok:true})
 }catch(e){if(!res.headersSent)json({error:e.code?'Could not read media or save data. Check the file and disk space.':e.message},400)}
 finally{if(tracked)serviceGate.leave()}
})
server.requestTimeout=6*3600*1000
server.listen(port,bind,async()=>{
 if(sharing){
  const timer=setInterval(()=>void sharing.flush(),60000).unref()
  server.once('close',()=>{clearInterval(timer);sharing.close()})
 }
 if(managed&&process.parentPort){
  // The owning Electron shell may recover an unresponsive unattended
  // service. A manual session never grants permission to go live again.
  setInterval(()=>serviceBeat(!!(engine&&jobs.length&&pilot?.enabled()&&state.pilot?.recipe?.continuous&&!testing&&
    !busy&&!closing&&!standby&&!importing&&!pendingStart&&!serviceGate.locked)),2000).unref()
 }
 if(!hosted){reclaimPlaylists(dir,note);versions.reclaim(note)}
 if(pilot){
  const tick=()=>{let started
  try{
   if(serviceGate?.locked)return
   started=pilot.tick()
   if(!closing)youtubeEvents.tick()
   if(!busy&&!state.switchPlan&&!relay?.state.pending&&state.archiveWatch?.due<=Date.now())void archiveJob(archive.tick).catch(()=>note('Archive discovery failed. Check credentials and storage.','warning'))
  }catch{stop();clearInterval(interval);note('Autopilot stopped. Check workflow and disk.','error');return}
  try{
   if(!testing&&!jobs.some(j=>j.probe)){
    const due=dueReceiver(jobs)
    if(due)sampleReceiver(due)
   }
  }catch{note('Receiver check unavailable. Publishing continues.','warning')}
  return started}
  const watchIncidents=setInterval(()=>{
   if(serviceGate?.locked)return
   if(observeIncidents&&jobs.length)observeIncidents(jobs,relay?.state)
   if(hasViewers())sendGuide(audience.guide(),false,true)
   trackPlayout()
   const p=playback()
   desk.tick({jobs,testing,clip:p.playout?.[p.clipPosition-1],began:relay?.state.clip?.began,live:p.source!=='playlist',fallback:!!state.live&&relay?.state.source==='playlist'})
   try{program.tick()}catch{program.clear();note('Session automation paused. Review the playlist and media.','warning')}
  },1000)
  watchIncidents.unref()
  interval=setInterval(tick,5000)
  if(state.switchPlan)await tick()
  else tick()
 }
 if(!hosted&&resume&&state.broadcast===true&&!pilot.enabled()){
  try{await broadcast(false);note('Resumed after restart')}catch{
   if(!closing&&state.broadcast===true){
    cancelFailedResume()
    note('Could not resume. Check media and destinations, then start again.','error')
   }
  }
 }
 const url=origin?origin+'/dashboard':'http://127.0.0.1:'+port+'/dashboard'
 console.log(hosted?'247 listening on port '+port:'247 dashboard • '+url)
 if(!hosted&&bind==='127.0.0.1'&&process.env.OPEN_247==='1'&&process.env.NO_BROWSER!=='1'&&
    (process.platform==='darwin'||process.env.DISPLAY||process.env.WAYLAND_DISPLAY)){
  const opener=spawn(process.platform==='darwin'?'open':'xdg-open',[url],{stdio:'ignore'})
  opener.on('error',()=>console.log('Open '+url));opener.unref()
 }
})
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{closing=true;clearInterval(interval);void editorial?.shutdown().catch(()=>{});tikTok?.stop();chatHub?.stop();rotator?.stop();bus?.close();controller?.abort();stop();server.close();server.closeAllConnections()})
