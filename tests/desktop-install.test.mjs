import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {generateKeyPairSync,createHash} from 'node:crypto'
import {createRequire} from 'node:module'

const require=createRequire(import.meta.url)
const {selectLibrary}=require('../desktop/app/libraries.cjs')
const {signingConfig,assertUpgrade,updateChannel}=require('../desktop/app/signed.cjs')
const desktop=require('../desktop/app/package.json')
const {stageUnixMedia}=require('../desktop/app/prepare.cjs')
const {inventory,verify,compactMedia}=require('../desktop/app/compact.cjs')

test('only the two Windows playback tools may share the compact media block',async()=>{
 const listing=(probe=2,app=1,codec='BCJ',crc='AB123456')=>inventory(
  [['resources/app.asar',app],['resources/runtime/media/ffmpeg.exe',2],
   ['resources/runtime/media/ffprobe.exe',probe]].map(([name,block])=>
   'Path = '+name+'\nSize = 200\nCRC = '+crc+'\nMethod = '+codec+' LZMA2:27\nBlock = '+block).join('\n\n'))
 const old=listing(3)
 verify(old,listing())
 assert.throws(()=>verify(old,listing(2,2)),/Only media/)
 assert.throws(()=>verify(old,listing(3)),/Unsupported/)
 assert.throws(()=>verify(old,listing(2,1,'BCJ2')),/Unsupported/)
 assert.throws(()=>verify(old,listing(2,1,'BCJ','FF123456')),/changed/)
 assert.throws(()=>inventory(''),/Missing/)
 await assert.rejects(compactMedia([{APP_64:'wrong.zip'}]),/offline Windows/)
 assert.ok(desktop.build.files.includes('!compact.cjs'))
 assert.equal(desktop.build.nsis.differentialPackage,true)
})

test('Mac and Linux packaging accepts only the reviewed tools and license',t=>{
 const {home}=setup(t)
 const hashes={},out=path.join(home,'out')
 fs.mkdirSync(out)
 for(const name of ['ffmpeg','ffprobe','LICENSE','extra']){
  fs.writeFileSync(path.join(home,name),name)
  hashes[name]=createHash('sha256').update(name).digest('hex')
 }
 assert.throws(()=>stageUnixMedia(home,{},out),/checksum/)
 assert.deepEqual(fs.readdirSync(out),[])
 stageUnixMedia(home,hashes,out)
 assert.deepEqual(fs.readdirSync(out).sort(),['LICENSE','ffmpeg','ffprobe'])
 assert.throws(()=>stageUnixMedia(home,hashes,out),/EEXIST/)
 if(process.platform!=='win32')assert.ok(fs.statSync(path.join(out,'ffmpeg')).mode&0o100)
})

function setup(t){
 const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'247-desktop-')))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:4}))
 const library=path.join(home,'app','data'),userData=path.join(home,'profile'),previous=path.join(home,'.247ctrl','data')
 const dialogs=[]
 const dialog={
  async showMessageBox(options){dialogs.push(options);return {response:options.cancelId??0}},
  async showOpenDialog(){return {canceled:true,filePaths:[]}}
 }
 const choose=opts=>selectLibrary({home,userData,library,dialog,...opts})
 function init(dir,n=0){
  fs.mkdirSync(dir,{recursive:true})
  fs.writeFileSync(path.join(dir,'.vault.key'),'test-key')
  fs.writeFileSync(path.join(dir,'state.json'),JSON.stringify({videos:Array(n).fill({}),outputs:[]}))
  return dir
 }
 return {home,library,previous,userData,dialogs,dialog,choose,init}
}

test('fresh install requires no prompts and never writes to the old library',async t=>{
 const {choose,previous,library,dialogs,init}=setup(t)
 assert.equal(await choose(),library)
 assert.ok(!fs.existsSync(library))
 init(previous,4)
 const state=fs.readFileSync(path.join(previous,'state.json'))
 assert.equal(await choose(),previous)
 assert.equal(await choose({isSmoke:true}),library)
 assert.deepEqual(fs.readFileSync(path.join(previous,'state.json')),state)
 assert.equal(fs.readFileSync(path.join(previous,'.vault.key'),'utf8'),'test-key')
 assert.ok(!fs.existsSync(library))
 assert.equal(dialogs.length,0)
})

