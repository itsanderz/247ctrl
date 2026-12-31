import test from 'node:test'
import assert from 'node:assert/strict'
import {verifyStream} from './release-stream.mjs'

// Match the receiver's 4 fps, 2x2 grayscale frames and 8 kHz mono s16le.
// Each second alternates between a dark 440 Hz clip and a bright 880 Hz clip.
const luma=Buffer.alloc(5*4*4)
const audio=Buffer.alloc(5*8000*2)
for(let second=0;second<5;second++){
 const frequency=second%2?880:440
 luma.fill(second%2?220:30,second*16,second*16+16)
 for(let i=0;i<8000;i++){
  audio.writeInt16LE(Math.round(10000*Math.sin(2*Math.PI*frequency*i/8000)),(second*8000+i)*2)
 }
}

const base='https://192.0.2.1',source='10.247.1.1',destination='10.247.1.2'
const clips=['Night','Day'].map(name=>({name,bytes:Buffer.from(name)}))
const boot=id=>'00000000-0000-0000-0000-'+String(id).padStart(12,'0')

async function drill(fault){
 const evidence=[],videos=[],outputs=[],reboots=[]
 let sender=1,receiver=2,generation=0,mode='idle'
 const review=()=>`review-${sender}`
 const reboot=async host=>{
  reboots.push([host,mode])
  const next=2+reboots.length
  if(host==='receiver'){
   if(fault!=='stale boot')receiver=next
  }else{
   sender=next
   if(mode==='idle'&&fault==='publisher resumed after Stop')mode='broadcast'
  }
  if(mode==='broadcast'&&fault!=='stale connection')generation++
  if(mode==='idle'&&fault==='brief reconnect after Stop')generation++
 }
 const wait=async (seconds,label,poll,interval)=>{
  for(let ms=0;ms<seconds*1000;ms+=interval){
   const value=await poll()
   if(value)return value
  }
  throw Error('Timed out waiting for '+label)
 }
 async function fetchImpl(url,{headers,method='GET',body,redirect}){
  const {origin,pathname}=new URL(url)
  assert.equal(origin,base)
  assert.equal(redirect,'error')
  if(pathname==='/_ready')return Response.json({ready:true})
  if(!headers.Authorization)return new Response(null,{status:fault==='anonymous access'?200:401})
  assert.equal(headers.Origin,base)
  assert.equal(headers.Authorization,'Basic '+Buffer.from('247:fixture').toString('base64'))
  if(method==='POST'){
   switch(pathname){
    case '/api/upload':
     assert.deepEqual(body,clips[videos.length].bytes)
     videos.push({name:headers['X-Name']})
     break
    case '/api/output': {
     const {url,monitor,autoCheck}=JSON.parse(body)
     assert.equal(url,'rtmp://'+destination+':33255/live/check')
     assert.equal(monitor,url)
     assert.equal(autoCheck,true)
     outputs.push({id:'local'})
     break
    }
    case '/api/start':
     assert.equal(mode,'idle')
     if(!outputs.length){
      assert.deepEqual(JSON.parse(body),{test:true})
      mode='test'
     }else{
      assert.deepEqual(JSON.parse(body),{review:review()})
      mode='broadcast'
      generation++
     }
     break
    case '/api/stop': mode='idle'; break
    default: assert.fail('Unexpected POST '+pathname)
   }
   return Response.json({})
  }
  if(pathname==='/api/state'){
   const recovered=reboots.length===1&&fault!=='missing retries'
   const checked=fault==='stale monitor'?1:reboots.length+1
   const job={status:'running',delivery:'confirmed',checked,issues:[],retries:recovered?1:0,recoveryMs:recovered?400:0}
   const jobs=mode==='idle'?[]:mode==='test'?[{outputUs:2000000}]:[job]
   return Response.json({tools:true,resume:true,videos,outputs,mode,jobs,review:review()})
  }
  if(pathname==='/qa-boot')return new Response(boot(sender))
  if(pathname==='/receive247/generation'&&!generation)return new Response(null,{status:404})
  if(pathname==='/receive247/active'&&fault==='missing proof'&&reboots.length===3)return new Response(null,{status:404})
  const proof={
   boot:boot(receiver),generation:String(generation),active:mode==='broadcast'&&fault!=='lost socket'?source:'',
   peers:fault==='wrong peer'?'192.0.2.1':source,listener:destination+':33255',
   luma:fault==='black video'?Buffer.alloc(luma.length):luma,
   audio:fault==='silent audio'?Buffer.alloc(audio.length):audio
  }
  const field=pathname.slice('/receive247/'.length)
  assert.ok(pathname.startsWith('/receive247/')&&Object.hasOwn(proof,field),'Unexpected GET '+pathname)
  return new Response(proof[field])
 }
 await verifyStream({base,source,destination,clips,pass:'fixture',wait,reboot,fetchImpl,
  log(){},record:entry=>evidence.push(entry)})
 return {evidence,reboots}
}

test('offline release drill verifies three RTMP connections, two live reboots and a reboot after Stop',async()=>{
 const {evidence,reboots}=await drill()
 assert.deepEqual(reboots,[['receiver','broadcast'],['sender','broadcast'],['sender','idle']])
 const samples=evidence.filter(entry=>entry.delivery==='confirmed')
 assert.deepEqual(samples.map(entry=>entry.stage),['initial','after receiver reboot','after sender reboot'])
 for(const sample of samples){
  assert.equal(sample.video,'ABABA')
  assert.equal(sample.audio,'ABABA')
 }
 assert.deepEqual(evidence.at(-1),{stage:'stayed stopped',checks:13,noNewConnections:true})
})

for(const [fault,error] of [
 ['anonymous access',/must require authentication/],
 ['stale boot',/receiver new kernel boot/],
 ['stale connection',/after receiver reboot independent A\/V decode/],
 ['stale monitor',/after receiver reboot independent A\/V decode/],
 ['lost socket',/Unexpected connection before reboot/],
 ['missing retries',/Missing sender reconnection evidence/],
 ['wrong peer',/Unexpected RTMP peer/],
 ['silent audio',/initial independent A\/V decode/],
 ['black video',/initial independent A\/V decode/],
 ['missing proof',/active proof returned HTTP 404/],
 ['publisher resumed after Stop',/Publisher resumed after Stop/],
 ['brief reconnect after Stop',/RTMP reconnected after Stop/]
]){
 test('offline release drill rejects '+fault,()=>assert.rejects(drill(fault),error))
}
