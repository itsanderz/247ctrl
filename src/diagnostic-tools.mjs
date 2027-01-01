import {readFileSync} from 'node:fs'
const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).version
const name='247ctrl'
const integer=n=>Number.isSafeInteger(n)&&n>=0?n:null
const number=n=>Number.isFinite(n)&&n>=0?n:null
const choice=(value,options)=>options.split(' ').includes(value)?value:'unknown'
const flags=v=>['freeze','silence','drift'].filter(k=>Array.isArray(v)&&v.includes(k))
const descriptions={
 channel_health:'Inspect local 247 readiness, playback mode, playlist and live backup status. Does not verify audience delivery.',
 output_status:'Inspect anonymous output slots, frame or time progress and retries. No destination addresses.',
 recent_events:'Inspect the last 20 classified events, newest first, with relative ages and troubleshooting suggestions. No raw log text.',
 capacity_estimate:'Inspect available disk space and estimate average playlist upload and 30-day traffic. Not a billing meter.'
}
const tools=Object.entries(descriptions).map(([name,description])=>({name,description,
 inputSchema:{type:'object',properties:{},additionalProperties:false},
 annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}}))
export function report(tool,d){
 const mode=choice(d.mode,'idle test broadcast')
 const outputs=d.outputs.slice(0,5).map((o,i)=>({
  missed:integer(o.missed),awaitingReceiver:o.awaitingReceiver===true,issues:flags(o.issues),peakDriftMs:integer(o.peakDriftMs),delivery:choice(o.delivery,'unknown unchecked checking confirmed unconfirmed'),checkedAgeMs:integer(o.checkedAgeMs),
  degraded:o.degraded===true,rate:number(o.rate),slot:i+1,status:choice(o.status,'starting running stopping retrying failed'),
  frame:integer(o.frame),fps:number(o.fps),outputUs:integer(o.outputUs),
  progressAgeMs:integer(o.progressAgeMs),retries:integer(o.retries),retryInMs:integer(o.retryInMs)
 }))
 if(tool==='output_status')return {mode,outputs}
 if(tool==='channel_health'){
  const warnings=[]
  if(!d.ready)warnings.push('Install FFmpeg and ffprobe, then restart 247.')
  if(!d.logSaved)warnings.push('Check disk space and permissions for activity history.')
  if(outputs.some(o=>['failed','retrying'].includes(o.status)))warnings.push('Inspect the affected receiver and its ingest settings.')
  if(outputs.some(o=>o.status==='running'&&o.progressAgeMs>5000))warnings.push('Output progress is stale. Check receiver playback.')
  if(outputs.some(o=>o.degraded))warnings.push('Low sending rate. Check server load and upload headroom.')
  if(outputs.some(o=>o.awaitingReceiver))warnings.push('Waiting for a receiver sample after an output interruption.')
  if(outputs.some(o=>o.delivery==='unconfirmed'||o.missed))warnings.push('Inspect receiver playback and read permissions.')
  if(d.quality?.holding)warnings.push('Shield requested backup until the live signal stabilizes.')
  if(d.quality?.status==='unavailable')warnings.push('Live analysis unavailable. Check FFmpeg and CPU capacity.')
  for(const k of flags(d.quality?.issues))warnings.push('Live input symptom: '+k)
  if(d.live==='incompatible')warnings.push('Match the live encoder settings to the playlist.')
  if(d.liveConfigured&&d.source==='playlist')warnings.push('Playlist selected. Check the live input and encoder connection.')
  return {mode,ffmpegReady:d.ready===true,twitchImportReady:d.twitch===true,importing:d.importing===true,
   queued:integer(d.queued),configuredDestinations:integer(d.configured),liveConfigured:d.liveConfigured===true,
   source:choice(d.source,'idle waiting live playlist'),live:choice(d.live,'inactive connecting healthy stalled offline incompatible'),
   switches:integer(d.switches),sourceAgeMs:integer(d.sourceAgeMs),warnings}
 }
 if(tool==='recent_events'){
  const events=d.recent.slice(0,20).map(e=>({ageMs:integer(e.ageMs),slot:integer(e.slot),
   event:choice(e.event,'live playlist stall retry recovered start stop restart import failure warning queue other')}))
  const hints=[]
  if(events.some(e=>['stall','retry','failure'].includes(e.event)))hints.push('Compare affected slots with output_status. A recovery means local progress resumed, not confirmed platform delivery.')
  if(events.some(e=>e.event==='playlist'))hints.push('Check channel_health for the current source. Playlist selection can also occur during startup.')
  return {events,hints}
 }
 const playlistBytes=integer(d.playlistBytes),seconds=number(d.durationSeconds),destinations=integer(d.configured)
 const mbps=seconds&&playlistBytes?playlistBytes*8/seconds/1e6:null
 const total=mbps!==null&&destinations?mbps*destinations:null
 const round=n=>n===null?null:Math.round(n*100)/100
 return {freeBytes:integer(d.freeBytes),playlistBytes,durationSeconds:seconds,configuredDestinations:destinations,
  averageMbpsPerOutput:round(mbps),estimatedTotalMbps:round(total),estimatedGB30Days:round(total===null?null:total*324),
  assumptions:'Continuous playlist on every configured destination. Counts repeats in playback size, not disk usage. Excludes live input, protocol overhead and retries. Free space is filesystem availability, not a quota.'}
}


const protocols=['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
export async function rpc(req,snapshot,phase=null){
 const id=typeof req?.id==='string'||Number.isSafeInteger(req?.id)?req.id:null
 const result=value=>({jsonrpc:'2.0',id,result:value})
 const error=(code,message)=>({jsonrpc:'2.0',id,error:{code,message}})
 if(req===undefined)return error(-32700,'Parse error')
 if(!object(req)||req.jsonrpc!=='2.0'||typeof req.method!=='string')return error(-32600,'Invalid request')
 if(req.id===undefined)return
 if(id===null)return error(-32600,'Invalid id')
 const {method,params={}}=req
 if(method==='ping')return result({})
 if(!object(params))return error(-32602,'Invalid params')
 if(method==='initialize'&&!phase)return result({
  protocolVersion:protocols.includes(params.protocolVersion)?params.protocolVersion:protocols[0],
  capabilities:{tools:{listChanged:false}},serverInfo:{name,version}})
 if(phase!==null&&phase!==2)return error(-32002,'Initialize first')
 if(method==='tools/list')return result({tools})
 if(method!=='tools/call')return error(-32601,'Method not found')
 const args=params.arguments===undefined?{}:params.arguments
 if(typeof params.name!=='string'||!Object.hasOwn(descriptions,params.name)||!object(args)||Object.keys(args).length)
  return error(-32602,'Unknown tool or unexpected arguments')
 try{
  const data=report(params.name,await snapshot())
  return result({content:[{type:'text',text:JSON.stringify(data)}]})
 }catch{return result({isError:true,content:[{type:'text',text:'Cannot read 247ctrl diagnostics. Check the dashboard and connection.'}]})}
}
