// Windows SDK packaging only. No credentials, signing, installation or uploads.
const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {execFileSync}=require('node:child_process')
const {parseArgs}=require('node:util')
const {version}=require('../package.json')
const appDir=path.resolve(__dirname,'..')
const previewIdentity={
 name:'247ctrl.PrivatePreview',publisher:'CN=247ctrl Private Preview',
 displayName:'247ctrl Private Preview',publisherDisplayName:'247ctrl Private Preview'
}

function identity({preview=false,store}={}){
 if(preview===true&&store===undefined)return {...previewIdentity}
 if(preview!==false||!store||typeof store!=='object'||Array.isArray(store))
  throw Error('Choose --preview or --identity <Partner Center JSON>.')
 const fields=Object.keys(previewIdentity)
 if(Object.keys(store).length!==fields.length||fields.some(key=>{
  const value=store[key]
  return typeof value!=='string'||!value||value!==value.trim()||/[\x00-\x1f\x7f]/.test(value)
 }))throw Error('Provide exactly these Partner Center fields: '+fields.join(', '))
 const {name,publisher,displayName,publisherDisplayName}=store
 if(!/^[a-zA-Z0-9.-]{3,50}$/.test(name)||!/^CN=\S/.test(publisher)||publisher.length>8192||
    displayName.length>256||publisherDisplayName.length>256||
    name.toLowerCase()===previewIdentity.name.toLowerCase()||
    publisher.toLowerCase()===previewIdentity.publisher.toLowerCase())
  throw Error('Use the reserved Store identity and publisher from Partner Center.')
 return {...store}
}

// Store reserves the fourth field and forbids a zero major. Keep this offset
// for every future release, including the transition from 0.x to 1.x.
function storeVersion(value){
 const parts=typeof value==='string'?value.split('.'):[]
 if(parts.length!==3||parts.some((s,i)=>!/^(0|[1-9]\d{0,4})$/.test(s)||Number(s)>(i?65535:65534)))
  throw Error('Expected a stable version in the Microsoft Store range.')
 return [Number(parts[0])+1,parts[1],parts[2],0].join('.')
}

const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;')
function manifest({name,publisher,displayName,publisherDisplayName},semver=version){
 return `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
 xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
 xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
 IgnorableNamespaces="uap rescap">
 <Identity Name="${escape(name)}" Publisher="${escape(publisher)}" Version="${storeVersion(semver)}" ProcessorArchitecture="x64"/>
 <Properties>
  <DisplayName>${escape(displayName)}</DisplayName>
  <PublisherDisplayName>${escape(publisherDisplayName)}</PublisherDisplayName>
  <Logo>Assets\\StoreLogo.png</Logo>
 </Properties>
 <Dependencies>
  <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0"/>
 </Dependencies>
 <Resources><Resource Language="en-US"/></Resources>
 <Applications>
  <Application Id="App" Executable="app\\247ctrl.exe" EntryPoint="Windows.FullTrustApplication">
   <uap:VisualElements DisplayName="${escape(displayName)}" Description="Preview your videos and run a 24/7 channel on your computer"
    BackgroundColor="transparent" Square44x44Logo="Assets\\Square44x44Logo.png" Square150x150Logo="Assets\\Square150x150Logo.png"/>
  </Application>
 </Applications>
 <Capabilities><rescap:Capability Name="runFullTrust"/></Capabilities>
</Package>
`
}

function sdk(){
 const bin=path.join(process.env['ProgramFiles(x86)'],'Windows Kits','10','bin')
 const tool=fs.existsSync(bin)&&fs.readdirSync(bin).filter(f=>/^10\.0\.\d+\.\d+$/.test(f))
  .sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))
  .map(v=>path.join(bin,v,'x64','makeappx.exe')).find(f=>fs.existsSync(f))
 if(!tool)throw Error('Install the Windows SDK with the x64 MakeAppx tool.')
 return tool
}

async function sha256(file){
 const hash=createHash('sha256')
 for await(const chunk of fs.createReadStream(file))hash.update(chunk)
 return hash.digest('hex')
}

async function verify(layout,unpacked){
 const files=dir=>fs.readdirSync(dir,{recursive:true}).filter(file=>fs.lstatSync(path.join(dir,file)).isFile()).sort()
 const expected=files(layout)
 const actual=files(unpacked).filter(f=>!['AppxBlockMap.xml','[Content_Types].xml'].includes(f))
 if(expected.length!==actual.length||expected.some((f,i)=>f!==actual[i]))throw Error('MSIX file list changed.')
 for(const f of expected){
  if(await sha256(path.join(layout,f))!==await sha256(path.join(unpacked,f)))throw Error('MSIX payload mismatch: '+f)
 }
 console.log('Verified '+expected.length+' files in the extracted MSIX.')
}

async function main(){
 const {values}=parseArgs({options:{preview:{type:'boolean'},identity:{type:'string'}}})
 const settings=identity({preview:values.preview,store:values.identity===undefined?undefined:JSON.parse(fs.readFileSync(values.identity,'utf8'))})
 const xml=manifest(settings)
 if(process.platform!=='win32'||process.arch!=='x64')throw Error('Build the MSIX on Windows x64.')
 process.chdir(appDir)
 const makeappx=sdk()
 if(fs.existsSync('signed-channel.json'))throw Error('Unexpected updater marker. Check for an interrupted signing run.')
 if(!values.preview&&execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim())throw Error('Use a clean checkout for Store packages.')
 const {build,Platform,Arch}=require('electron-builder')
 require('../prepare.cjs').prepare()
 const dest=path.join(appDir,'dist','msix')
 fs.mkdirSync(dest,{recursive:true})
 const temp=fs.mkdtempSync(path.join(dest,'build-'))
 try{
  const output=path.join(temp,'electron'),layout=path.join(temp,'layout'),unpacked=path.join(temp,'unpacked')
  const file='247ctrl-'+storeVersion(version)+'-x64-'+(values.preview?'preview':'store')+'.msix'
  const msix=path.join(temp,file)
  await build({targets:Platform.WINDOWS.createTarget('dir',Arch.x64),publish:'never',
   config:{directories:{output},win:{signExecutable:false}}})
  fs.mkdirSync(layout)
  fs.renameSync(path.join(output,'win-unpacked'),path.join(layout,'app'))
  const resources=path.join(layout,'app','resources')
  const asar=path.join(resources,'app.asar')
  if(fs.existsSync(path.join(resources,'app-update.yml'))||require('@electron/asar').listPackage(asar).some(f=>path.basename(f)==='signed-channel.json'))
   throw Error('Store installs must use Store updates only.')
  fs.writeFileSync(path.join(layout,'AppxManifest.xml'),xml)
  if(values.preview)fs.writeFileSync(path.join(layout,'PrivatePreview.txt'),'Private preview. No Store updates.\n')
  execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(__dirname,'logos.ps1'),path.join(layout,'Assets')],{windowsHide:true})
  execFileSync(makeappx,['pack','/d',layout,'/p',msix,'/h','SHA256'],{windowsHide:true})
  execFileSync(makeappx,['unpack','/p',msix,'/d',unpacked],{windowsHide:true})
  await verify(layout,unpacked)
  const hash=await sha256(msix)
  fs.renameSync(msix,path.join(dest,file))
  console.log('Unsigned MSIX for '+(values.preview?'private testing':'Partner Center review')+': '+path.join(dest,file)+'\nSHA256 '+hash)
 }finally{
  fs.rmSync(temp,{recursive:true,force:true,maxRetries:8,retryDelay:150})
 }
}

module.exports={identity,manifest,storeVersion}
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1})
