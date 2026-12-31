// No credentials or network calls on import, in npm test or in the default dry run.
import {createHash,randomBytes} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {isIPv4} from 'node:net'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {gzipSync} from 'node:zlib'
import {verifyStream} from './release-stream.mjs'

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8').replaceAll('\r\n','\n')
const check=(ok,reason)=>{if(!ok)throw Error(reason)}
const version=JSON.parse(read('../package.json')).version
const privateIP=ip=>isIPv4(ip)&&ip.startsWith('10.247.1.')
const validID=id=>Number.isSafeInteger(id)&&id>0
const log=message=>console.log(new Date().toISOString(),message)

export function authorize(env,release=version){
 const tag='v'+release
 check(/^[1-9]\d*\.0\.0$/.test(release)&&env.GITHUB_ACTIONS==='true'&&
  env.GITHUB_REPOSITORY==='itsanderz/247ctrl'&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&
  env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_REF==='refs/tags/'+tag&&env.CONFIRM_MAJOR===tag&&
  env.GITHUB_WORKFLOW_REF===env.GITHUB_REPOSITORY+'/.github/workflows/major-release.yml@'+env.GITHUB_REF,
  'Requires a manually confirmed first run for the matching vX.0.0 release tag')
}

export function fixtures({requirePin=true}={}){
 const payload=read('payload.js')
 check(/^const installerReady=(true|false)\nconst cloudInit=/.test(payload),'Malformed deployment payload')
 if(requirePin)check(payload.startsWith('const installerReady=true\n'),'Inactive guided deployment pin')
 const pass=randomBytes(24).toString('base64url')
 const digest=createHash('sha256').update('247:'+pass).digest('hex')
 const installer=JSON.parse(payload.split('const cloudInit=')[1])
 check(installer.includes('__DIGEST__'),'Missing dashboard credential placeholder')
 const observer=read('release-observer.sh')
 const receiver=read('release-receiver.sh')
 const sender=ip=>{
  check(privateIP(ip),'Unexpected receiver network')
  const extra=gzipSync(observer.replaceAll('RECEIVER_IP',ip),{level:9}).toString('base64')
  const data=installer.replace('__DIGEST__',digest)+"\nset -o pipefail\necho '"+extra+"' | base64 -d | gzip -d | bash\n"
  check(Buffer.byteLength(data)<32768&&Buffer.byteLength(receiver)<32768,'Cloud-init size limit')
  return data
 }
 const bash=process.platform==='win32'?resolve(execFileSync('git',['--exec-path'],{encoding:'utf8'}).trim(),'../../../bin/bash.exe'):'bash'
 for(const script of [receiver,observer.replaceAll('RECEIVER_IP','10.247.1.254'),sender('10.247.1.254')]){
  execFileSync(bash,['--noprofile','--norc','-n'],{input:script,stdio:['pipe','ignore','pipe']})
 }
 const dir=mkdtempSync(join(tmpdir(),'247-samples-'))
 try{
  const clips=[]
  for(const [name,color,hz] of [['Night','black',440],['Day','white',880]]){
   const file=join(dir,name+'.mp4')
   execFileSync('ffmpeg',['-nostdin','-loglevel','error','-f','lavfi','-i','testsrc2=size=640x360:rate=24',
    '-f','lavfi','-i','sine=frequency='+hz+':sample_rate=48000','-vf','drawbox=0:0:iw*0.72:ih:'+color+':t=fill',
    '-t','2','-ac','2','-c:a','aac','-c:v','libx264','-b:v','1600k','-minrate','1600k','-maxrate','1600k',
    '-bufsize','3200k','-x264-params','nal-hrd=cbr','-g','24','-keyint_min','24','-sc_threshold','0',
    '-pix_fmt','yuv420p','-movflags','faststart',file])
   clips.push({name,bytes:readFileSync(file)})
  }
  return {clips,sender,receiver,pass}
 }finally{rmSync(dir,{recursive:true,force:true})}
}

