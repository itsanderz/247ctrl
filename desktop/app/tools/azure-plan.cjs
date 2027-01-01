// Inspect the actual merged configuration without building, signing or publishing.
// Only the preflight's restricted child process loads desktop build dependencies.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {Packager,Arch}=require('app-builder-lib')
const {AppInfo}=require('app-builder-lib/out/appInfo')
const {WinPackager}=require('app-builder-lib/out/winPackager')
const {WindowsSignAzureManager}=require('app-builder-lib/out/codeSign/windowsSignAzureManager')
const {getFileMatchers,getMainFileMatchers}=require('app-builder-lib/out/fileMatcher')
const {getAppUpdatePublishConfiguration}=require('app-builder-lib/out/publish/PublishManager')
const {signingConfig}=require('../signed.cjs')

async function inspect(){
 const dir=path.resolve(__dirname,'..')
 const fixture={WINDOWS_PUBLISHER:'Example Publisher',AZURE_SIGN_ACCOUNT:'example',
  AZURE_SIGN_ENDPOINT:'https://example.invalid',AZURE_SIGN_PROFILE:'example-profile'}
 const config=signingConfig('win32',fixture)
 const packager=new Packager({projectDir:dir,config,publish:'never'})
 await packager.validateConfig()
 packager._appInfo=new AppInfo(packager,null)
 const win=new WinPackager(packager)
 const merged=packager.config,options=win.platformSpecificBuildOptions
 assert.equal(merged.appId,require('../package.json').build.appId)
 assert.equal(merged.directories.output,'dist/signed')
 assert.equal(merged.forceCodeSigning,true)
 assert.equal(options.target,'nsis')
 assert.equal(merged.nsis.differentialPackage,true)
 assert.equal(options.verifyUpdateCodeSignature,true)
 assert.equal(options.signtoolOptions,undefined)
 assert.deepEqual(options.azureSignOptions,{
  publisherName:fixture.WINDOWS_PUBLISHER,endpoint:fixture.AZURE_SIGN_ENDPOINT,
  codeSigningAccountName:fixture.AZURE_SIGN_ACCOUNT,certificateProfileName:fixture.AZURE_SIGN_PROFILE,
  fileDigest:'SHA256',timestampDigest:'SHA256'
 })
 const output=path.resolve(dir,merged.directories.output)
 const expand=value=>win.expandMacro(value,'x64')
 const copies=getFileMatchers(merged,'extraResources',output,{defaultSrc:dir,macroExpander:expand,
  customBuildOptions:options,globalOutDir:output})
 assert.deepEqual(copies.map(({from,to})=>[from,to]),[[path.join(dir,'runtime'),path.join(output,'runtime')]])
 const transform=win.createTransformerForExtraFiles({appOutDir:output})
 for(const tool of ['ffmpeg.exe','ffprobe.exe'])assert.ok(transform(path.join(copies[0].to,'media',tool)))
 const [files]=getMainFileMatchers(dir,output,expand,options,win,output,false)
 const include=files.createFilter(),stat=fs.statSync(path.join(dir,'main.cjs'))
 for(const file of ['main.cjs','signed-channel.json'])assert.ok(include(path.join(dir,file),stat))
 for(const file of ['signed.cjs','tools/azure-plan.cjs','tools/azure-preflight.cjs'])assert.ok(!include(path.join(dir,file),stat))

 // The normal signingManager getter initializes PowerShell and installs a module.
 // Only the pure publisher-name resolver is needed for app-update.yml.
 win.signingManager={value:new WindowsSignAzureManager(win)}
 const feed=await getAppUpdatePublishConfiguration(win,null,Arch.x64,false)
 assert.equal(feed.provider,'github')
 assert.equal(feed.owner,'itsanderz')
 assert.equal(feed.repo,'247ctrl')
 assert.deepEqual(feed.publisherName,[fixture.WINDOWS_PUBLISHER])
}
inspect().catch(()=>{process.exitCode=1})
