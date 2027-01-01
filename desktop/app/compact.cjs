// Build-time only. Keep app files independently compressed for differential
// updates. The two tools come from one reviewed release and change together.
const fs=require('node:fs')
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const {createHash}=require('node:crypto')
const media=['ffmpeg.exe','ffprobe.exe'].map(name=>'resources/runtime/media/'+name)
const digest=file=>createHash('sha512').update(fs.readFileSync(file)).digest('hex').toUpperCase()

function inventory(listing){
 const entries=new Map()
 for(const section of listing.replaceAll('\r','').split('\n\n')){
  const fields=Object.fromEntries(section.split('\n').filter(l=>l.includes(' = ')).map(l=>l.split(' = ')))
  if(!fields.Path)continue
  const name=fields.Path.replaceAll('\\','/')
  if(entries.has(name)||!fields.Size||Number(fields.Size)>0&&!fields.CRC)throw Error('Unexpected archive member')
  entries.set(name,{size:fields.Size,crc:fields.CRC,block:fields.Block,method:fields.Method})
 }
 if(!media.every(name=>entries.get(name)?.crc))throw Error('Missing playback tool in package')
 return entries
}

function verify(before,after){
 if(before.size!==after.size)throw Error('Package contents changed')
 for(const [name,entry] of before){
  const item=after.get(name)
  if(!item||item.crc!==entry.crc||item.size!==entry.size)throw Error('Package member changed')
 }
 const block=after.get(media[0]).block
 for(const [name,item] of after){
  if(media.includes(name)){
   if(!block||item.block!==block||!/^BCJ LZMA2(:\d+)?$/.test(item.method))throw Error('Unsupported media compression')
  }else if(item.block===block)throw Error('Only media may share the compression block')
 }
}

async function compactMedia([defines]){
 const file=defines.APP_64
 if(!file?.endsWith('.nsis.7z')||defines.APP_32||defines.APP_ARM64||defines.APP_PACKAGE_URL||
    !fs.lstatSync(file).isFile()||digest(file)!==defines.APP_64_HASH)throw Error('Expected the verified offline Windows x64 package')
 const exe=await require('app-builder-lib/out/toolsets/7zip').getPath7za()
 const dir=fs.mkdtempSync(path.join(path.dirname(file),'tools-'))
 const run=(...args)=>execFileSync(exe,args,{cwd:dir,windowsHide:true,encoding:'utf8',timeout:300000,maxBuffer:16*1024**2})
 const list=f=>inventory(run('l','-slt','-ba',f))
 try{
  const before=list(file)
  const next=path.join(dir,'next.7z')
  run('x',file,...media)
  fs.copyFileSync(file,next)
  run('d',next,...media)
  run('a','-mx=9','-md=128m','-ms=on','-mmt=2','-mf=BCJ','-mtc=off','-mtm=off','-mta=off',next,...media)
  verify(before,list(next))
  run('t',next)
  run('x','-ocheck',next,...media)
  for(const name of media){
   if(digest(path.join(dir,name))!==digest(path.join(dir,'check',name)))throw Error('Playback tool verification failed')
  }
  const saved=fs.statSync(file).size-fs.statSync(next).size
  if(saved>0){
   const hash=digest(next)
   fs.renameSync(next,file)
   defines.APP_64_HASH=hash
   console.log('Media compression saved '+saved+' bytes')
  }
 }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})}
 return false // continue with normal NSIS assembly, signing and blockmap generation
}

module.exports={compactMedia,inventory,verify}
if(require.main===module){
 const {build,Platform,Arch}=require('electron-builder')
 build({targets:Platform.WINDOWS.createTarget('nsis',Arch.x64),publish:'never',effectiveOptionComputed:compactMedia})
  .catch(e=>{console.error(e);process.exitCode=1})
}
