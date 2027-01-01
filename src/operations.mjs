import fs from 'node:fs'
import {createCheckpoint} from './vault.mjs'
import {advancing} from './playout.mjs'
import {syncTwitchMetadata} from './platforms.mjs'
import {rates} from './renditions.mjs'

const twitch=o=>/^rtmps?:\/\/(?:[\w-]+\.)*twitch\.tv(?::\d+)?\//i.test(o.url)
const label=s=>String(s||'').trim().replace(/[\u0000-\u001f]/g,' ').slice(0,100)
const title=(v,o)=>('[Rerun] '+[o.prefix,v?.name?.replace(/^\[rerun\]\s*/i,'')||'Replay',v?.airDate].filter(Boolean).join(' · ')).slice(0,130)

export function createDesk({dir,state,save,credentials,heartbeat,request=fetch}){
 const {clientId,broadcasterId,accessToken}=credentials||{}
 const ready=!!(clientId&&/^\d+$/.test(broadcasterId)&&accessToken)
 const file=dir+'/delivery-history.json'
 let history=[],saved=true,reading=false,messages=[],muted=new Set(),serial=0,latest=new Map()
 let next=0,pulse=heartbeat?'Waiting':'Off',pending=false,metadata='Manual',last='',retry=0,syncing=false
 const enabled=heartbeat&&/^https:\/\//.test(heartbeat.url)&&heartbeat.token?.length>=24
 const fallbackMs=Number.isSafeInteger(heartbeat?.fallbackSeconds)&&heartbeat.fallbackSeconds>0?heartbeat.fallbackSeconds*1000:0
 let fallbackSince=null,reportedFallback=false
 if(heartbeat&&!enabled)pulse='Check HTTPS address and token'
 try{
  if(fs.existsSync(file))history=JSON.parse(fs.readFileSync(file,'utf8')).slice(0,1500)
 }catch{saved=false}
 const disk=createCheckpoint(file,'delivery',saved)
 function record(event){
  history.unshift(event)
  history.length=Math.min(history.length,1500)
  void disk.write(JSON.stringify(history))
 }
 // Count recorded transitions only. A process restart breaks the observation
 // window and cannot supply a recovery timestamp for an old interruption.
 if(history.length&&history[0].status!=='Observation resumed')record({at:Date.now(),status:'Observation resumed'})
 function overnight(now=Date.now()){
  const cutoff=now-12*3600000
  const recent=history.filter(row=>row.at>=cutoff&&row.at<=now)
  const slots=[...new Set(recent.map(row=>row.slot).filter(Boolean))]
  return {since:cutoff,restarted:recent.some(row=>!row.slot),truncated:history.length===1500&&history.at(-1).at>cutoff,
   outputs:slots.sort().map(slot=>{
    const rows=recent.filter(row=>row.slot===slot)
    const recovered=rows.filter(row=>row.outageMs!=null)
    return {slot,interruptions:rows.filter(row=>row.status==='Interrupted').length,recoveries:recovered.length,
     recoveredMs:recovered.reduce((sum,row)=>sum+Math.min(row.at-cutoff,row.outageMs),0),
     lastSample:rows.find(row=>row.status==='Receiver sampled')?.at,
     warnings:rows.filter(row=>['Receiver issues','Receiver unconfirmed','Possible picture mismatch'].includes(row.status)).length}
   })}
 }
 function receive({platform,user,text,display,room,remoteId}){
  if(!reading||!text||muted.has(platform+':'+user))return
  messages.unshift({id:++serial,at:Date.now(),platform,room,remoteId,display:display?String(display).slice(0,80):undefined,user:String(user).slice(0,80),text:String(text).slice(0,500)})
  if(messages.length>150)messages.pop()
 }
 function command(d){
  if(d.action==='listen'){reading=d.enabled===true;messages=[];muted.clear();return}
  if(d.action==='clear'){messages=[];return}
  if(d.action==='mute'){
   const msg=messages.find(m=>m.id===d.id)
   if(!msg||muted.size>=300)throw Error('Refresh the chat or reset local mutes.')
   muted.add(msg.platform+':'+msg.user)
   messages=messages.filter(m=>m.platform!==msg.platform||m.user!==msg.user)
   return
  }
  const o=state.outputs.find(x=>x.id===d.id)
  if(d.action!=='output'||!o||!rates.includes(d.rate))throw Error('Review this output again.')
  if(d.sync&&(!ready||!twitch(o)||state.outputs.some(x=>x!==o&&x.sync)))throw Error('Connect one Twitch replay channel for title updates.')
  const old=state.outputs
  state.outputs=old.map(x=>x===o?{...x,rate:d.rate,compare:!!o.monitor&&d.compare===true,prefix:label(d.prefix),event:label(d.event),sync:d.sync===true}:x)
  try{save()}catch(e){state.outputs=old;throw e}
  metadata='Manual';last='';retry=0
 }
 function sample(job,ok,at=Date.now()){
  const info=latest.get(job)
  if(!info)return
  const confirmed=ok&&!job.issues?.length
  record({at,slot:info.slot,status:confirmed?'Receiver sampled':ok?'Receiver issues':'Receiver unconfirmed',
   ...(confirmed&&info.awaiting?{afterMs:at-info.awaiting}:{})})
  if(confirmed)info.awaiting=0
 }
 function tick({jobs,testing,clip,began,live,fallback},now=Date.now()){
  const active=testing?[]:jobs.filter(j=>j.status!=='stopping')
  for(const [job,info] of latest)if(!active.includes(job)){
   record({at:now,slot:info.slot,status:'Stopped'})
   latest.delete(job)
  }
  let sending=0
  for(const job of active){
   const slot=state.outputs.findIndex(o=>o.id===job.outputId)+1
   if(!slot)continue
   const info=latest.get(job)||{slot}
   const ok=advancing(job,now)
   if(ok)sending++
   const status=ok?'Sending':job.status==='starting'&&!job.retries?'Starting':'Interrupted'
   if(status!==info.status){
    if(status==='Interrupted')info.down=job.outageAt||now
    if(ok)info.awaiting=now
    record({at:now,slot,status,...(ok&&info.down?{outageMs:Math.max(0,now-info.down)}:{})})
    if(ok)info.down=0
    info.status=status
    latest.set(job,info)
   }
  }
  // A replay-only channel and private tests never report a live-source loss.
  // Send just the threshold crossing, never a source address or clip identity.
  if(!fallbackMs||!active.length||fallback!==true)fallbackSince=null
  else if(fallbackSince===null||now<fallbackSince)fallbackSince=now
  const prolonged=fallbackSince!==null&&now-fallbackSince>=fallbackMs
  if(enabled&&!pending&&(now>=next||prolonged!==reportedFallback)){
   reportedFallback=prolonged
   pending=true;next=now+60000
   request(heartbeat.url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{Authorization:'Bearer '+heartbeat.token,'Content-Type':'application/json'},
    body:JSON.stringify({outputs:active.length,sending,...(prolonged?{fallback:true}:{})})}).then(r=>{pulse=r.ok?'Acknowledged':'Rejected'},()=>{pulse='Unreachable'}).finally(()=>{pending=false})
  }
  const o=state.outputs.find(x=>x.sync&&twitch(x))
  const job=o&&active.find(j=>j.outputId===o.id)
  if(!ready||!job||live||!clip||!advancing(job,now)||!began||job.updated<began){
   if(!job||live){last='';metadata=o?'Waiting for replay':'Manual'}
   return
  }
  const id=JSON.stringify([o.id,clip.id,began])
  if(syncing||last===id||now<retry)return
  syncing=true;metadata='Updating'
  syncTwitchMetadata({clientId,broadcasterId,accessToken,title:title(clip,o),gameId:clip.gameId},request)
   .then(()=>{last=id;metadata='Accepted by Twitch'},()=>{retry=now+60000;metadata='Update failed · retry in one minute'})
   .finally(()=>{syncing=false})
 }
 function view(clip){
  return {pulse,saved:disk.saved,pending:disk.pending,history,overnight:overnight(),reading,messages,muted:muted.size,outputs:state.outputs.map((o,i)=>({
   slot:i+1,id:o.id,name:o.name,rate:o.rate||0,prefix:o.prefix||'',event:o.event||'',monitor:!!o.monitor,compare:!!o.compare,
   twitch:twitch(o),ready:ready&&twitch(o),sync:!!o.sync,metadata:o.sync?metadata:'Manual',
   preview:title(clip,o),category:clip?.game||'',gameId:clip?.gameId||''
  }))}
 }
 function picture(job,result){
  const slot=latest.get(job)?.slot
  if(slot)record({slot,at:Date.now(),status:result==='different'?'Possible picture mismatch':result==='similar'?'Similar pictures':'Picture comparison inconclusive'})
 }
 return {view,command,receive,tick,sample,picture,get pending(){return disk.pending},chat:()=>({reading,messages,muted:muted.size})}
}
