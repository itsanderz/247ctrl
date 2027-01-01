import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'

const root='https://github.com/itsanderz/247ctrl/releases'
const types={windows:['nsis','zip'],mac:['dmg','zip'],debian:['deb'],linux:['appimage','zip']}
const extensions={nsis:'.exe',dmg:'.dmg',zip:'.zip',deb:'.deb',appimage:'.AppImage'}
export const validVersion=v=>typeof v==='string'&&/^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/.test(v)
export const validSHA=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s)

export function validate(record){
 const {schema,version,revision,rollout,downloads}=record
 if(schema!==1||!validVersion(version)||!validSHA(revision)||!Number.isInteger(rollout)||rollout<0||rollout>100)throw Error('Invalid release header')
 const portable=downloads&&Object.hasOwn(downloads,'windowsZip')
 if(!downloads||Object.keys(downloads).length!==(portable?5:4))throw Error('Expected all four download options')
 if(portable&&(downloads.windows?.kind!=='nsis'||downloads.windowsZip?.signed!==false))
  throw Error('The optional Windows ZIP accompanies a signed installer')
 const files=new Set()
 for(const [target,allowed] of Object.entries(portable?{...types,windowsZip:['zip']}:types)){
  const a=downloads[target]
  if(!a||!allowed.includes(a.kind)||!/^247ctrl-[A-Za-z0-9._-]+$/.test(a.file)||!a.file.endsWith(extensions[a.kind])||files.has(a.file))throw Error('Invalid asset for '+target)
  if(!Number.isSafeInteger(a.bytes)||a.bytes<1||!/^[a-f0-9]{64}$/.test(a.sha256)||typeof a.signed!=='boolean')throw Error('Invalid verification data for '+target)
  if(['nsis','dmg'].includes(a.kind)&&!a.signed)throw Error('A preview installer cannot be promoted')
  if(a.kind==='zip'&&a.file!=='247ctrl-'+(target==='mac'?'macos':target==='windowsZip'?'windows':target)+'.zip')throw Error('Wrong platform archive')
  if(['nsis','dmg'].includes(a.kind)&&!a.file.includes('-'+version+'-'))throw Error('Wrong installer version')
  files.add(a.file)
 }
 return record
}

export function table(record){
 const {version,downloads}=validate(record)
 const headers=['| Computer | Download | First launch |','| --- | --- | --- |']
 const options=[
  ['windows','Windows 10 or 11, x64','Download for Windows','Choose **Extract All**, open the `247` folder and double-click `Start 247.cmd`','Open the installer. Mission Control opens automatically.'],
  ['debian','Ubuntu or Debian desktop','Install the .deb','Install the package and open 247ctrl from Applications'],
  ['linux','Other Linux','Download for Linux','Extract and run `sh "./Start 247.sh"`','Allow the AppImage to run as a program and open it.'],
  ['mac','Mac','Download for Mac','Extract and double-click `Start 247.command`','Open the disk image and drag 247ctrl to Applications.']
 ]
 const rows=options.map(([target,label,text,portable,native])=>{
  const a=downloads[target]
  const step=['deb','zip'].includes(a.kind)?portable:native
  return '| '+label+' | ['+text+']('+root+'/download/v'+version+'/'+a.file+') | '+step+' |'
 })
 const note=[]
 if(downloads.windowsZip)note.push('Prefer the launcher? [Download the unsigned Windows ZIP]('+root+'/download/v'+version+'/'+downloads.windowsZip.file+'), extract it and open `247/Start 247.cmd`.')
 const unsigned=options.filter(([k])=>!downloads[k].signed)
 if(unsigned.length===options.length)note.push('The current packages are unsigned.')
 else if(unsigned.length)note.push('Unsigned packages: '+unsigned.map(([,name])=>name).join(', ')+'.')
 if(downloads.windows.kind==='zip')note.push('On Windows, the launcher can install missing video tools with your approval.')
 if(Object.values(downloads).some(a=>a.kind==='zip'))note.push('For ZIP downloads, keep the launcher open while using the app.')
 return [...headers,...rows,...(note.length?['',note.join(' ')]:[]),'','[Checksums and release notes]('+root+'/tag/v'+version+')'].join('\n')
}

export function digest(file,algorithm='sha256',encoding='hex'){
 const hash=createHash(algorithm)
 const fd=fs.openSync(file,'r'),buffer=Buffer.alloc(1024*1024)
 try{
  for(let count;(count=fs.readSync(fd,buffer,0,buffer.length,null));)hash.update(buffer.subarray(0,count))
  return hash.digest(encoding)
 }finally{fs.closeSync(fd)}
}
export function verifyDownloads(record,dir){
 for(const {bytes,sha256,file} of Object.values(validate(record).downloads)){
  const target=path.join(dir,file),stat=fs.lstatSync(target)
  if(!stat.isFile()||stat.size!==bytes||digest(target)!==sha256)throw Error('Download mismatch: '+file)
 }
}
