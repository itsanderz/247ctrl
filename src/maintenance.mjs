import {createPublicKey, timingSafeEqual, verify} from 'node:crypto'
import {performance} from 'node:perf_hooks'

// Only assets loaded by Mission Control can be replaced, never the service,
// pairing UI, service worker, updater or a file on disk.
export const dashboardAssets=['dashboard.html','dashboard.js','style.css','archive.js','archive.css','channel-mode.js','channel-mode.css','icons.js','state.js','intake.js','launch.js','workflow.js','workflow.css']
export const maxPatch=2*1024*1024

export function verifyInterface({payload,signature},key,version){
 if(!key||typeof payload!=='string'||typeof signature!=='string'||Buffer.byteLength(payload)>maxPatch)throw Error('Invalid dashboard update')
 const publicKey=createPublicKey(key)
 if(publicKey.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(payload),publicKey,Buffer.from(signature,'base64')))throw Error('Dashboard signature rejected')
 const patch=JSON.parse(payload)
 if(patch.schema!==1||patch.component!=='dashboard'||patch.version!==version||!Number.isSafeInteger(patch.sequence)||patch.sequence<1)throw Error('Incompatible dashboard update')
 const {files}=patch
 if(!files||Object.keys(files).length!==dashboardAssets.length||dashboardAssets.some(name=>typeof files[name]!=='string'||!files[name]))throw Error('Incomplete dashboard')
 return patch
}

export function maintenance({token,key,version,blocker,now=()=>performance.now()}){
 let until=0,active=null,previous=null,highest=0,requests=0
 const secret=Buffer.from(token||'')
 function authorized(req){
  const supplied=Buffer.from(req.headers['x-247-maintenance']||'')
  return secret.length>=24&&supplied.length===secret.length&&timingSafeEqual(secret,supplied)
 }
 function prepare(){
  const reason=requests?'A request is still in progress.':blocker()
  if(reason)return {ready:false,reason}
  until=now()+90000
  return {ready:true}
 }
 function change(d){
  if(d.action==='prepare')return prepare()
  if(d.action==='cancel'){until=0;return {ready:true}}
  if(d.action==='restore'){
   active=previous
   previous=null
   return {ready:true,sequence:active?.sequence||0}
  }
  if(d.action==='interface'&&key){
   const next=verifyInterface(d.bundle,key,version)
   if(next.sequence<=highest)throw Error('Dashboard version already processed')
   previous=active
   active=next
   highest=next.sequence
   return {ready:true,sequence:highest}
  }
  throw Error('Unknown maintenance action')
 }
 function serve(req,res){
  if(!active||req.method!=='GET')return false
  const {pathname,searchParams}=new URL('http://127.0.0.1'+req.url)
  // Pin subresources to this document generation. Other pages (and an
  // existing broadcaster's watch or remote UI) keep their original assets.
  if(pathname==='/dashboard'){
   const html=active.files['dashboard.html'].replace(/(src|href)="\/([\w.-]+)"/g,(match,attr,name)=>
    dashboardAssets.includes(name)?attr+'="/'+name+'?ui='+active.sequence+'"':match)
   res.setHeader('Content-Type','text/html; charset=utf-8')
   res.end(html)
   return true
  }
  const name=pathname.slice(1)
  if(!dashboardAssets.includes(name)||name==='dashboard.html')return false
  const generation=[active,previous].find(item=>item&&String(item.sequence)===searchParams.get('ui'))
  if(!generation)return false
  res.setHeader('Content-Type',name.endsWith('.css')?'text/css':'text/javascript')
  res.end(generation.files[name])
  return true
 }
 return {authorized,change,serve,get locked(){return now()<until},
  enter(){requests++},leave(){requests--}}
}
