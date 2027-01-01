#!/usr/bin/env node
import {spawn,execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {availableParallelism} from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {detectTopologies} from '../src/pairing.mjs'

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const args=process.argv.slice(2)
const cmd=args[0]||'help'
const flags=new Set(args.slice(1))
const port=Number(process.env.PORT||3247)

function has(bin){
 try{execFileSync(process.platform==='win32'?'where.exe':'which',[bin],{stdio:'ignore'});return true}catch{return false}
}

function doctor(){
 const nodeMajor=Number(process.versions.node.split('.')[0])
 const checks=[
  ['Node.js >= 22',nodeMajor>=22,process.versions.node],
  ['FFmpeg',has('ffmpeg'),has('ffmpeg')?'installed':'missing'],
  ['ffprobe',has('ffprobe'),has('ffprobe')?'installed':'missing'],
  ['yt-dlp (optional · Twitch VODs)',has('yt-dlp'),has('yt-dlp')?'installed':'not found'],
  ['Tailscale (optional · Remote)',has('tailscale'),has('tailscale')?'installed':'not found']
 ]
 let ok=true
 console.log('\n247ctrl doctor\n')
 for(const [label,pass,detail] of checks){
  if(!pass&&!label.includes('optional'))ok=false
  console.log((pass?'  ✓ ':'  ✗ ')+label.padEnd(36)+detail)
 }
 try{
  const disk=fs.statfsSync(root)
  const freeGb=(disk.bavail*disk.bsize/1e9).toFixed(1)
  console.log('  ✓ Free disk space'.padEnd(40)+freeGb+' GB')
 }catch{}
 const topos=detectTopologies({port,bind:'0.0.0.0'})
 console.log('\nDetected remote routes:')
 for(const t of topos)console.log('  • '+t.label.padEnd(18)+t.url)
 console.log('\n'+(ok?'Ready! Run `247 start --lan` to launch with zero-trust mobile remote.\n':'Install missing required tools before starting.\n'))
 process.exitCode=ok?0:1
}

async function pairCli(){
 const topo=flags.has('--tailscale')?'tailscale':flags.has('--lan')?'lan':'auto'
 try{
  const r=await fetch(`http://127.0.0.1:${port}/api/remote/pair`,{
   method:'POST',headers:{'X-247':'1','Content-Type':'application/json'},
   body:JSON.stringify({topology:topo})
  })
  const d=await r.json()
  if(!r.ok)throw Error(d.error||'Pairing failed')
  console.log('\n247ctrl · Scan to pair Pocket Remote ('+d.topology+')\n')
  console.log(d.asciiQr)
  console.log('\n  6-digit code : '+d.code.slice(0,3)+' '+d.code.slice(3))
  console.log('  Link (frag)  : '+d.url)
  if(d.loopbackOnly)console.log('\n  Tip: Restart with `247 start --lan` so phones on Wi-Fi can connect securely.')
  if(d.requireApproval)console.log('  Stream-Safe  : Approve the phone in Mission Control or run `247 approve '+d.code+'`.')
  console.log('')
 }catch(e){
  console.error('Could not reach local 247ctrl server on port '+port+'. Start it first with `247 start --lan`.')
  process.exitCode=1
 }
}

async function approveCli(code){
 if(!code){console.error('Usage: 247 approve <6-digit-code>');process.exitCode=1;return}
 try{
  const r=await fetch(`http://127.0.0.1:${port}/api/remote/approve`,{
   method:'POST',headers:{'X-247':'1','Content-Type':'application/json'},
   body:JSON.stringify({code,allow:true})
  })
  const d=await r.json()
  if(!r.ok)throw Error(d.error||'Approval failed')
  console.log('✓ Approved '+d.label+' (device '+d.deviceId+')')
 }catch(e){console.error(e.message);process.exitCode=1}
}

if(cmd==='doctor'){
 doctor()
}else if(cmd==='cleanup-queues'){
 const {cleanupQueues}=await import('./cleanup-queues.mjs')
 await cleanupQueues(path.resolve(root,process.env.DATA_DIR||'data'),port,args.slice(1))
}else if(cmd==='pair'){
 await pairCli()
}else if(cmd==='approve'){
 await approveCli(args[1])
}else if(cmd==='start'||cmd==='up'){
 const lan=flags.has('--lan')||flags.has('--tailscale')
 const env={OPEN_247:'1',...(lan?{BIND:'0.0.0.0'}:{}),...process.env}
 // Match the desktop playback child. libuv must see this before startup.
 if(process.platform==='win32'&&availableParallelism()>=8&&process.env.UV_THREADPOOL_SIZE===undefined)env.UV_THREADPOOL_SIZE='8'
 if(lan)console.log('247ctrl zero-trust LAN/Tailscale mode active (unpaired devices on Wi-Fi are blocked).')
 const child=spawn(process.execPath,[path.join(root,'server.js')],{stdio:'inherit',env})
 child.on('exit',code=>process.exit(code??0))
}else if(cmd==='rehearse'){
 console.log('Running local verification suite…')
 const child=spawn('npm',['test'],{cwd:root,stdio:'inherit'})
 child.on('exit',code=>process.exit(code??0))
}else{
 console.log(`247ctrl — Open-Source 24/7 Broadcast Engine

Usage:
  247 start              Launch locally on 127.0.0.1
  247 start --lan        Launch with zero-trust Wi-Fi / Tailscale remote pairing
  247 pair [--lan|--tailscale]   Print a scannable terminal QR code for Pocket Remote
  247 approve <code>     Approve a pending device in Stream-Safe Mode
  247 doctor             Check Node, FFmpeg, yt-dlp, Tailscale, and remote routes
  247 cleanup-queues     Preview legacy pending queues older than eight days
  247 cleanup-queues --apply   Remove eligible files while the server is stopped
  247 rehearse           Run local automated verification suite
`)
}
