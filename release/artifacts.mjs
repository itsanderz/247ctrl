import fs from 'node:fs'
import {join,basename,dirname} from 'node:path'
import {digest,validSHA,validVersion} from './catalog.mjs'

// The native signing job calls this only after OS verification. Receipts are
// build provenance within that trusted job, never a substitute for signing.
export function describe(dir,file,kind,signed=false){
 if(!/^247ctrl-[A-Za-z0-9._-]+$/.test(file))throw Error('Invalid release filename')
 const target=join(dir,file),stat=fs.lstatSync(target)
 if(!stat.isFile()||!stat.size)throw Error('Release file missing or empty')
 return {file,kind,signed,bytes:stat.size,sha256:digest(target)}
}
export function nativeFeed({version,revision,platform,rollout,installer,update}){
 const win=platform==='windows'
 if(!['windows','mac'].includes(platform)||!validVersion(version)||!validSHA(revision)||!Number.isInteger(rollout)||rollout<1||rollout>100)throw Error('Invalid native release configuration')
 const file=basename(installer),dir=dirname(installer)
 const stem=file.slice(0,-4)
 if(!file.startsWith(win?'247ctrl-Setup-'+version+'-':'247ctrl-'+version+'-')||!file.endsWith(win?'.exe':'.dmg')||
   join(dir,stem+(win?'.exe':'.zip'))!==update)throw Error('Unexpected updater artifact')
 const asset=describe(dir,file,win?'nsis':'dmg',true)
 const archive=describe(dir,basename(update),'updater')
 const blockmap=describe(dir,basename(update)+'.blockmap','blockmap')
 const sha512=digest(update,'sha512','base64')
 const metadata={version,files:[{url:archive.file,sha512,size:archive.bytes}],path:archive.file,sha512,stagingPercentage:rollout}
 const feed=win?'latest.yml':'latest-mac.yml'
 // A JSON document is valid YAML. Generate the feed from verified bytes.
 fs.writeFileSync(join(dir,feed),JSON.stringify(metadata,null,2)+'\n')
 const receipt={version,revision,platform,rollout,asset,archive,blockmap,feed,feedHash:digest(join(dir,feed))}
 fs.writeFileSync(join(dir,platform+'.json'),JSON.stringify(receipt,null,2)+'\n')
 return receipt
}
