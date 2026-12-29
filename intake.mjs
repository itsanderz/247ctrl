import fs from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'

export const block=4*1024*1024
const ensure=(ok,msg)=>{if(!ok)throw Error(msg)}
const hash=data=>createHash('sha256').update(data).digest('hex')

// One staging slot per installation. The caller serializes access with imports.
export function intake(dir){
 const meta=dir+'/.upload.json',part=dir+'/.upload.part'
 const read=()=>fs.existsSync(meta)?JSON.parse(fs.readFileSync(meta)):null
 const save=m=>{
  fs.writeFileSync(meta+'.tmp',JSON.stringify(m),{mode:0o600})
  fs.renameSync(meta+'.tmp',meta)
 }
 function discard(){
  for(const p of [meta,part,meta+'.tmp'])fs.rmSync(p,{force:true})
 }
 function expire(){
  if(!fs.existsSync(meta)||Date.now()-fs.statSync(meta).mtimeMs>86400000)discard()
 }
 function current(id){
  const m=read()
  ensure(m&&id===m.id,'Upload changed. Select the file again.')
  return m
 }
 function begin({name,size,preset}){
  expire()
  ensure(typeof name==='string'&&name.length<=255&&Number.isSafeInteger(size)&&size>0&&size<=1e10,'Choose a video up to 10 GB.')
  ensure(['auto','original','1080','720'].includes(preset),'Choose an upload quality.')
  const m=read()
  if(m){
   ensure(m.name===name&&m.size===size,'Another upload is paused. Resume it or discard it first.')
   save({...m,preset})
   return {...m,preset,block}
  }
  const next={id:randomUUID(),name,size,preset,offset:0,hashes:[]}
  fs.writeFileSync(part,'',{flag:'wx',mode:0o600})
  save(next)
  return {...next,block}
 }
 async function append(id,offset,digest,stream){
  const m=current(id),length=Math.min(block,m.size-m.offset)
  ensure(offset===m.offset&&length>0,'Offset changed. Reselect the file.')
  const chunks=[]
  let bytes=0
  for await(const c of stream){
   bytes+=c.length
   ensure(bytes<=length,'Chunk too large.')
   chunks.push(c)
  }
  const data=Buffer.concat(chunks)
  ensure(bytes===length&&hash(data)===digest,'Chunk failed verification. Reselect the file.')
  const disk=fs.statfsSync(dir)
  ensure(disk.bavail*disk.bsize>=length+1e9,'Keep at least 1 GB free.')
  const handle=await fs.promises.open(part,'r+')
  try{
   ensure((await handle.stat()).size>=offset,'Incomplete staging file. Discard and retry.')
   await handle.truncate(offset)
   const result=await handle.write(data,0,length,offset)
   ensure(result.bytesWritten===length,'Short write. Reselect to retry.')
   await handle.datasync()
  }finally{await handle.close()}
  m.offset+=length
  m.hashes.push(digest)
  save(m)
  return {offset:m.offset}
 }
 async function finish(id){
  const m=current(id)
  ensure(m.offset===m.size&&fs.statSync(part).size===m.size,'Upload incomplete.')
  const full=createHash('sha256')
  let i=0
  const handle=await fs.promises.open(part,'r')
  try{
   const buf=Buffer.allocUnsafe(block)
   for(let pos=0;pos<m.size;pos+=block){
    const len=Math.min(block,m.size-pos)
    const {bytesRead}=await handle.read(buf,0,len,pos)
    ensure(bytesRead===len&&hash(buf.subarray(0,len))===m.hashes[i++],'Staged video changed. Discard and retry.')
    full.update(buf.subarray(0,len))
   }
  }finally{await handle.close()}
  return {...m,digest:full.digest('hex'),part}
 }
 return {begin,append,finish,discard,expire}
}

// Warm the OS page cache ahead of the estimated next concat boundary.
export function prefetch(dir,playlist,alive,clock=()=>performance.now()){
 if(playlist.length<2||playlist.some(v=>!Number.isFinite(v.duration)||v.duration<=0))return
 const period=playlist.reduce((sum,v)=>sum+v.duration,0),start=clock()
 let last='',pending=false
 async function tick(){
  if(!alive()){clearInterval(timer);return}
  if(pending)return
  let remaining=((clock()-start)/1000)%period
  const i=playlist.findIndex(v=>(remaining-=v.duration)<0)
  const next=playlist[(i+1)%playlist.length]
  if(remaining < -10||!next.digest||next.digest===last||next.digest===playlist[i]?.digest||!/^[0-9a-f-]{36}$/.test(next.id))return
  pending=true
  try{
   const f=await fs.promises.open(dir+'/'+next.id+'.mp4',fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW)
   try{
    const buf=Buffer.allocUnsafe(1024*1024)
    await f.read(buf,0,buf.length,0)
    if(next.size>buf.length&&alive())await f.read(buf,0,Math.min(buf.length,next.size-buf.length),Math.max(buf.length,next.size-buf.length))
    last=next.digest
   }finally{await f.close()}
  }catch{/* Cache misses must never interrupt the publisher. */}
  finally{pending=false}
 }
 const timer=setInterval(tick,2000).unref()
 void tick()
 return ()=>clearInterval(timer)
}
