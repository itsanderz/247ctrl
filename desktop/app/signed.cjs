// Release-only entry point. The updater marker must never enter development builds.
const fs=require('node:fs')
const {build,Platform}=require('electron-builder')
const env=process.env
const mac=process.platform==='darwin'
const win=process.platform==='win32'
async function sign(){
 if(!mac&&!win)throw Error('Use the OS package manager for Linux releases.')
 const required=['CSC_LINK','CSC_KEY_PASSWORD',...(mac?['APPLE_ID','APPLE_APP_SPECIFIC_PASSWORD','APPLE_TEAM_ID']:['WINDOWS_PUBLISHER'])]
 for(const key of required)if(!env[key])throw Error('Signing unavailable. Missing '+key)
 require('./prepare.cjs')
 fs.writeFileSync('signed-channel.json','{}',{flag:'wx'})
 try{
  const config={...require('./package.json').build,forceCodeSigning:true}
  if(mac)config.mac={...config.mac,notarize:true}
  if(win)config.win={...config.win,publisherName:[env.WINDOWS_PUBLISHER]}
  await build({targets:(mac?Platform.MAC:Platform.WINDOWS).createTarget(),config,publish:'never'})
 }finally{fs.unlinkSync('signed-channel.json')}
}
sign().catch(err=>{console.error(err.message);process.exitCode=1})
