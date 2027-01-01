// Local stdio only. The only network operation is a GET to the fixed diagnostics path.
import {createInterface} from 'node:readline'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {report,rpc} from './src/diagnostic-tools.mjs'
const script=fileURLToPath(import.meta.url)
const port=Number(process.env.PORT||3247)
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid local PORT')
const name='247ctrl'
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
 let phase=0
 for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
  let req
  try{req=JSON.parse(line)}catch{req=undefined}
  const reply=await rpc(req,snapshot,phase)
  if(reply?.result?.protocolVersion)phase=1
  if(phase===1&&!reply&&req?.method==='notifications/initialized')phase=2
  if(reply)process.stdout.write(JSON.stringify(reply)+'\n')
 }
}
