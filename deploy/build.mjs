import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const files={}
for(const file of ['assistant.mjs','diagnostic-tools.mjs','twitch.js','package.json','public/dashboard.js','public/dashboard.html','public/mark.svg','public/remote.html','public/pair.html','public/manifest.webmanifest','deploy/install.sh']){
 let text=fs.readFileSync(file,'utf8')
 if(file==='public/dashboard.html')text=text.replace('<a class="tag" href="/docs#server-setup">Server setup ↗</a>','<span class="tag">Hetzner · Auto-resume</span>').replace('<a href="/docs" class="source">Docs</a>','')
 if(file==='public/dashboard.js')text=text.replace('Broadcast this playlist to all configured destinations?','Broadcast to all destinations and resume after server restarts until you press Stop stream?')
 files[file]=text
}
const blob=execFileSync('python3',['-c','import sys,lzma,base64;print(base64.b85encode(lzma.compress(sys.stdin.buffer.read(),preset=9)).decode())'],{input:JSON.stringify(files),encoding:'utf8'}).trim()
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
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable install247.service
systemctl start --no-block install247.service
`
const bytes=Buffer.byteLength(script.replace('__DIGEST__','0'.repeat(64)))
if(bytes>32768)throw Error('Hetzner user data too large: '+bytes)
console.log('Cloud-init bytes',bytes)
// A valid local checksum alone cannot establish that the pinned download exists.
const installer=files['deploy/install.sh']
const pin=installer.match(/itsanderz\/247ctrl\/([a-f0-9]{40})\//)?.[1]
const assets=[...installer.matchAll(/^([a-f0-9]{64})  ([\w./-]+)$/gm)]
const ready=Boolean(pin&&assets.length)&&assets.every(([,digest,file])=>{
 try{
  const content=execFileSync('git',['show',pin+':'+file],{stdio:['ignore','pipe','ignore']})
  return createHash('sha256').update(content).digest('hex')===digest
 }catch{return false}
})
if(!ready)console.warn('Guided deployment disabled. Verify the Git pin and all installer assets before release.')
fs.writeFileSync('deploy/payload.js','const installerReady='+ready+'\nconst cloudInit='+JSON.stringify(script)+'\n')
