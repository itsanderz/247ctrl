// Local stdio only. The only network operation is a GET to the fixed diagnostics path.
import {createInterface} from 'node:readline'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {readFileSync} from 'node:fs'
const version=JSON.parse(readFileSync(new URL('package.json',import.meta.url))).version
const script=fileURLToPath(import.meta.url)
const port=Number(process.env.PORT||3247)
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid local PORT')
const name='247ctrl'
const integer=n=>Number.isSafeInteger(n)&&n>=0?n:null
const number=n=>Number.isFinite(n)&&n>=0?n:null
const choice=(value,options)=>options.split(' ').includes(value)?value:'unknown'
const descriptions={
 channel_health:'Inspect local 247 readiness, playback mode, playlist and live backup status. Does not verify audience delivery.',
 output_status:'Inspect anonymous output slots, frame or time progress and retries. No destination addresses.',
 recent_events:'Inspect the last 20 classified events, newest first, with relative ages and troubleshooting suggestions. No raw log text.',
 capacity_estimate:'Inspect available disk space and estimate average playlist upload and 30-day traffic. Not a billing meter.'
}
const tools=Object.entries(descriptions).map(([name,description])=>({name,description,
 inputSchema:{type:'object',properties:{},additionalProperties:false},
 annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}}))
async function snapshot(){
 const r=await fetch('http://127.0.0.1:'+port+'/api/diagnostics',{redirect:'error',signal:AbortSignal.timeout(2500)})
 if(!r.ok||!r.headers.get('content-type')?.startsWith('application/json'))throw Error()
 let body=''
 for await(const chunk of r.body){
  body+=Buffer.from(chunk).toString()
  if(body.length>32768)throw Error()
 }
 const d=JSON.parse(body)
 if(d.app!=='247'||d.schema!==1||!Array.isArray(d.outputs)||!Array.isArray(d.recent))throw Error()
 return d
}
function report(tool,d){
 const mode=choice(d.mode,'idle test broadcast')
 const outputs=d.outputs.slice(0,5).map((o,i)=>({
  slot:i+1,status:choice(o.status,'starting running stopping retrying failed'),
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

const offline='Cannot read 247ctrl diagnostics. Start the local v0.2.0+ dashboard or its private SSH tunnel and check PORT.'
const config={command:process.execPath,args:[script],env:{PORT:String(port)}}
const flag=process.argv[2]
if(flag==='--config'){
 console.log(JSON.stringify({mcpServers:{[name]:config}},null,2))
}else if(flag==='--check'||flag==='--codex'){
 try{
  const d=await snapshot()
  console.log(JSON.stringify(report('channel_health',d),null,2))
 }catch{console.error(offline);process.exit(1)}
 if(flag==='--codex'){
  const cli=args=>execFileSync('codex',['mcp',...args],{encoding:'utf8',stdio:['ignore','pipe','ignore']})
  try{
   const entries=JSON.parse(cli(['list','--json']))
   if(entries.some(e=>e.name===name))console.log('247ctrl is already registered. Existing settings were preserved. Verify with codex mcp get 247ctrl.')
   else{
    cli(['add',name,'--env','PORT='+port,'--',config.command,script])
    console.log('Added 247ctrl. Reopen your Codex session. Remove with codex mcp remove 247ctrl.')
   }
  }catch{console.error('Could not configure Codex CLI. Use node mcp.mjs --config for manual setup.');process.exitCode=1}
 }
}else if(flag){
 console.error('Use --check, --config, --codex or no flag for stdio.');process.exitCode=1
}else{
 const protocols=['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
 let phase=0
 const send=(id,value)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...value})+'\n')
 const error=(id,code,message)=>send(id,{error:{code,message}})
 const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
 for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
  let req
  try{req=JSON.parse(line)}catch{error(null,-32700,'Parse error');continue}
  if(!object(req)||req.jsonrpc!=='2.0'||typeof req.method!=='string'){
   error(null,-32600,'Invalid request');continue
  }
  const {id,method,params={}}=req
  if(id===undefined){
   if(method==='notifications/initialized'&&phase===1)phase=2
   continue
  }
  if(typeof id!=='string'&&!Number.isSafeInteger(id)){error(null,-32600,'Invalid id');continue}
  const ok=result=>send(id,{result})
  if(method==='ping'){ok({});continue}
  if(!object(params)){error(id,-32602,'Invalid params');continue}
  if(method==='initialize'&&!phase){
   phase=1
   ok({protocolVersion:protocols.includes(params.protocolVersion)?params.protocolVersion:protocols[0],
    capabilities:{tools:{listChanged:false}},serverInfo:{name,version}})
  }else if(phase!==2)error(id,-32002,'Initialize first')
  else if(method==='tools/list')ok({tools})
  else if(method==='tools/call'){
   const args=params.arguments===undefined?{}:params.arguments
   if(typeof params.name!=='string'||!Object.hasOwn(descriptions,params.name)||!object(args)||Object.keys(args).length){
    error(id,-32602,'Unknown tool or unexpected arguments');continue
   }
   try{
    const data=report(params.name,await snapshot())
    ok({content:[{type:'text',text:JSON.stringify(data)}]})
   }catch{ok({isError:true,content:[{type:'text',text:offline}]})}
  }else error(id,-32601,'Method not found')
 }
}
