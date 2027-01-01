// Local diagnostics only. Never pass credentials to the builder or print values.
const fs=require('node:fs')
const path=require('node:path')
const {spawnSync}=require('node:child_process')
const {assertUpgrade}=require('../signed.cjs')
const app=path.resolve(__dirname,'..')

function settingsIssues(env){
 const issues=[]
 for(const key of ['AZURE_SIGN_ENDPOINT','AZURE_SIGN_ACCOUNT','AZURE_SIGN_PROFILE','WINDOWS_PUBLISHER']){
  const value=env[key]
  if(!value?.trim())issues.push('Set '+key+' on the signing host.')
  else if(value!==value.trim()||/[\r\n]/.test(value))issues.push('Remove extra whitespace from '+key+'.')
 }
 if(env.AZURE_SIGN_ENDPOINT?.trim()&&!/^https:\/\/[a-z0-9]+\.codesigning\.azure\.net\/?$/i.test(env.AZURE_SIGN_ENDPOINT)){
  issues.push('Use the regional HTTPS account endpoint for AZURE_SIGN_ENDPOINT.')
 }
 if(env.CSC_LINK)issues.push('Unset CSC_LINK before using Azure signing.')
 return issues
}

function hostIssues(){
 const issues=settingsIssues(process.env)
 if(process.platform!=='win32'||process.arch!=='x64')issues.push('Use Windows with x64 Node.js.')
 else{
  const dirs=(process.env.PATH||'').split(path.delimiter).map(dir=>dir.replace(/^"|"$/g,'')).filter(path.isAbsolute)
  const tools=['powershell.exe','tar.exe']
  if(!process.env.DESKTOP_MEDIA_ARCHIVE)tools.push('curl.exe')
  for(const tool of tools){
   if(!dirs.some(dir=>fs.existsSync(path.join(dir,tool))))issues.push('Add '+tool+' to PATH.')
  }
 }
 const git=spawnSync('git',['--no-optional-locks','status','--porcelain'],{cwd:app,encoding:'utf8',windowsHide:true,timeout:15000})
 if(git.status!==0||git.stdout.trim())issues.push('Use a clean release checkout with Git available.')
 if(fs.existsSync(path.join(app,'signed-channel.json')))issues.push('Check the leftover updater marker from an interrupted signing run.')
 const desktop=require('../package.json'),server=require('../../../package.json')
 if(desktop.version!==server.version)issues.push('Match the desktop and server versions.')
 try{assertUpgrade(desktop.version,require('../../../release/stable.json').version)}
 catch{issues.push('Use a release version newer than the published version.')}
 return issues
}

function planIssue(run=spawnSync){
 // Restrict the build library to reading this app. Discard all third-party output.
 const permission=process.allowedNodeEnvironmentFlags.has('--permission')?'--permission':'--experimental-permission'
 const result=run(process.execPath,[permission,'--allow-fs-read='+app,'tools/azure-plan.cjs'],{
  env:{SystemRoot:process.env.SystemRoot},cwd:app,windowsHide:true,stdio:'ignore',timeout:60000
 })
 if(result.status!==0)return 'Could not verify the Windows signing plan. Run npm ci in desktop/app and check the builder configuration.'
}

function main(args){
 const planOnly=args.length===1&&args[0]==='--plan'
 if(args.length&&!planOnly)throw Error()
 const failure=planIssue()
 if(failure)console.error(failure)
 else console.log('Offline plan passed with placeholders. One runtime copy, signed media tools and a publisher-checked NSIS update feed are configured.')
 const issues=planOnly?[]:hostIssues()
 for(const issue of issues)console.error(issue)
 if(failure||issues.length)process.exitCode=1
 else if(!planOnly)console.log('Local host and signing settings passed.')
 console.log('No signing or publishing attempted. Azure identity, access and certificate details require separate verification.')
}
if(require.main===module){
 try{main(process.argv.slice(2))}
 catch{console.error('Cannot complete local checks. Run signed:check with no options or with --plan.');process.exitCode=1}
}
module.exports={settingsIssues,planIssue}