// Sum rounded-up millionths to avoid admitting a pair on the budget boundary.
export function quote(pricing,types){
 check(pricing.currency==='USD','Only USD projects are supported')
 const offers=[]
 for(const type of types){
  if(type.architecture!=='x86'||!['cx23','cpx22','cpx02','cpx12'].includes(type.name))continue
  for(const {name,available} of type.locations||[]){
   if(!available||!['hel1','nbg1','fsn1'].includes(name))continue
   const price=item=>{
    const gross=item?.prices.find(q=>q.location===name)?.price_hourly.gross
    return Number(gross)>0?Math.ceil(Number(gross)*1e6):Infinity
   }
   const cost=price(pricing.server_types.find(s=>s.name===type.name))+price(pricing.primary_ips.find(p=>p.type==='ipv4'))
   if(cost<50000)offers.push({type:type.name,location:name,cost})
  }
 }
 const options=[]
 for(const sender of offers)for(const receiver of offers){
  if(!['cx23','cpx22'].includes(sender.type)||receiver.type==='cpx22')continue
  if((sender.location==='hel1')===(receiver.location==='hel1'))continue
  const cost=sender.cost+receiver.cost
  if(cost<50000)options.push({sender,receiver,cost})
 }
 check(options.length,'No eligible private pair within the hourly limit')
 return options.sort((a,b)=>a.cost-b.cost)[0]
}

function client(token){
 check(token,'Missing protected environment token')
 return async(path,method='GET',data)=>{
  const response=await fetch('https://api.hetzner.cloud/v1/'+path,{
   method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify(data),redirect:'error',signal:AbortSignal.timeout(method==='POST'?60000:12000)
  })
  if(response.status===404&&method!=='POST')return null
  check(response.ok,'Provider '+method+' '+path.split('/')[0]+' returned '+response.status)
  return response.status===204?{}:response.json()
 }
}

async function poll(seconds,label,fn,interval=2000){
 const deadline=Date.now()+1000*seconds
 while(Date.now()<deadline){
  const value=await fn()
  if(value)return value
  await sleep(interval)
 }
 throw Error('Timeout during '+label)
}

function owned(run,kind,item){
 const role=item?.labels?.role
 const name=kind==='server'?run+'-'+role:run
 check(validID(item?.id)&&item.name===name&&item.labels?.testrun===run&&
  (kind!=='server'||['sender','receiver'].includes(role)),'Refusing unrelated '+kind)
 return item
}

export async function cleanup(api,state,wait=poll){
 const {run,ips}=state
 check(/^qa-247-[a-f0-9]{12}$/.test(run),'Invalid run ID')
 const selector='?label_selector=testrun%3D'+run
 // Discover even orders whose HTTP response was lost. Recheck ownership by ID
 // before each deletion. Primary IPs are provider-created and auto-deleted.
 for(const kind of ['server','firewall','network']){
  const list=kind+'s'
  await wait(80,'removing '+list,async()=>{
   const items=(await api(list+selector))[list]
   if(!items.length)return true
   for(const item of items){
    owned(run,kind,item)
    const path=list+'/'+item.id
    const current=await api(path)
    if(!current)continue
    const resource=owned(run,kind,current[kind])
    check(resource.id===item.id&&resource.name===item.name,'Resource changed during cleanup')
    if(kind==='server'){
     for(const id of addresses(resource))if(!ips.includes(id))ips.push(id)
     if(resource.status==='deleting')continue
    }
    if(kind==='network'&&resource.servers.length)continue
    if(kind==='firewall'&&resource.applied_to.length)continue
    await api(path,'DELETE')
   }
  })
 }
 await wait(60,'automatic IP deletion',async()=>{
  for(const id of ips){
   check(validID(id),'Invalid primary IP ID')
   if(await api('primary_ips/'+id))return false
  }
  return true
 })
}

const addresses=s=>[s.public_net.ipv4?.id,s.public_net.ipv6?.id].filter(validID)

