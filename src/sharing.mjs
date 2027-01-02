import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import crash from './crash.cjs'

// The request body is never recorded. Only count the response to a named
// dashboard command. Success means the command was accepted, not that a
// downstream job finished or a viewer received a stream.
export const features=['preview','broadcast','upload','archive','schedule','transcribe','program']
const counters=[...features,...features.map(key=>key+'Failed')]
export function featureFor(route,d={}){
 if(route==='/api/rehearse')return 'preview'
 if(route==='/api/start')return d.test===true?'preview':'broadcast'
 if(route==='/api/transfer'&&d.action==='finish')return 'upload'
 if(route==='/api/workflow'&&d.action==='arm')return 'schedule'
 if(route==='/api/program'&&d.action==='save')return 'program'
 if(route==='/api/editorial'&&d.action==='search')return 'archive'
 if(route==='/api/editorial'&&d.action==='transcribe')return 'transcribe'
}

const day=86400000
const build=value=>typeof value==='string'&&/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(value)
const os=['win32','darwin','linux'].includes(process.platform)?process.platform:'other'
const positive=n=>Number.isSafeInteger(n)&&n>0
const subset=(keys,values,valid)=>Object.fromEntries(keys.filter(key=>valid(values?.[key])).map(key=>[key,values[key]]))

export function createSharing(dir,version,{request=fetch,now=Date.now}={}){
 const file=path.join(dir,'.sharing.json')
 let usage=false,crashes=false,since=0,reported={},start=0,counts={},dirty=false
 let active,failed=false,retryAt=0,generation=0
 // Only this local file has consent dates and delivery cursors. Rebuild
 // everything from known fields so corrupted local data cannot add payloads.
 try{
  const stat=fs.lstatSync(file,{bigint:true})
  if(stat.isFile()&&stat.nlink===1n&&stat.ino>0n&&stat.size<=2048n){
   const data=JSON.parse(fs.readFileSync(file,'utf8'))
   // A library restored from a backup or copied to another machine should
   // require fresh consent. This file number stays local to the library.
   if(data?.schema===1&&data.entry===String(stat.ino)){
    if(data.crashes===true&&positive(data.since)){
     crashes=true
     since=data.since
     reported=subset(crash.components,data.reported,positive)
    }
    if(data.usage===true&&(data.start===0||positive(data.start))){
     usage=true
     start=data.start
     if(start&&data.version===version)counts=subset(counters,data.counts,n=>positive(n)&&n<=9999)
    }
   }
  }
 }catch{}
 function save(){
  if(!dirty)return
  const tmp=file+'.'+randomUUID()+'.tmp'
  try{
   const fd=fs.openSync(tmp,'wx',0o600)
   try{
    const entry=String(fs.fstatSync(fd,{bigint:true}).ino)
    fs.writeFileSync(fd,JSON.stringify({schema:1,entry,usage,crashes,since,reported,start,counts,version}))
   }finally{fs.closeSync(fd)}
   fs.renameSync(tmp,file)
   dirty=false
  }finally{
   if(dirty)try{fs.unlinkSync(tmp)}catch{}
  }
 }
 function configure(kind,enabled){
  if(!['usage','crashes'].includes(kind)||typeof enabled!=='boolean')throw Error('Choose a sharing option.')
  if((kind==='usage'?usage:crashes)===enabled)return save()
  active?.abort()
  if(kind==='usage'){
   generation++
   usage=enabled
   counts={}
   start=0
  }else{
   crashes=enabled
   reported=enabled?Object.fromEntries(crash.history(dir).map(({component,at})=>[component,at])):{}
   since=enabled?now():0
  }
  failed=false
  retryAt=0
  dirty=true
  try{save()}catch{
   // Never enable sharing when consent cannot be persisted. A disabled
   // preference stays off in this process even if the disk is full.
   if(kind==='usage')usage=false
   else crashes=false
   throw Error('Could not save sharing settings. Check storage and try again before restarting.')
  }
 }
 function begin(){
  if(!usage)return
  const consent=generation
  return (feature,ok)=>{if(generation===consent)count(feature,ok)}
 }
 function count(feature,ok){
  if(!usage||!features.includes(feature))return
  if(!Object.keys(counts).length||now()-start>=7*day){counts={};start=now()}
  const key=ok?feature:feature+'Failed'
  counts[key]=Math.min(9999,(counts[key]||0)+1)
  dirty=true
 }
 function pending(){
  const items=[]
  if(usage&&Object.keys(counts).length&&build(version)){
   if(now()-start<7*day)items.push({body:{schema:1,version,os,kind:'usage',counts:{...counts}}})
   else{counts={};start=0;dirty=true}
  }
  if(crashes)for(const {at,version,component,reason,code,mode,frame} of crash.history(dir)){
   if(!build(version)||at<=since||at<=(reported[component]||0))continue
   items.push({at,body:{schema:1,version,os,kind:'crash',component,reason,code,mode,
    file:frame?.file||'unknown',line:frame?.line<=999999?frame.line:0}})
  }
  return items
 }
 function view(){
  return {usage,crashes,failed,pending:pending().map(item=>item.body)}
 }
 async function flush(){
  if(active||!dirty&&!usage&&!crashes)return
  const controller=active=new AbortController()
  try{
   const items=pending()
   save()
   if(now()<retryAt)return
   for(const {body,at} of items){
    if(body.kind==='usage'&&now()-start<day)continue
    const response=await request('https://get247ctrl.com/api/diagnostics',{
     method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
     redirect:'error',credentials:'omit',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(5000)])
    })
    if(controller.signal.aborted)return
    if(response.status!==204){await response.body?.cancel();throw Error()}
    if(body.kind==='crash')reported[body.component]=at
    else{
     // Preserve new actions recorded while the request was in flight.
     for(const [key,n] of Object.entries(body.counts)){
      counts[key]-=n
      if(!counts[key])delete counts[key]
     }
     start=Object.keys(counts).length?now():0
    }
    dirty=true
    save()
   }
   failed=false
  }catch{
   if(!controller.signal.aborted){failed=true;retryAt=now()+3600000}
  }finally{active=null}
 }
 function close(){
  active?.abort()
  try{save()}catch{}
 }
 return {view,configure,count,begin,flush,close}
}
