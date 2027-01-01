// Run only on a protected native build host. Never publish from the signing job.
const fs=require('node:fs')
const {createPublicKey}=require('node:crypto')
const {execFileSync}=require('node:child_process')
const path=require('node:path')

function updateChannel(env){
 if(!env.DESKTOP_UPDATE_PUBLIC_KEY)return {}
 const pem=fs.readFileSync(env.DESKTOP_UPDATE_PUBLIC_KEY,'utf8').trim()
 if(!/^-----BEGIN PUBLIC KEY-----[\r\nA-Za-z0-9+/=]+-----END PUBLIC KEY-----$/.test(pem))throw Error('Provide only the Ed25519 public key in SPKI PEM format.')
 const key=createPublicKey(pem)
 if(key.asymmetricKeyType!=='ed25519')throw Error('The interface update key must use Ed25519.')
 return {updatePublicKey:key.export({format:'pem',type:'spki'})}
}

function assertUpgrade(version,stable){
 const parse=v=>{
  if(!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v))throw Error('Use a stable release version.')
  return v.split('.').map(BigInt)
 }
 const current=parse(stable),candidate=parse(version)
 for(let i=0;i<3;i++){
  if(candidate[i]>current[i])return
  if(candidate[i]<current[i])break
 }
 throw Error('Choose a version newer than the published release.')
}
function signingConfig(platform,env){
 const mac=platform==='darwin',win=platform==='win32'
 if(!mac&&!win)throw Error('Linux releases need signed repository metadata.')
 const azure=win&&!!(env.AZURE_SIGN_ENDPOINT||env.AZURE_SIGN_ACCOUNT||env.AZURE_SIGN_PROFILE)
 if(azure&&env.CSC_LINK)throw Error('Select one Windows signing provider.')
 const keys=azure?['AZURE_SIGN_ENDPOINT','AZURE_SIGN_ACCOUNT','AZURE_SIGN_PROFILE']:['CSC_LINK','CSC_KEY_PASSWORD']
 keys.push(...(mac?['APPLE_ID','APPLE_APP_SPECIFIC_PASSWORD','APPLE_TEAM_ID']:['WINDOWS_PUBLISHER']))
 for(const key of keys)if(!env[key]?.trim())throw Error('Signing unavailable. Missing '+key)
 const base=require('./package.json').build
 // Builder merges these overrides with package.json. Repeating extraResources
 // schedules concurrent copies of the same runtime into the signing directory.
 const config={appId:base.appId,forceCodeSigning:true,directories:{output:'dist/signed'},
  files:['signed-channel.json'],
  publish:[{provider:'github',owner:'itsanderz',repo:'247ctrl'}]}
 if(mac){
  config.mac={hardenedRuntime:base.mac.hardenedRuntime,notarize:true,binaries:['Contents/Resources/runtime/media/ffmpeg','Contents/Resources/runtime/media/ffprobe']}
  // Stapling modifies the DMG. Only the unchanged Mac ZIP belongs in the update feed.
  config.dmg={sign:true,writeUpdateInfo:false}
 }
 else{
  const publisherName=env.WINDOWS_PUBLISHER
  const provider=azure?{azureSignOptions:{
   publisherName,endpoint:env.AZURE_SIGN_ENDPOINT,codeSigningAccountName:env.AZURE_SIGN_ACCOUNT,
   certificateProfileName:env.AZURE_SIGN_PROFILE,fileDigest:'SHA256',timestampDigest:'SHA256'
  }}:{signtoolOptions:{publisherName:[publisherName]}}
  config.win={verifyUpdateCodeSignature:base.win.verifyUpdateCodeSignature,...provider}
 }
 return config
}
async function verifyNativeArtifacts(artifacts){
 const mac=process.platform==='darwin'
 const installer=artifacts.find(f=>f.endsWith(mac?'.dmg':'.exe'))
 if(!installer)throw Error('Missing native installer.')
 if(mac){
  if(!artifacts.some(f=>f.endsWith('.zip')))throw Error('Missing Mac updater ZIP.')
  execFileSync('codesign',['--verify','--strict',installer])
  const {APPLE_ID:appleId,APPLE_APP_SPECIFIC_PASSWORD:appleIdPassword,APPLE_TEAM_ID:teamId}=process.env
  await require('@electron/notarize').notarize({appPath:installer,appleId,appleIdPassword,teamId})
  execFileSync('xcrun',['stapler','validate',installer])
  execFileSync('spctl',['--assess','--type','open','--context','context:primary-signature',installer])
 }else{
  const unpacked=path.join(path.dirname(installer),'win-unpacked')
  const files=[installer,path.join(unpacked,'247ctrl.exe'),...['ffmpeg.exe','ffprobe.exe'].map(f=>path.join(unpacked,'resources/runtime/media',f))]
  for(const file of files){
   execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`
    $ErrorActionPreference='Stop'
    $sig=Get-AuthenticodeSignature -LiteralPath $env:CHECK_SIGNED_FILE
    if($sig.Status -ne 'Valid' -or !$sig.TimeStamperCertificate){throw 'Invalid signature or missing timestamp'}
    if($sig.SignerCertificate.GetNameInfo('SimpleName',$false) -cne $env:WINDOWS_PUBLISHER){throw 'Unexpected publisher'}
   `],{windowsHide:true,env:{...process.env,CHECK_SIGNED_FILE:file}})
  }
 }
}
async function sign(){
 const config=signingConfig(process.platform,process.env)
 assertUpgrade(require('./package.json').version,require('../../release/stable.json').version)
 const channel=updateChannel(process.env)
 const {build,Platform}=require('electron-builder')
 if(execFileSync('git',['status','--porcelain'],{encoding:'utf8'}).trim())throw Error('Sign only from a clean release checkout.')
 require('./prepare.cjs').prepare()
 fs.writeFileSync('signed-channel.json',JSON.stringify(channel),{flag:'wx'})
 try{
  const target=process.platform==='darwin'?Platform.MAC:Platform.WINDOWS
  const artifacts=await build({targets:target.createTarget(),config,publish:'never',
   ...(process.platform==='win32'?{effectiveOptionComputed:require('./compact.cjs').compactMedia}:{})})
  await verifyNativeArtifacts(artifacts)
  const mac=process.platform==='darwin'
  const installer=artifacts.find(f=>f.endsWith(mac?'.dmg':'.exe'))
  const update=mac?artifacts.find(f=>f.endsWith('.zip')):installer
  const {nativeFeed}=await import('../../release/artifacts.mjs')
  nativeFeed({version:require('./package.json').version,
   revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
   platform:mac?'mac':'windows',rollout:Number(process.env.RELEASE_ROLLOUT||100),
   installer:path.resolve(installer),update:path.resolve(update)})
 }finally{fs.unlinkSync('signed-channel.json')}
}
if(require.main===module)sign().catch(err=>{
 // Tool diagnostics may contain certificate locations or notarization arguments.
 console.error(/^Signing unavailable|^Choose a version|^Sign only|^Provide only|^The interface update key/.test(err.message)?err.message:'Signing or verification failed. Keep this build private.')
 process.exitCode=1
})
module.exports={signingConfig,updateChannel,assertUpgrade}