export async function drill({api,state,save,media,verify=verifyStream,wait=poll,record=log}){
 const {run}=state
 const pair=quote((await api('pricing')).pricing,(await api('server_types?per_page=50')).server_types)
 const deadline=Date.now()+35*60000
 const guard=()=>check(Date.now()<deadline,'Test time limit reached')
 const bounded=(seconds,label,fn,step)=>wait(seconds,label,()=>{guard();return fn()},step)
 const order=async(kind,body)=>{
  guard()
  const result=await api(kind+'s','POST',{name:run,labels:{testrun:run},...body})
  return owned(run,kind,result[kind])
 }
 record({stage:'pair approved',hourlyUSD:pair.cost/1e6})
 save()
 try{
  const network=await order('network',{ip_range:'10.247.0.0/16',
   subnets:[{type:'cloud',network_zone:'eu-central',ip_range:'10.247.1.0/24'}]})
  const firewall=await order('firewall',{rules:['80','443'].map(port=>({
   direction:'in',protocol:'tcp',port,source_ips:['0.0.0.0/0','::/0']
  }))})
  const privateAddress=s=>s.private_net.find(n=>n.network===network.id)?.ip
  const identify=async host=>{
   const current=owned(run,'server',(await api('servers/'+host.id))?.server)
   check(current.id===host.id&&current.name===host.name&&current.created===host.created&&
    current.public_net.ipv4.ip===host.public_net.ipv4.ip,'Server identity changed')
   return current
  }
  const provision=async(role,user_data)=>{
   const {type,location}=pair[role]
   const host=await order('server',{name:run+'-'+role,labels:{testrun:run,role},server_type:type,location,
    image:'ubuntu-24.04',networks:[network.id],firewalls:[{firewall:firewall.id}],
    public_net:{enable_ipv4:true,enable_ipv6:true},user_data})
   state.ips.push(...addresses(host))
   save()
   check(host.labels.role===role&&addresses(host).length===2,'Missing host identity or primary IPs')
   return bounded(140,role+' private network',async()=>{
    const ready=await identify(host)
    return ready.status==='running'&&privateIP(privateAddress(ready))&&ready
   })
  }
  const receiver=await provision('receiver',media.receiver)
  const destination=privateAddress(receiver)
  const sender=await provision('sender',media.sender(destination))
  const source=privateAddress(sender)
  check(sender.id!==receiver.id&&source!==destination,'Two separate hosts required')
  const reboot=async role=>{
   const host=await identify({sender,receiver}[role])
   guard()
   const {action}=await api('servers/'+host.id+'/actions/reboot','POST')
   check(validID(action.id),'No reboot action')
   await bounded(150,'provider reboot',async()=>{
    const current=(await api('actions/'+action.id)).action
    check(current.status!=='error','Reboot failed')
    return current.status==='success'
   },3000)
  }
  await verify({base:'https://'+sender.public_net.ipv4.ip,pass:media.pass,clips:media.clips,
   source,destination,wait:bounded,reboot,record,log})
 }finally{
  await cleanup(api,state,wait)
  save()
  record({stage:'resources removed'})
 }
}

async function main(){
 const args=process.argv.slice(2)
 const token=process.env.HCLOUD_TOKEN
 delete process.env.HCLOUD_TOKEN
 if(!args.length){
  const media=fixtures()
  log('Offline only. Validated two FFmpeg clips and sender/receiver scripts ('+
   [media.sender('10.247.1.254'),media.receiver].map(s=>Buffer.byteLength(s)).join('/')+' bytes).')
  return
 }
 check(args.length===1&&['--validate','--live','--cleanup'].includes(args[0]),'Unexpected arguments')
 authorize(process.env)
 if(args[0]==='--validate')return
 const path=join(process.env.RUNNER_TEMP,'247-major-'+process.env.GITHUB_RUN_ID+'.json')
 if(args[0]==='--cleanup'){
  if(existsSync(path)){
   const state=JSON.parse(readFileSync(path,'utf8'))
   await cleanup(client(token),state)
   log('Teardown verified for '+state.run)
  }
  return
 }
 const state={run:'qa-247-'+randomBytes(6).toString('hex'),ips:[]}
 const save=()=>writeFileSync(path,JSON.stringify(state),{mode:0o600})
 check(!existsSync(path),'Duplicate drill')
 const api=client(token)
 const media=fixtures()
 log('Starting '+state.run)
 await drill({api,state,save,media})
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().catch(error=>{
  // No response bodies, user data, request headers or child command lines in logs.
  console.error(error.name,error.constructor===Error?error.message.split('\n')[0].slice(0,140):'Release preflight or drill failed')
  process.exitCode=1
 })
}
