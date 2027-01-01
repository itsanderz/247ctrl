import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {digest,table,validate,verifyDownloads} from '../release/catalog.mjs'
import {describe,nativeFeed} from '../release/artifacts.mjs'

const stable=JSON.parse(fs.readFileSync('release/stable.json'))
function workspace(t){
 const dir=fs.mkdtempSync(join(tmpdir(),'247-release-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 return dir
}
test('approved release drives both the download table and installer pin',()=>{
 const read=f=>fs.readFileSync(f,'utf8').replaceAll('\r\n','\n')
 assert.ok(read('README.md').includes(table(stable)))
 assert.ok(read('install.sh').includes('VERSION='+stable.version+'\nREVISION='+stable.revision+'\n'))
 for(const edit of [r=>r.downloads.windows.file='../asset.exe',r=>r.revision='main',r=>r.version='v1',r=>r.rollout=101,
  r=>r.downloads.debian.bytes=0,r=>r.downloads.windows.sha256='0',r=>delete r.downloads.linux,
  r=>r.downloads.windows={...r.downloads.windows,signed:false,kind:'nsis',file:'247ctrl-Setup-'+stable.version+'-x64.exe'}]){
  const record=structuredClone(stable)
  edit(record)
  assert.throws(()=>validate(record))
 }
})
test('the Windows launcher stays optional and verified alongside a signed installer',()=>{
 const record=structuredClone(stable)
 record.downloads.windowsZip=record.downloads.windows
 assert.throws(()=>validate(record))
 record.downloads.windows={...record.downloads.windows,kind:'nsis',file:'247ctrl-Setup-'+record.version+'-x64.exe',signed:true}
 assert.match(table(record),/Download the unsigned Windows ZIP/)
 record.downloads.windows.signed=false
 assert.throws(()=>validate(record))
 record.downloads.windows.signed=true
 record.downloads.windowsZip.file='another.zip'
 assert.throws(()=>validate(record))
})
test('the candidate check rejects even a same-size download change',t=>{
 const dir=workspace(t),record=structuredClone(stable)
 for(const [platform,a] of Object.entries(record.downloads)){
  fs.writeFileSync(join(dir,a.file),platform)
  record.downloads[platform]=describe(dir,a.file,a.kind,a.signed)
 }
 verifyDownloads(record,dir)
 fs.writeFileSync(join(dir,record.downloads.mac.file),'bad')
 assert.throws(()=>verifyDownloads(record,dir),/mismatch/)
})
for(const platform of ['windows','mac'])test(platform+' feed binds updater bytes to the intended version and rollout',t=>{
 const dir=workspace(t),win=platform==='windows'
 const stem=join(dir,win?'247ctrl-Setup-1.2.3-x64':'247ctrl-1.2.3-arm64')
 const installer=stem+(win?'.exe':'.dmg'),update=win?installer:stem+'.zip'
 fs.writeFileSync(installer,'synthetic installer')
 if(!win)fs.writeFileSync(update,'synthetic updater')
 const opts={version:'1.2.3',revision:'9'.repeat(40),platform,rollout:15,installer,update}
 assert.throws(()=>nativeFeed(opts))
 fs.writeFileSync(update+'.blockmap','synthetic blockmap')
 for(const edit of [{rollout:0},{rollout:101},{version:'1.2.4'},{update:stem+'.bad'}])assert.throws(()=>nativeFeed({...opts,...edit}))
 const receipt=nativeFeed(opts)
 const feed=JSON.parse(fs.readFileSync(join(dir,receipt.feed)))
 assert.equal(feed.stagingPercentage,15)
 assert.equal(feed.files[0].sha512,createHash('sha512').update(fs.readFileSync(update)).digest('base64'))
 assert.equal(receipt.asset.sha256,digest(installer))
 assert.equal(receipt.archive.sha256,digest(update))
 assert.equal(feed.files[0].url,receipt.archive.file)
 assert.equal(receipt.feedHash,digest(join(dir,receipt.feed)))
})
