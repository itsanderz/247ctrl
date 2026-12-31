import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {existsSync,mkdtempSync,readFileSync,rmSync,unlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const bash=process.platform==='win32'
 ?join(execFileSync('git',['--exec-path'],{encoding:'utf8'}).trim(),'../../../bin/bash.exe')
 :'bash'
const due=Date.UTC(2030,0,1)/1000
const source=readFileSync(new URL('install.sh',import.meta.url),'utf8').replaceAll('\r\n','\n')
function section(pattern){
 const match=source.match(pattern)
 assert.ok(match,'missing installer section '+pattern)
 return match[1]
}

// Exercise the real installer across fresh shell processes. Omit the unrelated
// downloads and host configuration. Keep the package journal, certificate,
// retry deadline, proxy and renewal files on the simulated machine's disk.
const installer=`
set -euo pipefail
${section(/^cd \/opt\/247\n([\s\S]*?)^ip=\$\(ip /m)}
ip=192.0.2.1
${section(/^# Begin package setup\n([\s\S]*?)^# End package setup$/m).replaceAll('/var/lib/dpkg/updates/','./')}
${section(/^(systemctl enable --now stream247\n[\s\S]*)/m)
 .replace('tools/bin/certbot','certbot')
 .replaceAll('/etc/nginx/conf.d/','')
 .replaceAll('/etc/systemd/system/','')}
`
assert.doesNotMatch(installer,/>\s*\/(?!dev\/null)/)

// Only the two file operations and heredoc reader use external utilities.
// No real package manager, ACME client, service manager or network commands.
const mocks=String.raw`
PATH=/nonexistent
cat(){ /bin/cat; }
mv(){ [[ $1 == -f && $2 == "$3.tmp" && $3 != */* ]] || exit 90; /bin/mv "$2" "$3"; }
rm(){ [[ $* == '-f .cert-retry' ]] || exit 91; /bin/rm -f .cert-retry; }
log(){ echo "$*" >>events; }
date(){
 case "$*" in
  '+%s') echo "$now" ;;
  '-d 2030-01-01 00:00:00 UTC +%s') echo ${due} ;;
  *) exit 92 ;;
 esac
}
apt-get(){
 case " $* " in
  *' update '*) log update ;;
  *' install '*)
   log install
   if [[ $fault == interrupt ]]; then : >0001; exit 137; fi ;;
  *' check '*) log check; [[ ! -e 0001 ]] ;;
  *) exit 93 ;;
 esac
}
dpkg(){
 case "$*" in
  --audit) : ;;
  '--configure -a') log repair; /bin/rm 0001 ;;
  *) exit 94 ;;
 esac
}
certbot(){
 if [[ -e certificate && " $* " == *' --keep-until-expiring '* ]]; then log reuse; return 0; fi
 log order
 if [[ $fault == limited ]]; then
  echo 'too many certificates, retry after 2030-01-01 00:00:00 UTC' >&2
  return 1
 fi
 : >certificate
}
systemd-run(){
 [[ $# == 5 && $3 == /bin/bash && $4 == -c ]] || exit 95
 log "$1"
 printf '%s\n' "$5" >timer
}
systemctl(){
 case "$*" in
  'enable --now stream247') log app ;;
  'reload nginx') log proxy ;;
  daemon-reload) : ;;
  'enable --now renew247.timer') log renew; [[ -s renew247.timer && -s renew247.service ]] ;;
  'disable install247.service') log disable; : >disabled ;;
  'is-enabled --quiet install247.service') log enabled-check; [[ ! -e disabled ]] ;;
  'reset-failed install247.service') log reset ;;
  'start --no-block install247.service') log start ;;
  *) exit 96 ;;
 esac
}
nginx(){ [[ $1 == -t && -e certificate && -s stream247.conf ]]; }
curl(){
 case "$*" in
  *http://127.0.0.1:3247/_ready) log loopback ;;
  *https://192.0.2.1/_ready) log https; if [[ $fault == timeout ]]; then return 28; fi ;;
  *) exit 97 ;;
 esac
}
`

function machine(t){
 const cwd=mkdtempSync(join(tmpdir(),'247-recovery-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true,maxRetries:5}))
 const path=name=>join(cwd,name)
 const read=name=>readFileSync(path(name),'utf8').trim()
 function run(script,now,fault='',status=0){
  writeFileSync(path('events'),'')
  const result=spawnSync(bash,['--noprofile','--norc'],{
   cwd,input:mocks+'\n'+script,encoding:'utf8',timeout:10000,
   env:{now:String(now),fault}
  })
  if(result.error)throw result.error
  assert.equal(result.status,status,read('events')+'\n'+result.stderr)
  return read('events').split('\n')
 }
 return {path,read,run}
}

test('package interruption, reboot during certificate deferral and timer recovery share one disk',t=>{
 const {path,read,run}=machine(t)
 assert.deepEqual(run(installer,due-600,'interrupt',137),['update','install'])
 assert.deepEqual(run(installer,due-300,'limited'),
  ['update','repair','install','check','app','loopback','order','--on-active=300s'])
 assert.equal(read('.cert-retry'),String(due))
 assert.ok(!existsSync(path('stream247.conf')))

 // Transient timers disappear at reboot. Run the replacement timer's actual
 // command, including the enabled guard and systemd start-limit reset.
 unlinkSync(path('timer'))
 assert.deepEqual(run(installer,due-45),['--on-active=45s'])
 const timer=read('timer')
 assert.deepEqual(run(timer,due),['enabled-check','reset','start'])
 assert.deepEqual(run(installer,due),
  ['update','install','check','app','loopback','order','proxy','renew','https','disable'])
 assert.ok(!existsSync(path('.cert-retry')))
 assert.deepEqual(run(timer,due+1),['enabled-check'])
})

test('HTTPS timeout keeps setup enabled and a retry reuses the issued certificate',t=>{
 const {path,run}=machine(t)
 assert.deepEqual(run(installer,due,'timeout',28),
  ['update','install','check','app','loopback','order','proxy','renew','https'])
 assert.ok(!existsSync(path('disabled')))
 assert.deepEqual(run(installer,due+120),
  ['update','install','check','app','loopback','reuse','proxy','renew','https','disable'])
 assert.ok(existsSync(path('disabled')))
})
