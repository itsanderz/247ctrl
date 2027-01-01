import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {createHash,sign,createPrivateKey,createPublicKey} from 'node:crypto'
import {resolve,posix} from 'node:path'
import {dashboardAssets,verifyInterface,maxPatch} from '../src/maintenance.mjs'
import {table,validate,verifyDownloads,validSHA,validVersion} from './catalog.mjs'

process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const [command,arg]=process.argv.slice(2)
const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n')
const json=f=>JSON.parse(read(f))
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const record=validate(json('release/stable.json'))
const pkg=json('package.json')
if(!validVersion(pkg.version))throw Error('Use a three-part package version')
const generated=new Map()
function replace(file,pattern,replacement){
 const before=generated.get(file)??read(file)
 if(!pattern.test(before))throw Error('Missing generated field in '+file)
 generated.set(file,before.replace(pattern,()=>replacement))
}
function sync(pin){
 const {version}=pkg
 replace('openapi.json',/"version": "[^"]+"/,'"version": "'+version+'"')
 replace('desktop/app/package.json',/"version": "[^"]+"/,'"version": "'+version+'"')
 const lock=json('desktop/app/package-lock.json')
 lock.version=lock.packages[''].version=version
 generated.set('desktop/app/package-lock.json',JSON.stringify(lock,null,2)+'\n')
 replace('README.md',/<!-- release:begin -->[\s\S]+?<!-- release:end -->/,'<!-- release:begin -->\n\n'+table(record)+'\n<!-- release:end -->')
 replace('install.sh',/^VERSION=.*\nREVISION=.*$/m,'VERSION='+record.version+'\nREVISION='+record.revision)
 const file='deploy/install.sh'
 const hash=buf=>createHash('sha256').update(buf).digest('hex')
 const manifest=read(file).match(/^manifest=\$\(cat <<'WORKFLOW'\n([\s\S]+?)\nWORKFLOW$/m)[1]
 const entries=manifest.split('\n').map(line=>{
  const [,name]=line.match(/^[a-f0-9]{64}  ((?:(?:src|public|bin)\/)?[\w.-]+)$/)||[]
  if(!name)throw Error('Invalid installer asset')
  const digest=hash(/\.(wasm|woff2|png)$/.test(name)?fs.readFileSync(name):read(name))
  return digest+'  '+name
 })
 replace(file,/^manifest=\$\(cat <<'WORKFLOW'\n[\s\S]+?\nWORKFLOW$/m,"manifest=$(cat <<'WORKFLOW'\n"+entries.join('\n')+'\nWORKFLOW')
 const runtime=new Set(json('docs/runtime.json'))
 const source=new Set(json('docs/source.json'))
 const assets=new Set(entries.map(line=>line.slice(66)))
 if(assets.size!==entries.length)throw Error('Duplicate installer asset')
 for(const name of [...runtime,...assets]){
  if(!source.has(name)||!fs.lstatSync(name).isFile())throw Error('Review the source entry for '+name)
 }
 // Some embedded files ship inside the generated cloud-init document.
 const embedded=read('deploy/build.mjs').match(/for\(const file of \[([^\]]+)\]/)?.[1]
 for(const [,name] of embedded?.matchAll(/'([^']+)'/g)??[])assets.add(name)
 for(const name of assets){
  if(!/\.m?js$/.test(name))continue
  for(const [,dependency] of read(name).matchAll(/^\s*(?:import|export)\s*(?:[^\n;]*?\s*from\s*)?['"](\.[^'"]+)['"]/gm)){
   const file=posix.join(posix.dirname(name),dependency)
   if(!assets.has(file))throw Error('Installer missing '+file+' imported by '+name)
   if(runtime.has(name)&&!runtime.has(file))throw Error('Desktop missing '+file+' imported by '+name)
  }
 }
 if(pin){
  if(!validSHA(pin))throw Error('Expected immutable commit hash')
  const assets=entries.map(line=>line.slice(66))
  if(git('diff',pin,'--name-only','--',...assets))throw Error('Commit the reviewed runtime before pinning')
  replace(file,/itsanderz\/247ctrl\/[0-9a-f]{40}\//,'itsanderz/247ctrl/'+pin+'/')
 }
 const changed=[...generated].filter(([file,content])=>read(file)!==content)
 if(command==='check'&&changed.length)throw Error('Run npm run release:sync to refresh '+changed.map(([name])=>name).join(', '))
 for(const [name,data] of changed)fs.writeFileSync(name,data)
 console.log('Stable v'+record.version+' / working v'+version+' / '+entries.length+' installer assets')
}
function patch(sequence){
 if(!Number.isSafeInteger(sequence)||sequence<=0)throw Error('Specify a positive sequence number')
 const privateKey=createPrivateKey(fs.readFileSync(process.env.DASHBOARD_SIGNING_KEY))
 if(privateKey.asymmetricKeyType!=='ed25519')throw Error('Expected an Ed25519 key')
 const files=Object.fromEntries(dashboardAssets.map(name=>[name,read('public/'+name)]))
 const payload=JSON.stringify({schema:1,component:'dashboard',version:pkg.version,sequence,files})
 const signature=sign(null,Buffer.from(payload),privateKey).toString('base64')
 const bundle={payload,signature}
 verifyInterface(bundle,createPublicKey(privateKey).export({type:'spki',format:'pem'}),pkg.version)
 const encoded=JSON.stringify(bundle)
 if(Buffer.byteLength(encoded)>maxPatch)throw Error('Dashboard update too large')
 fs.mkdirSync('release/out',{recursive:true})
 fs.writeFileSync('release/out/dashboard-'+pkg.version+'.json',encoded)
 console.log('Signed dashboard candidate staged locally. No release was published.')
}
switch(command){
 case 'check':
  sync()
  execFileSync(process.execPath,['docs/build.mjs','--check'],{stdio:'inherit'})
  if(arg)verifyDownloads(record,resolve(arg))
  break
 case 'sync':
 case 'pin':
  execFileSync(process.execPath,['docs/build.mjs'],{stdio:'inherit'})
  sync(command==='pin'?git('rev-parse','--verify','HEAD'):undefined)
  execFileSync(process.execPath,['deploy/build.mjs'],{stdio:'inherit'})
  if(command==='pin'&&!read('deploy/payload.js').startsWith('const installerReady=true\n'))throw Error('Pin verification failed')
  break
 case 'dashboard':patch(Number(arg));break
 default:throw Error('Choose check, sync, pin or dashboard')
}