test('choosing one of two installations is remembered without merging and missing disks never substitute an empty library',async t=>{
 const {choose,previous,library,dialogs,dialog,init,userData}=setup(t)
 init(library,2)
 init(previous,1)
 assert.equal(await choose(),null)
 assert.ok(!fs.existsSync(userData))
 assert.match(dialogs[0].buttons[0],/2 recordings/)
 assert.match(dialogs[0].buttons[1],/1 recording$/)
 const selectPrevious={...dialog,showMessageBox:async()=>({response:1})}
 assert.equal(await choose({dialog:selectPrevious}),previous)
 assert.equal(await choose(),previous)
 assert.equal(dialogs.length,1)
 fs.renameSync(previous,previous+'-detached')
 assert.equal(await choose(),null)
 assert.match(dialogs.at(-1).message,/unavailable/)
 assert.ok(!fs.existsSync(previous))
 fs.renameSync(previous+'-detached',previous)
 assert.equal(await choose(),previous)
})

test('folder picker accepts an installation or data folder, preserves the saved choice on cancel or invalid selection',async t=>{
 const {choose,library,dialog,home,init}=setup(t)
 init(library,3)
 const archive=init(path.join(home,'other','data'),7)
 const pick=dir=>choose({forcePick:true,dialog:{...dialog,showOpenDialog:async()=>({canceled:false,filePaths:[dir]})}})
 assert.equal(await choose(),library)
 assert.equal(await pick(path.dirname(archive)),archive)
 assert.equal(await choose({forcePick:true}),null)
 assert.equal(await pick(home),null)
 assert.equal(await choose(),archive)
 assert.equal(await pick(library),library)
 assert.equal(await choose(),library)
})

test('damaged state, missing key and unusable remembered path fail without replacing data',async t=>{
 const {choose,library,userData,init}=setup(t)
 init(library)
 fs.unlinkSync(path.join(library,'.vault.key'))
 assert.equal(await choose(),null)
 assert.ok(!fs.existsSync(path.join(library,'.vault.key')))
 init(library)
 fs.writeFileSync(path.join(library,'state.json'),'{broken')
 assert.equal(await choose(),null)
 assert.equal(fs.readFileSync(path.join(library,'state.json'),'utf8'),'{broken')
 init(library)
 assert.equal(await choose(),library)
 fs.writeFileSync(path.join(userData,'library-location.json'),'{}')
 assert.equal(await choose(),null)
})

test('the signed build may embed only an Ed25519 public key and always advances the approved version',t=>{
 const {home}=setup(t)
 const file=path.join(home,'key.pem')
 const {publicKey,privateKey}=generateKeyPairSync('ed25519')
 const env={DESKTOP_UPDATE_PUBLIC_KEY:file}
 assert.deepEqual(updateChannel({}),{})
 const expected=publicKey.export({format:'pem',type:'spki'})
 fs.writeFileSync(file,expected)
 assert.equal(updateChannel(env).updatePublicKey,expected)
 fs.writeFileSync(file,privateKey.export({format:'pem',type:'pkcs8'}))
 assert.throws(()=>updateChannel(env),/public key/)
 fs.writeFileSync(file,generateKeyPairSync('ec',{namedCurve:'P-256'}).publicKey.export({format:'pem',type:'spki'}))
 assert.throws(()=>updateChannel(env),/Ed25519/)
 for(const bad of ['0.10.9','0.11.0','0.11.1-preview','0.11.01','v1.0.0'])assert.throws(()=>assertUpgrade(bad,'0.11.0'))
 for(const good of ['0.11.1','0.12.0','1.0.0'])assert.doesNotThrow(()=>assertUpgrade(good,'0.11.0'))
})

test('unsigned builds cannot opt into the public feed, signing uses separate output and the stable package identity',()=>{
 const preview=desktop.build
 assert.equal(preview.publish,null)
 assert.ok(preview.files.includes('!signed-channel.json'))
 assert.equal(preview.nsis.deleteAppDataOnUninstall,false)
 assert.equal(preview.linux.desktop.entry.Terminal,'false')
 assert.equal(preview.deb.packageName,'247ctrl')
 const env={CSC_LINK:'test',CSC_KEY_PASSWORD:'test'}
 const mac=signingConfig('darwin',{...env,APPLE_ID:'test',APPLE_TEAM_ID:'test',APPLE_APP_SPECIFIC_PASSWORD:'test'})
 assert.ok(mac.dmg.sign&&!mac.dmg.writeUpdateInfo)
 assert.equal(mac.mac.binaries.length,2)
 for(const conf of [mac,signingConfig('win32',{...env,WINDOWS_PUBLISHER:'Test'})]){
  assert.equal(conf.publish[0].repo,'247ctrl')
  assert.equal(conf.appId,preview.appId)
  assert.equal(conf.directories.output,'dist/signed')
  assert.ok(conf.files.includes('signed-channel.json'))
  assert.ok(!conf.files.includes('!signed-channel.json'))
 }
})
