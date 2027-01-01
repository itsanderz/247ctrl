import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {describe} from './artifacts.mjs'
import {validate,verifyDownloads,digest} from './catalog.mjs'
import signing from '../desktop/app/signed.cjs'

process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const run=(cmd,...args)=>execFileSync(cmd,args,{stdio:'inherit'})
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const read=file=>fs.readFileSync(file,'utf8')
const json=file=>JSON.parse(read(file))
const revision=git('rev-parse','HEAD'),{version}=json('package.json')
if(git('status','--porcelain'))throw Error('Commit the reviewed release first.')
run(process.execPath,'release/manage.mjs','check')
run(process.execPath,'deploy/build.mjs')
if(git('status','--porcelain')||!read('deploy/payload.js').startsWith('const installerReady=true\n'))throw Error('Verify and commit the installer pin before packaging')
run(process.execPath,'deploy/major-release.mjs')
run(process.execPath,'docs/package.mjs')
const debian=process.platform==='linux'
if(debian)run('sh','desktop/build-deb.sh')
const dir='release/out/candidates'
fs.mkdirSync(dir,{recursive:true})
const out=fs.mkdtempSync(join(dir,'v'+version+'-'+revision.slice(0,8)+'-'))
const downloads={},names=new Set()
let rollout
function copy(from,file){
 if(names.has(file)||!fs.lstatSync(join(from,file)).isFile())throw Error('Duplicate or missing release file')
 fs.copyFileSync(join(from,file),join(out,file),fs.constants.COPYFILE_EXCL)
 names.add(file)
}
// Consume protected build outputs only. Never scan dist or include previews.
for(const input of process.argv.slice(2)){
 const receipt=json(input),from=resolve(input,'..')
 const {platform,asset,archive,blockmap,feed,feedHash}=receipt
 signing.assertUpgrade(version,json('release/stable.json').version)
 if(!['windows','mac'].includes(platform)||downloads[platform]||receipt.version!==version||receipt.revision!==revision||
  !Number.isInteger(receipt.rollout)||receipt.rollout<1||receipt.rollout>100||receipt.rollout!==(rollout??receipt.rollout)||
  feed!==(platform==='windows'?'latest.yml':'latest-mac.yml')||!asset.signed||asset.kind!==(platform==='windows'?'nsis':'dmg'))throw Error('Mismatched native release')
 rollout=receipt.rollout
 for(const item of [asset,archive,blockmap]){
  if(!isDeepStrictEqual(describe(from,item.file,item.kind,item.signed),item))throw Error('Damaged native artifact')
  if(!names.has(item.file))copy(from,item.file)
 }
 const metadata=json(join(from,feed))
 if(digest(join(from,feed))!==feedHash||metadata.version!==version||metadata.stagingPercentage!==rollout||
    metadata.path!==archive.file||metadata.files.length!==1||metadata.files[0].url!==archive.file||
    metadata.files[0].sha512!==digest(join(out,archive.file),'sha512','base64')||blockmap.file!==archive.file+'.blockmap')throw Error('Mismatched updater metadata')
 copy(from,feed)
 downloads[platform]=asset
}
for(const [target,file] of Object.entries({windows:'247ctrl-windows.zip',mac:'247ctrl-macos.zip',linux:'247ctrl-linux.zip',...(debian?{debian:'247ctrl-linux.deb'}:{})})){
 if(downloads[target]){
  if(target==='windows'){
   copy('.',file)
   downloads.windowsZip=describe(out,file,'zip')
  }
  continue
 }
 copy('.',file)
 downloads[target]=describe(out,file,target==='debian'?'deb':'zip')
}
const candidate={schema:1,version,revision,rollout:rollout??100,downloads}
if(debian)verifyDownloads(validate(candidate),out)
const notes=read('CHANGELOG.md').replaceAll('\r\n','\n').split(/^## /m).find(section=>section.startsWith('Unreleased\n')||section.startsWith(version+' '))
if(!notes?.includes('\n- '))throw Error('Review release notes before packaging')
fs.writeFileSync(join(out,'NOTES.md'),'# 247ctrl '+version+'\n\n'+notes.slice(notes.indexOf('\n')).trim()+'\n')
fs.writeFileSync(join(out,'SHA256SUMS'),[...names].sort().map(file=>digest(join(out,file))+'  '+file+'\n').join(''))
fs.writeFileSync(join(out,debian?'candidate.json':'partial.json'),JSON.stringify(candidate,null,2)+'\n')
console.log('Local artifacts in '+out+'. Nothing published.')
if(!debian)console.log('Partial rehearsal only. Run on Ubuntu for the Debian package and complete candidate.')
