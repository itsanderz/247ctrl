import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const files={}
for(const file of ['src/stinger.mjs','src/twitch.js','package.json','public/dashboard.html','public/mark.svg','public/pair.html','public/manifest.webmanifest','deploy/install.sh']){
 let text=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n')
 if(file==='public/dashboard.html')text=text.replace('<a class="tag" href="/docs#server-setup">Server setup ↗</a>','<span class="tag">Hetzner · Auto-resume</span>').replace('<a href="/docs" class="source">Docs</a>','')
 files[file]=text
}
// The embedded files fit in a 1 MiB dictionary. The default preset 9
// reserves hundreds of MiB of encoder memory even for a tiny payload.
const compress=`import sys,lzma,base64
options={"id":lzma.FILTER_LZMA2,"preset":9,"dict_size":1<<20}
print(base64.b85encode(lzma.compress(sys.stdin.buffer.read(),filters=[options])).decode())`
const blob=execFileSync('python3',['-c',compress],{input:JSON.stringify(files),encoding:'utf8'}).trim()
// Ubuntu orders cloud-final after multi-user. Enable the installer through
// cloud-init.target so interrupted installs can retry without an ordering cycle.
const script=`#!/bin/bash
set -eu
umask 022
install -d -m 755 /opt/247
cd /opt/247
python3 - <<'PY'
import lzma,json,base64,pathlib
for name,text in json.loads(lzma.decompress(base64.b85decode('${blob}'))).items():
    p=pathlib.Path(name)
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(text)
PY
(umask 077; echo ADMIN_DIGEST=__DIGEST__ >/etc/247-auth)
cat >/etc/systemd/system/install247.service <<'UNIT'
[Unit]
After=network-online.target cloud-final.service
Wants=network-online.target
StartLimitIntervalSec=1h
StartLimitBurst=3
[Service]
Type=oneshot
ExecStart=/bin/bash /opt/247/deploy/install.sh
TimeoutStartSec=20min
Restart=on-failure
RestartSec=120s
[Install]
WantedBy=cloud-init.target
UNIT
systemctl daemon-reload
systemctl enable install247.service
systemctl start --no-block install247.service
`
const bytes=Buffer.byteLength(script.replace('__DIGEST__','0'.repeat(64)))
if(bytes>=32768)throw Error('Hetzner user data too large: '+bytes)
console.log('Cloud-init bytes',bytes)
// A valid local checksum alone cannot establish that the pinned download exists.
function verifyAssets(installer){
 const pin=installer.match(/itsanderz\/247ctrl\/([a-f0-9]{40})\//)?.[1]
 const manifest=installer.match(/^manifest=\$\(cat <<'WORKFLOW'\n([\s\S]*?)\nWORKFLOW$/m)?.[1]
 if(!pin||!manifest)return false
 const assets=manifest.split('\n').map(line=>line.match(/^([a-f0-9]{64})  ((?:(?:public|bin|src)\/)?[\w.-]+)$/))
 if(assets.some(asset=>!asset))return false
 // One Git process, with raw blobs framed by their declared byte lengths.
 const input=assets.map(([, ,file])=>pin+':'+file+'\n').join('')
 let batch
 try{batch=execFileSync('git',['cat-file','--batch'],{input,maxBuffer:8*1024*1024,stdio:['pipe','pipe','ignore']})}
 catch{return false}
 let offset=0
 for(const [,digest] of assets){
  const lf=batch.indexOf(10,offset)
  if(lf===-1)return false
  const header=batch.toString('latin1',offset,lf).match(/^[a-f0-9]{40} blob (0|[1-9]\d*)$/)
  if(!header)return false
  const end=lf+1+Number(header[1])
  if(!Number.isSafeInteger(end)||batch[end]!==10)return false
  if(createHash('sha256').update(batch.subarray(lf+1,end)).digest('hex')!==digest)return false
  offset=end+1
 }
 return offset===batch.length
}
const ready=verifyAssets(files['deploy/install.sh'])
if(!ready)console.warn('Guided deployment disabled. Verify the Git pin and all installer assets before release.')
fs.writeFileSync('deploy/payload.js','const installerReady='+ready+'\nconst cloudInit='+JSON.stringify(script)+'\n')
