import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {identity,manifest,storeVersion} from '../desktop/app/msix/package.cjs'
import {signedChannel} from '../desktop/app/updates.cjs'

const reserved={name:'Example.247ctrl',publisher:'CN=Example',
 displayName:'Channel & Studio',publisherDisplayName:'A < B'}

test('MSIX versions increase across 1.0 and reserve the last field for Store servicing',()=>{
 assert.equal(storeVersion('0.12.0'),'1.12.0.0')
 assert.equal(storeVersion('1.0.0'),'2.0.0.0')
 assert.equal(storeVersion('65534.65535.65535'),'65535.65535.65535.0')
 for(const bad of ['0.12','0.12.0.1','1.0.0-rc','01.2.3','65535.0.0','0.65536.0','1.1.65536',null]){
  assert.throws(()=>storeVersion(bad))
 }
})

test('MSIX needs an explicit preview or separate Partner Center values',()=>{
 const preview=identity({preview:true})
 assert.equal(preview.name,'247ctrl.PrivatePreview')
 for(const invalid of [undefined,{}, {preview:true,store:reserved},{store:preview},{store:{...reserved,name:preview.name}},
  {store:{...reserved,publisher:preview.publisher}},{store:{...reserved,name:'../channel'}},
  {store:{...reserved,displayName:''}},{store:{...reserved,secret:'x'}},{store:{...reserved,publisher:'CN=bad\nvalue'}}]){
  assert.throws(()=>identity(invalid))
 }
 const xml=manifest(identity({store:reserved}),'0.12.0')
 assert.match(xml,/Channel &amp; Studio/)
 assert.match(xml,/A &lt; B/)
 assert.match(xml,/Name="Example\.247ctrl" Publisher="CN=Example" Version="1\.12\.0\.0" ProcessorArchitecture="x64"/)
 assert.doesNotMatch(xml,/PrivatePreview|Private Preview/)
 assert.match(xml,/Executable="app\\247ctrl\.exe" EntryPoint="Windows.FullTrustApplication"/)
 assert.deepEqual([...xml.matchAll(/:Capability Name="([^"]+)"/g)].map(m=>m[1]),['runFullTrust'])
})

test('MSIX cannot activate the direct updater even with a valid channel marker',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-msix-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const opts={file:path.join(dir,'signed-channel.json'),platform:'win32',packaged:true}
 fs.writeFileSync(opts.file,'{}')
 assert.deepEqual(signedChannel(opts),{})
 assert.equal(signedChannel({...opts,store:true}),null)
})
