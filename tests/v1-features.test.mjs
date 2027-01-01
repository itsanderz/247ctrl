import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {createVault} from '../src/vault.mjs'
import {conform,probeAny,needsConform} from '../src/conform.mjs'
import {generateStinger} from '../src/stinger.mjs'
import {detectDeadAir} from '../src/analyze.mjs'
import {scanLibraryRoot,resolveSafeLibraryFile,createEdgeCache} from '../src/library.mjs'
import {createAudience} from '../src/audience.mjs'
import {buildPresetUrl,parseTwitchVoteLine,parseTwitchChatCommand,parseKickChatMessage,parseYouTubeChatItem,createChatHub,youtubeLifecycleStatus,checkCoopRoster} from '../src/platforms.mjs'
import {exportManifest,validateManifest} from '../src/manifest.mjs'
import {qrMatrix,qrSvg,qrTerminal} from '../src/qr.mjs'
import {buildEpg,renderXmltv,validateBlocks} from '../src/epg.mjs'
import {validateCue,attachQr,activeCueAt} from '../src/cues.mjs'
import {analyzeAffiliateCue,buildChatSnippet,detectViewerRegion,resolveGeoDestination,cleanGeoTags} from '../src/affiliate.mjs'
import {validateSponsorSlot,exportBrandReportCsv} from '../src/rotator.mjs'
import {parseCaptions,toWebVtt,activeCaptionAt} from '../src/captions.mjs'
import {createClient} from '../sdk/client.mjs'
import {validateHotspot,interpolateHotspot,trackHotspot} from '../src/hotspots.mjs'
import {createRemotePairing} from '../src/pairing.mjs'
import {linkFixture} from './support/link.mjs'

test('Guide projections reuse rule ordering within one request and reflect changes on the next',()=>{
 const videos=Array.from('abcdefg',id=>({id,name:id,duration:60}))
 const ratings={a:{avg:4,count:2},b:{avg:5,count:1},c:{avg:5,count:1},d:{avg:5,count:4},
  e:{avg:4,count:3},f:{avg:4,count:2},g:{avg:4,count:2}}
 const cues={b:[{type:'product'},{type:'chapter'}],f:[{type:'product'}]}
 const blocks=[{id:'all',rule:'top-rated',startHour:0,endHour:24}]
 const options={videos,blocks,ratings,cuesByVideo:cues,clipPosition:2,remainingMs:3500}
 const ids=()=>buildEpg(options).slots.slice(0,8).map(s=>s.videoId).join('')
 const audience=createAudience({getState:()=>({videos,ratings,cues})})
 assert.equal(ids(),'bceafgdb')
 assert.deepEqual(audience.guide().topRated.map(r=>r.id),['d','b','c','e','a'])
 ratings.g={avg:5,count:6}
 assert.equal(ids(),'bbceafgd')
 assert.equal(audience.guide().topRated[0].id,'g')
 blocks[0].rule='shoppable'
 const {slots}=buildEpg(options)
 assert.equal(slots[0].endMs-slots[0].startMs,3500)
 assert.equal(slots[0].productCount,1)
 assert.equal(slots[0].chapterCount,1)
 assert.equal(ids(),'bbfbfbfb')
 cues.b.length=0
 assert.equal(ids(),'bfffffff')
 assert.equal(videos.map(v=>v.id).join(''),'abcdefg')
})

test('Bounded top-rated projections match stable ordering across batches, ties, edits and offsets',()=>{
 const module=new WebAssembly.Module(fs.readFileSync('bin/rank.wasm'))
 assert.deepEqual(WebAssembly.Module.imports(module),[])
 const {capacity,memory,reset,push,finish}=new WebAssembly.Instance(module).exports
 assert.equal(memory.buffer.byteLength,65536)
 assert.throws(()=>memory.grow(1),RangeError)
 reset(80);push(0,capacity()+1)
 assert.equal(finish(),0)
 const blocks=[{rule:'top-rated',startHour:0,endHour:24}]
 for(const n of [1023,1024,capacity(),capacity()+1,10000]){
  const videos=Array.from({length:n},(_,i)=>({id:'clip'+i,duration:45}))
  const ratings={}
  const check=(start=0,committed=false)=>{
   const ranked=committed?videos:videos.slice().sort((a,b)=>
    (ratings[b.id]?.avg||0)-(ratings[a.id]?.avg||0)||(ratings[b.id]?.count||0)-(ratings[a.id]?.count||0))
   const {slots}=buildEpg({videos,ratings,blocks,clipPosition:start+1,committed,now:0})
   assert.equal(slots.length,80)
   assert.deepEqual(slots.map(s=>s.videoId),slots.map((_,i)=>i?ranked[(start+i)%n].id:videos[start].id))
  }
  check()
  for(let i=0;i<n;i++)if(i%7)ratings[videos[i].id]={avg:1+(i%13)/4,count:1+(i%17)}
  check()
  ratings[videos.at(-1).id]={avg:5,count:400}
  ratings[videos.at(-2).id]={avg:5,count:401}
  check()
  check(n-20)
  check(0,true)
 }
})

test('Cue QR reuse follows the target and guide disclosures include sponsors and active cues',()=>{
 const cue={id:'demo',type:'product',url:'https://example.com/a',title:'First'}
 const qr=attachQr(cue).qr
 assert.ok(qr)
 assert.equal(attachQr({...cue,title:'Updated'}).qr,qr)
 assert.notEqual(attachQr({...cue,url:'https://example.com/b'}).qr,qr)
 assert.equal(attachQr({...cue,url:''}).qr,'')
 const state={videos:[],cues:{a:[{affiliate:{isAffiliate:true}}]},rotatorSlots:[]}
 const guide=createAudience({getState:()=>state}).guide
 assert.equal(guide().hasAffiliate,true)
 assert.equal(guide().hasAmazonAffiliate,false)
 state.rotatorSlots.push({affiliate:{network:'amazon'}})
 assert.equal(guide().hasAmazonAffiliate,true)
 state.cues={};state.rotatorSlots=[]
 assert.equal(guide().hasAffiliate,false)
})

test('AES-256-GCM vault seals, opens, upgrades legacy plaintext, and rejects tampering',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-vault-'))
 try{
  const v=createVault(dir)
  const raw={
   live:'rtmp://ingest.example/live/secret123',
   outputs:[{id:'1',name:'Twitch',url:'rtmps://live.twitch.tv/app/live_secret_abc',monitor:'rtmp://check.example/live/view'}],
   integrations:{twitch:{accessToken:'tok_123',refreshToken:'ref_456'}}
  }
  const sealed=v.encryptState(raw)
  assert.ok(v.isSealed(sealed.live))
  assert.ok(v.isSealed(sealed.outputs[0].url))
  assert.ok(v.isSealed(sealed.outputs[0].monitor))
  assert.ok(v.isSealed(sealed.integrations.twitch.accessToken))
  assert.ok(!JSON.stringify(sealed).includes('live_secret_abc'))
  assert.deepEqual(v.decryptState(sealed),raw)
  // Legacy plaintext passes through cleanly on decrypt
  assert.deepEqual(v.decryptState(raw),raw)
  // Tampered ciphertext throws
  const bad=structuredClone(sealed)
  bad.outputs[0].url=bad.outputs[0].url.slice(0,-4)+'AAAA'
  assert.throws(()=>v.decryptState(bad))
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})

test('Disk serialization preserves the live library and recovers every sealed field',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-serialize-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const vault=createVault(dir,''),raw={
  live:'synthetic-live',
  outputs:[{url:'synthetic-output',monitor:'synthetic-monitor',name:'example'}],
  integrations:{off:null,example:{accessToken:'synthetic-access',refreshToken:'synthetic-refresh',clientSecret:'synthetic-client'}},
  ratings:{a:{count:1,avg:2,dist:[0,1,0,0,0]}},
  videos:Array.from({length:10000},(_,i)=>({id:String(i),name:'Item '+i}))
 }
 const snapshot=structuredClone(raw)
 const json=vault.serializeState(raw)
 assert.equal(typeof json,'string')
 assert.ok(!json.includes('synthetic-'))
 assert.deepEqual(raw,snapshot)
 assert.deepEqual(createVault(dir,'').decryptState(JSON.parse(json)),snapshot)
 const sealed=vault.encryptState(raw)
 sealed.videos[0].name='changed'
 sealed.ratings.a.dist[1]=0
 assert.deepEqual(raw,snapshot)
 raw.videos.length=0
 assert.equal(JSON.parse(json).videos.length,10000)
})

test('Auto-Conform matches mismatched clip profile and Zero-GPU Stinger matches Clip 1',{timeout:35000},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-conform-'))
 try{
  const clip1=path.join(dir,'clip1.mp4')
  const clip2=path.join(dir,'clip2.mp4')
  const conformed=path.join(dir,'conformed.mp4')
  const bumper=path.join(dir,'bumper.mp4')
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=320x180:r=30:d=1','-f','lavfi','-i','sine=f=440:r=48000:d=1','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','-ac','2','-ar','48000',clip1])
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=red:s=480x360:r=24:d=1','-f','lavfi','-i','sine=f=660:r=44100:d=1','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','-ac','1','-ar','44100',clip2])
  const info1=await probeAny(clip1)
  const info2=await probeAny(clip2)
  assert.equal(needsConform(info1,null),false)
  assert.equal(needsConform(info2,info1.profile),true)
  const res=await conform(clip2,conformed,info1.profile)
  assert.equal(res.profile,info1.profile)
  const st=await generateStinger(bumper,{channelName:'After Hours',title:'Episode 2',duration:2,targetProfile:info1.profile})
  assert.equal(st.profile,info1.profile)
  assert.ok(st.size>1000)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})

test('Dead-Air Pruner detects silence pauses and computes active kept ranges',{timeout:20000},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-analyze-'))
 try{
  const file=path.join(dir,'pause.mp4')
  execFileSync('ffmpeg',['-v','error',
   '-f','lavfi','-i','color=c=black:s=160x90:r=24:d=7',
   '-f','lavfi','-i','sine=f=440:r=48000:d=2',
   '-f','lavfi','-i','anullsrc=r=48000:cl=stereo:d=3',
   '-f','lavfi','-i','sine=f=520:r=48000:d=2',
   '-filter_complex','[1:a][2:a][3:a]concat=n=3:v=0:a=1[a]',
   '-map','0:v','-map','[a]','-c:v','libx264','-preset','ultrafast','-c:a','aac',file])
  const report=await detectDeadAir(file,{noiseDb:-40,minDuration:2,totalDuration:7})
  assert.equal(report.silences.length,1)
  assert.ok(report.totalSilenceSeconds>=2.5&&report.totalSilenceSeconds<=3.5)
  assert.equal(report.keptRanges.length,2)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})

test('Concurrent library scans share three probes and preserve order, limits and unreadable entries',{timeout:5000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'247-archive-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const names=['a.mp4','b.mov','c.mkv','d.WEBM','e.mp4']
 for(const name of names)fs.writeFileSync(path.join(root,name),'clip')
 fs.writeFileSync(path.join(root,'0.mp4'),'')
 fs.writeFileSync(path.join(root,'0.txt'),'ignore')
 fs.mkdirSync(path.join(root,'0.mov'))
 const full=Promise.withResolvers(),second=Promise.withResolvers()
 let active=0,peak=0
 const visited=[]
 async function probe(file){
  const name=path.basename(file)
  visited.push(name)
  peak=Math.max(peak,++active)
  try{
   if(active===3)full.resolve()
   await full.promise
   // The first clip must finish after the second, even on a fast filesystem.
   if(name===names[0])await second.promise
   await new Promise(resolve=>setTimeout(resolve,15))
   if(name===names[1]){second.resolve();throw Error('Unreadable')}
   return {duration:7.7,profile:name===names[2]?'other':'target',compatible:true}
  }finally{active--}
 }
 const scans=await Promise.all([4,3].map(n=>scanLibraryRoot(root,'target',n,probe)))
 assert.equal(peak,3)
 assert.equal(active,0)
 assert.equal(visited.length,7)
 for(const [i,scan] of scans.entries()){
  assert.equal(scan.count,4-i)
  assert.deepEqual(scan.files.map(f=>f.name),names.slice(0,4-i))
  assert.deepEqual(scan.files[0],{name:'a.mp4',relPath:'a.mp4',size:4,duration:8,profile:'target',compatible:true})
  assert.deepEqual(scan.files[1],{name:'b.mov',relPath:'b.mov',size:4,duration:0,profile:null,compatible:false,unreadable:true})
  assert.equal(scan.files[2].compatible,false)
 }
 assert.equal((await scanLibraryRoot(root,null,0,probe)).count,0)
 assert.equal(visited.length,7)
})

test('Read-only library blocks path traversal and edge cache enforces LRU eviction',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-lib-'))
 const root=path.join(dir,'vault')
 const outside=path.join(dir,'other','outside.mp4')
 try{
  fs.mkdirSync(root)
  fs.mkdirSync(path.dirname(outside))
  fs.writeFileSync(outside,'secret')
  const escape=linkFixture(outside,path.join(root,'escape.mp4'))
  assert.throws(()=>resolveSafeLibraryFile(root,'../other/outside.mp4'),/escapes/)
  assert.throws(()=>resolveSafeLibraryFile(root,path.relative(root,escape)),/escapes/)
  const scan=await scanLibraryRoot(root)
  assert.equal(scan.count,0)

  const cacheDir=path.join(dir,'cache')
  const fakeFetch=async url=>{
   const body=Buffer.alloc(60,url.href.endsWith('a')?65:66)
   return {ok:true,status:200,body:new ReadableStream({start(c){c.enqueue(body);c.close()}})}
  }
  const cache=createEdgeCache(cacheDir,{maxBytes:100,fetchImpl:fakeFetch})
  const first=await cache.getOrFetch('a','https://cdn.example/a')
  assert.equal(first.hit,false)
  assert.equal((await cache.getOrFetch('a','https://cdn.example/a')).hit,true)
  const second=await cache.getOrFetch('b','https://cdn.example/b')
  assert.equal(second.hit,false)
  assert.deepEqual(cache.stats().keys,['b'])
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})

test('Platform presets, IRC !vote parser, YouTube 12h guard, Co-Op roster, and secret-free manifest',async()=>{
 assert.equal(buildPresetUrl('twitch','live_abc12345'),'rtmps://live.twitch.tv/app/live_abc12345')
 assert.equal(buildPresetUrl('youtube','xxxx-yyyy-zzzz'),'rtmps://a.rtmp.youtube.com/live2/xxxx-yyyy-zzzz')
 assert.throws(()=>buildPresetUrl('twitch','bad key with spaces'))
 assert.deepEqual(parseTwitchVoteLine(':viewer1!v@tmi.twitch.tv PRIVMSG #afterhours :!vote 2'),{user:'viewer1',choice:2})
 assert.equal(parseTwitchVoteLine(':viewer1!v@tmi.twitch.tv PRIVMSG #afterhours :hello chat'),null)
 assert.equal(youtubeLifecycleStatus(Date.now()-11.8*3600000).warning,true)
 assert.equal(youtubeLifecycleStatus(Date.now()-2*3600000).warning,false)

 const coop=await checkCoopRoster(['alpha','beta'],'cid','csec',async url=>{
  if(url.includes('oauth2/token'))return {ok:true,json:async()=>({access_token:'t'})}
  return {ok:true,json:async()=>({data:[{user_login:'beta',user_name:'Beta',title:'Live!',game_name:'Elden Ring'}]})}
 })
 assert.equal(coop.liveCreator.login,'beta')

 const manifest=exportManifest({
  settings:{channelName:'After Hours',mainChannelUrl:'https://twitch.tv/afterhours',coopRoster:['alpha','beta']},
  videos:[{id:'v1',name:'Ep 1',duration:60,size:1000,profile:'p',digest:'d1'}],
  outputs:[{id:'o1',name:'Twitch',url:'rtmps://live.twitch.tv/app/SUPER_SECRET_KEY'}],
  live:'rtmp://secret/live/key'
 })
 assert.ok(!JSON.stringify(manifest).includes('SUPER_SECRET_KEY'))
 assert.ok(!JSON.stringify(manifest).includes('rtmp://secret'))
 const validated=validateManifest(manifest)
 assert.equal(validated.settings.channelName,'After Hours')
 assert.deepEqual(validated.settings.coopRoster,['alpha','beta'])

 const aud=createAudience({getState:()=>({channelName:'Test',videos:[{id:'1',name:'A',duration:10},{id:'2',name:'B',duration:20}]})})
 aud.autoPoll()
 aud.vote(2,'u1')
 aud.vote(2,'u2')
 aud.vote(1,'u3')
 assert.equal(aud.winner().id,'2')
 assert.equal(aud.pollView().totalVotes,3)
})

test('Live server end-to-end: encrypted preset output, Auto-Conform upload, Stinger, Poll, /watch, /remote',{timeout:45000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-v1-srv-'))
 const libDir=path.join(dir,'ro-lib')
 fs.mkdirSync(libDir)
 const port=33419
 const svr=spawn(process.execPath,['server.js'],{
  env:{...process.env,PORT:String(port),BIND:'127.0.0.1',SITE_ONLY:'0',DATA_DIR:dir,MEDIA_LIBRARY_DIRS:libDir},
  stdio:['ignore','pipe','inherit']
 })
 t.after(async()=>{svr.kill();if(svr.exitCode===null)await once(svr,'exit');fs.rmSync(dir,{recursive:true,force:true})})
 await once(svr.stdout,'data')
 const get=p=>fetch('http://127.0.0.1:'+port+p)
 const post=(p,body)=>fetch('http://127.0.0.1:'+port+p,{method:'POST',headers:{'X-247':'1','Content-Type':'application/json'},body:JSON.stringify(body||{})})

 // New web surfaces load cleanly
 for(const p of ['/watch','/watch.js','/remote','/remote.js','/channel-mode.js','/channel-mode.css','/api/public/guide','/api/manifest']){
  assert.equal((await get(p)).status,200,p)
 }

 // The replay reminder follows the actual destination, even with custom labels.
 assert.equal((await post('/api/output/preset',{platform:'youtube',name:'My channel',streamKey:'example_key_1234567'})).status,200)
 const yt=await (await get('/api/state')).json()
 assert.equal(yt.youtubeOnly,true)
 assert.equal((await post('/api/drop',{id:yt.outputs[0].id})).status,200)

 // Save Twitch preset destination -> verify encrypted at rest on disk
 assert.equal((await post('/api/output/preset',{platform:'twitch',streamKey:'live_secret_987654'})).status,200)
 assert.equal((await (await get('/api/state')).json()).youtubeOnly,false)
 const diskJson=fs.readFileSync(path.join(dir,'state.json'),'utf8')
 assert.ok(!diskJson.includes('live_secret_987654'),'stream key must not be plaintext on disk')
 assert.ok(diskJson.includes('enc:v1:'))

 // Generate a Zero-GPU stinger bumper as Clip 1
 const stRes=await post('/api/stinger',{title:'Opening Show',duration:2})
 assert.equal(stRes.status,200)

 // Upload a mismatched video with X-Prepare: conform -> auto-conforms to match Clip 1!
 const mismatched=path.join(dir,'mismatch.mp4')
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=green:s=320x180:r=24:d=2','-f','lavfi','-i','sine=f=440:r=44100:d=2','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','-ac','1','-ar','44100',mismatched])
 const upRes=await fetch('http://127.0.0.1:'+port+'/api/upload',{
  method:'POST',
  headers:{'X-247':'1','X-Name':'Mismatch.mp4','X-Prepare':'conform'},
  body:fs.readFileSync(mismatched)
 })
 assert.equal(upRes.status,202)
 const pendingUpload=await upRes.json()
 assert.equal(pendingUpload.conforming,true)
 // Wait for background conform to finish
 let st
 for(let i=0;i<60;i++){
  st=await (await get('/api/state')).json()
  if(st.videos.length===2&&!st.importing)break
  await new Promise(r=>setTimeout(r,250))
 }
 assert.equal(st.videos.length,2,'Auto-conformed mismatched clip must join playlist cleanly')
 assert.equal(pendingUpload.id,st.videos[1].id)
 assert.equal(st.videos[0].profile,st.videos[1].profile)

 // Open viewer poll, cast public vote, apply winner
 assert.equal((await post('/api/audience/poll',{auto:true})).status,200)
 assert.equal((await post('/api/public/vote',{choice:2})).status,200)
 const guide=await (await get('/api/public/guide')).json()
 assert.equal(guide.poll.totalVotes,1)
 const apply=await (await post('/api/audience/apply',{when:'end'})).json()
 assert.equal(apply.ok,true)
 const after=await (await get('/api/state')).json()
 assert.equal(after.videos[0].id,st.videos[1].id)

 // Manifest export contains zero stream keys
 const man=await (await get('/api/manifest')).json()
 assert.equal(man.schema,'247ctrl.channel.v1')
 assert.ok(!JSON.stringify(man).includes('live_secret_987654'))

 // Live shopping drop cue + spatial hotspot tracking + QR + pin + live rating + reaction + EPG + XMLTV + 1-scan phone pairing
 assert.equal((await get('/manifest.webmanifest')).status,200)
 assert.equal((await get('/remote.css')).status,200)
 const trRes=await (await post('/api/hotspots/track',{
  videoId:st.videos[0].id,concept:'black hoodie',point:{x:0.42,y:0.55},atSec:0,durationSec:15
 })).json()
 assert.equal(trRes.ok,true)
 assert.equal(trRes.hotspot.tracker,'local-anchor')
 const cueRes=await (await post('/api/cues',{
  videoId:st.videos[0].id,type:'product',atSec:0,durationSec:60,
  title:'Creator Hoodie',price:'$49',code:'RERUN15',url:'https://shop.example.com/hoodie',
  hotspot:trRes.hotspot
 })).json()
 assert.equal(cueRes.ok,true)
 assert.equal((await post('/api/cues/pin',{cueId:cueRes.cue.id,seconds:120})).status,200)
 assert.equal((await post('/api/public/rate',{stars:5})).status,200)
 assert.equal((await post('/api/public/react',{kind:'fire'})).status,200)
 const g2=await (await get('/api/public/guide')).json()
 assert.equal(g2.activeCue.title,'Creator Hoodie')
 assert.ok(g2.activeCue.qr.includes('<svg'))
 assert.equal(g2.activeCue.hotspot.keyframes[0].x,0.42)
 assert.equal(g2.nowPlaying.rating.avg,5)
 assert.equal(g2.reactions.fire,1)
 const epg=await (await get('/api/public/epg')).json()
 assert.ok(epg.slots.length>=2)
 const xml=await (await get('/epg.xml')).text()
 assert.ok(xml.includes('<tv generator-info-name="247ctrl">')&&xml.includes('<programme'))
 const pair=await (await post('/api/remote/pair',{})).json()
 assert.ok(pair.qr.includes('<svg')&&/^\d{6}$/.test(pair.code))
 assert.ok(pair.url.includes('/remote/pair#t='),'secret must travel in fragment, never query string')
 assert.ok(!pair.url.includes('?t='))
 assert.equal((await get('/remote/pair')).status,200)
 assert.equal((await get('/pair.js')).status,200)
 const claim=await post('/api/remote/claim',{token:pair.token,label:'iPhone Test'})
 assert.equal(claim.status,200)
 assert.ok((claim.headers.get('set-cookie')||'').includes('247_remote='))

 // Affiliate commerce: Amazon Geo OneLink routing, FTC compliance, /go/:cueId click counter, Sponsor Rotator & Brand CSV
 assert.equal((await get('/install.sh')).status,200)
 assert.equal((await get('/icons.js')).status,200)
 assert.equal((await post('/api/settings',{amazonTag:'stream247-20',amazonGeoTags:'UK=stream247-21, DE=stream247de-21',utmSource:'247ctrl'})).status,200)
 const affPrev=await (await post('/api/affiliate/preview',{
  title:'Shure SM7B',
  note:'Buy here to support the stream at no extra cost!',
  url:'https://www.amazon.com/dp/B0002E4Z8M'
 })).json()
 assert.equal(affPrev.network,'amazon')
 assert.equal(affPrev.tagInjected,true)
 assert.ok(affPrev.resolvedUrl.includes('tag=stream247-20'))
 assert.deepEqual(affPrev.availableRegions.sort(),['DE','UK','US'])
 assert.equal(affPrev.compliant,false)
 assert.ok(affPrev.warnings.length>=1)
 assert.ok(affPrev.chatSnippet.includes('#ad'))

 const amzCue=await (await post('/api/cues',{
  videoId:st.videos[0].id,type:'product',atSec:5,durationSec:60,
  title:'Shure SM7B Mic',price:'$399',url:'https://www.amazon.com/dp/B0002E4Z8M'
 })).json()
 assert.equal(amzCue.ok,true)
 assert.equal(amzCue.cue.affiliate.network,'amazon')
 assert.ok(amzCue.cue.affiliate.resolvedUrl.includes('tag=stream247-20'))
 assert.equal((await post('/api/cues/pin',{cueId:amzCue.cue.id,seconds:120})).status,200)
 const g3=await (await get('/api/public/guide')).json()
 assert.equal(g3.hasAmazonAffiliate,true)
 assert.ok(g3.affiliateDisclosure.includes('As an Amazon Associate'))
 assert.equal(g3.activeCue.shortPath,'/go/'+amzCue.cue.id)
 assert.equal(g3.activeCue.affiliate.disclosureBadge,'#ad · Paid Link')

 // Geo-Aware Amazon OneLink Redirect (UK viewer via Accept-Language -> amazon.co.uk + UK tag!)
 const redirUk=await fetch('http://127.0.0.1:'+port+'/go/'+amzCue.cue.id,{redirect:'manual',headers:{'Accept-Language':'en-GB,en;q=0.9'}})
 assert.equal(redirUk.status,302)
 assert.equal(redirUk.headers.get('x-247-region'),'UK')
 assert.equal(redirUk.headers.get('location'),'https://www.amazon.co.uk/dp/B0002E4Z8M?tag=stream247-21')
 // Explicit region query override (?region=DE -> amazon.de + DE tag!)
 const redirDe=await fetch('http://127.0.0.1:'+port+'/go/'+amzCue.cue.id+'?region=DE',{redirect:'manual'})
 assert.equal(redirDe.status,302)
 assert.equal(redirDe.headers.get('location'),'https://www.amazon.de/dp/B0002E4Z8M?tag=stream247de-21')
 const stAfterClick=await (await get('/api/state')).json()
 const trackedCue=stAfterClick.cues[st.videos[0].id].find(c=>c.id===amzCue.cue.id)
 assert.equal(trackedCue.clicks,2)
 assert.deepEqual(trackedCue.clicksByRegion,{UK:1,DE:1})

 // Sponsor / Gear Rotator + Impressions + Clicks + Formula-Safe Brand Deal CSV Report
 assert.equal((await post('/api/cues/pin',{clear:true})).status,200)
 const spSlot=await (await post('/api/sponsors/slot',{
  brand:'=Elgato',title:'Key Light Air',price:'$129',code:'LIGHT10',url:'https://www.amazon.com/dp/B07L755X9G'
 })).json()
 assert.equal(spSlot.ok,true)
 assert.equal((await post('/api/sponsors/config',{enabled:true,intervalMinutes:5,durationSec:45})).status,200)
 const trig=await (await post('/api/sponsors/trigger',{slotId:spSlot.slot.id})).json()
 assert.equal(trig.ok,true)
 assert.equal(trig.activeCue.shortPath,'/go/rot-'+spSlot.slot.id)
 const g4=await (await get('/api/public/guide')).json()
 assert.equal(g4.activeCue.slotId,spSlot.slot.id)
 const spRedir=await fetch('http://127.0.0.1:'+port+'/go/rot-'+spSlot.slot.id+'?region=UK',{redirect:'manual'})
 assert.equal(spRedir.status,302)
 assert.equal(spRedir.headers.get('location'),'https://www.amazon.co.uk/dp/B07L755X9G?tag=stream247-21')
 const csv=await (await get('/api/sponsors/report.csv')).text()
 assert.ok(csv.includes('Slot ID,Brand,Title,Network,Disclosure,Impressions,Clicks,CTR %'))
 assert.ok(csv.includes("'=Elgato"),'CSV must neutralize formula injection')
 assert.ok(csv.includes('100.00%')&&csv.includes('UK:1'))

 // Multi-provider 1-click deploy hub & creator support links
 const prov=await (await get('/api/providers')).json()
 assert.ok(prov.providers.length>=6)
 assert.ok(prov.providers.some(p=>p.id==='railway'&&p.deployUrl.includes('railway')))
 assert.ok(prov.providers.some(p=>p.id==='digitalocean'&&p.deployUrl.includes('digitalocean')))
 assert.ok(prov.providers.some(p=>p.id==='render'&&p.deployUrl.includes('render.com/deploy')))
 assert.equal(prov.support.coffee,'https://buymeacoffee.com/itsanderz')
 assert.equal(prov.support.twitch,'https://www.twitch.tv/draebob')
 assert.equal((await get('/providers-ui.js')).status,200)
 const siteInfo=await (await get('/api/site')).json()
 assert.equal(siteInfo.coffee,'https://buymeacoffee.com/itsanderz')
 assert.equal(siteInfo.twitchSupport,'https://www.twitch.tv/draebob')

 // QOL 1–5 E2E: Service Worker, Captions (.srt -> WebVTT), Soft-Delete Undo (clip, cue, sponsor)
 assert.equal((await get('/sw.js')).status,200)
 const srtSample='1\n00:00:00,000 --> 00:00:04,500\nWelcome to the <b>24/7</b> Twitch and YouTube channel!\n\n2\n00:00:04,500 --> 00:00:09,000\nScan the QR code for studio gear.\n'
 const capUp=await fetch('http://127.0.0.1:'+port+'/api/captions',{
  method:'POST',headers:{'X-247':'1','X-Video-Id':st.videos[0].id,'Content-Type':'text/plain'},body:srtSample
 })
 assert.equal(capUp.status,200)
 const capData=await capUp.json()
 assert.equal(capData.count,2)
 const vttRes=await get('/captions/'+st.videos[0].id+'.vtt')
 assert.equal(vttRes.status,200)
 const vttText=await vttRes.text()
 assert.ok(vttText.startsWith('WEBVTT')&&vttText.includes('Welcome to the 24/7 Twitch and YouTube channel!')&&!vttText.includes('<b>'))
 const pubCaps=await (await get('/api/public/captions/'+st.videos[0].id)).json()
 assert.equal(pubCaps.cues.length,2)

 // Soft-delete Undo for sponsor slot, cue, and video clip
 const delSp=await (await post('/api/sponsors/delete',{id:spSlot.slot.id})).json()
 assert.equal(delSp.removed.id,spSlot.slot.id)
 assert.equal((await post('/api/sponsors/restore',{slot:delSp.removed})).status,200)
 const delCue=await (await post('/api/cues/delete',{videoId:st.videos[0].id,cueId:amzCue.cue.id})).json()
 assert.equal(delCue.removed.id,amzCue.cue.id)
 assert.equal((await post('/api/cues/restore',{videoId:st.videos[0].id,cue:delCue.removed})).status,200)
 const beforeCount=(await (await get('/api/state')).json()).videos.length
 const softDel=await (await post('/api/remove',{id:st.videos[0].id,soft:true})).json()
 assert.equal(softDel.undoId,st.videos[0].id)
 assert.equal((await (await get('/api/state')).json()).videos.length,beforeCount-1)
 assert.equal((await post('/api/restore',{id:softDel.undoId})).status,200)
 assert.equal((await (await get('/api/state')).json()).videos.length,beforeCount)

 // Agent / LLM-Agnostic Surface: OpenAPI 3.1, JS SDK, /llms.txt, /operate-skill.md, /known-issues, & Sanitized Crash Report
 const sdk=createClient({baseUrl:'http://127.0.0.1:'+port})
 const sdkHealth=await sdk.health()
 assert.equal(sdkHealth.app,'247')
 const spec=await sdk.openapi()
 assert.equal(spec.openapi,'3.1.0')
 assert.ok(spec.paths['/api/crash-report']&&spec.paths['/api/captions'])
 const crash=await sdk.crashReport()
 assert.equal(crash.schema,'247ctrl.crash.v1')
 assert.ok(!JSON.stringify(crash).includes('live_secret_987654'),'Crash bundle must never leak stream keys')
 const llmsTxt=await (await get('/llms.txt')).text()
 assert.ok(llmsTxt.includes('/openapi.json')&&llmsTxt.includes('/sdk/client.mjs')&&llmsTxt.includes('/operate-skill.md'))
 assert.equal((await get('/operate-skill.md')).status,200)
 assert.equal((await get('/known-issues')).status,200)
 assert.equal((await get('/sdk/client.mjs')).status,200)
 assert.equal((await get('/sdk/client.py')).status,200)

 // Programmatic SEO (pSEO), Hub-and-Spoke, JSON-LD, Free Micro-Tools & AEO verification
 for(const p of ['/compare','/compare/upstream','/compare/gyre','/compare/vodpilot','/compare/obs-24-7-pc','/self-host','/self-host/hetzner','/self-host/railway','/self-host/digitalocean','/use-cases','/use-cases/lofi-music-24-7','/use-cases/live-shopping-amazon-affiliate','/fix','/fix/youtube-12-hour-stream-archive-limit','/tools','/tools/bandwidth-calculator','/tools/amazon-disclosure-checker','/tools/obs-safe-zone-preview','/pseo.css','/tools-pseo.js']){
  const r=await get(p)
  assert.equal(r.status,200,p)
  if(!p.endsWith('.css')&&!p.endsWith('.js')){
   const html=await r.text()
   assert.ok(html.includes('application/ld+json')&&html.includes('BreadcrumbList'),p+' missing JSON-LD BreadcrumbList')
  }
 }
 assert.ok(llmsTxt.includes('/compare/upstream')&&llmsTxt.includes('/self-host/hetzner')&&llmsTxt.includes('/tools/bandwidth-calculator'))
})

test('Affiliate geo routing, Kick/YouTube chat hub, Sponsor CSV & zero-emoji UI verification',async()=>{
 assert.deepEqual(cleanGeoTags('UK=uk-21, de=de-21, GB=uk2-21'),{UK:'uk2-21',DE:'de-21'})
 assert.equal(detectViewerRegion({'cf-ipcountry':'DE'}),'DE')
 assert.equal(detectViewerRegion({'accept-language':'ja-JP,ja;q=0.9'}),'JP')
 assert.equal(detectViewerRegion({'accept-language':'en-US'},'CA'),'CA')
 const geoRes=resolveGeoDestination('https://www.amazon.com/dp/B0002E4Z8M',{amazonTag:'us-20',amazonGeoTags:{JP:'jp-22'}},'JP')
 assert.equal(geoRes.resolvedUrl,'https://www.amazon.co.jp/dp/B0002E4Z8M?tag=jp-22')
 assert.equal(geoRes.localized,true)

 // Kick Pusher + YouTube Live Chat parsers & Unified Multi-Platform Chat Hub
 assert.deepEqual(
  parseKickChatMessage({event:'App\\Events\\ChatMessageEvent',data:JSON.stringify({content:'!vote 2',sender:{slug:'kickfan'}})}),
  {type:'vote',user:'kickfan',choice:2}
 )
 assert.deepEqual(
  parseYouTubeChatItem({snippet:{displayMessage:'!rate 5'},authorDetails:{channelId:'UC123'}}),
  {type:'rate',user:'uc123',stars:5}
 )

 // Fake WebSocket + Fetch to verify Kick + YouTube + Twitch Hub end-to-end with zero network
 const received=[]
 class MockWS{
  constructor(url){this.url=url;this.handlers={};queueMicrotask(()=>this.emit('open',{}))}
  addEventListener(e,fn){(this.handlers[e]??=[]).push(fn)}
  emit(e,ev){for(const fn of this.handlers[e]||[])fn(ev)}
  send(msg){
   if(this.url.includes('twitch')&&msg.startsWith('JOIN')){
    queueMicrotask(()=>this.emit('message',{data:':alice!a@tmi.twitch.tv PRIVMSG #ch :!vote 1\r\n'}))
   }
   if(this.url.includes('pusher')&&msg.includes('pusher:subscribe')){
    queueMicrotask(()=>this.emit('message',{data:JSON.stringify({event:'App\\Events\\ChatMessageEvent',data:JSON.stringify({content:'!rate 4',sender:{slug:'bob'}})})}))
   }
  }
  close(){}
 }
 const mockReq=async u=>{
  if(u.includes('liveChat/messages'))return {ok:true,json:async()=>({nextPageToken:'p2',pollingIntervalMillis:60000,items:[{id:'m1',snippet:{displayMessage:'!fire'},authorDetails:{channelId:'UC99'}}]})}
  return {ok:false,status:404}
 }
 const hub=createChatHub({
  twitchChannel:'ch',kickChannel:'998877',youtubeChatId:'Cg0KC2xpdmVjaGF0MTIz',youtubeApiKey:'test-key',
  WebSocketImpl:MockWS,request:mockReq,
  onVote:x=>received.push(['vote',x]),
  onRate:x=>received.push(['rate',x]),
  onReact:x=>received.push(['react',x])
 })
 await new Promise(r=>setTimeout(r,30))
 hub.stop()
 assert.ok(received.some(([t,x])=>t==='vote'&&x.user==='twitch:alice'&&x.choice===1))
 assert.ok(received.some(([t,x])=>t==='rate'&&x.user==='kick:bob'&&x.stars===4))
 assert.ok(received.some(([t,x])=>t==='react'&&x.platform==='youtube'&&x.kind==='fire'))

 // Sponsor CSV formula sanitization unit check
 const sl=validateSponsorSlot({brand:'+DangerCorp',title:'Mic',url:'https://www.amazon.com/dp/B0002E4Z8M',impressions:10,clicks:2,clicksByRegion:{US:2}},{amazonTag:'us-20'})
 const csv=exportBrandReportCsv([sl],{amazonTag:'us-20'})
 assert.ok(csv.includes("'+DangerCorp")&&csv.includes('20.00%'))

 const amz=analyzeAffiliateCue({title:'Elgato Key Light',note:'Check current price on Amazon',url:'https://www.amazon.com/dp/B07L755X9G'},{amazonTag:'creator-20'})
 assert.equal(amz.network,'amazon')
 assert.equal(amz.isAffiliate,true)
 assert.equal(amz.tagInjected,true)
 assert.equal(amz.compliant,true)
 assert.ok(amz.resolvedUrl.includes('tag=creator-20'))
 assert.equal(amz.disclosureBadge,'#ad · Paid Link')
 assert.ok(amz.statutoryNotice.includes('As an Amazon Associate'))

 const risky=analyzeAffiliateCue({title:'Mic',note:'Use my link to support the stream at no extra cost',url:'https://amzn.to/abc123'},{})
 assert.equal(risky.network,'amazon')
 assert.equal(risky.compliant,false)
 assert.ok(risky.warnings[0].includes('Amazon Associates TOS'))

 const shop=analyzeAffiliateCue({title:'Hoodie',url:'https://mybrand.myshopify.com/products/hoodie?sca_ref=99'},{utmSource:'247ctrl'})
 assert.equal(shop.network,'shopify')
 assert.equal(shop.isAffiliate,true)
 assert.ok(shop.resolvedUrl.includes('utm_source=247ctrl'))

 const snippet=buildChatSnippet({title:'Shure SM7B',network:'amazon',isAffiliate:true,watchUrl:'https://tv.example.com/watch'})
 assert.ok(snippet.startsWith('#ad ')&&snippet.includes('As an Amazon Associate'))

 // Confirm zero emojis in product UI surfaces + captions parser unit checks
 const parsedSrt=parseCaptions('1\r\n00:00:01,000 --> 00:00:03,500\r\nHello <script>x</script>world\r\n')
 assert.equal(parsedSrt.length,1)
 assert.equal(parsedSrt[0].text,'Hello xworld')
 assert.equal(activeCaptionAt(parsedSrt,2).text,'Hello xworld')
 assert.equal(activeCaptionAt(parsedSrt,5),null)
 assert.ok(toWebVtt(parsedSrt).includes('00:00:01.000 --> 00:00:03.500'))

 const emojiRe=/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}]/u
 for(const file of ['public/watch.html','public/watch.js','public/remote.html','public/remote.js','public/channel-mode.js']){
  const src=fs.readFileSync(file,'utf8')
  assert.equal(emojiRe.test(src),false,`Unexpected emoji found in ${file}`)
 }
})

test('QR generator, EPG projection/XMLTV, Timed Cues, !rate IRC commands, and 1-scan pairing',()=>{
 const m=qrMatrix('https://247ctrl.com/remote/pair?t=abc123')
 assert.ok(m.size>=25&&m.version>=2)
 assert.ok(qrSvg('https://shop.example.com/drop').includes('<svg'))
 assert.throws(()=>qrMatrix('x'.repeat(250)))

 assert.deepEqual(parseTwitchChatCommand(':fan!f@tmi.twitch.tv PRIVMSG #ch :!rate 5'),{type:'rate',user:'fan',stars:5})
 assert.deepEqual(parseTwitchChatCommand(':fan!f@tmi.twitch.tv PRIVMSG #ch :!rate 4/5'),{type:'rate',user:'fan',stars:4})
 assert.deepEqual(parseTwitchChatCommand(':fan!f@tmi.twitch.tv PRIVMSG #ch :!gg'),{type:'react',user:'fan',kind:'hype'})

 const cue=validateCue({type:'product',atSec:10,durationSec:30,title:'Mech Keyboard',price:'$129',url:'https://shop.example.com/kb'})
 assert.ok(attachQr(cue).qr.includes('<svg'))
 assert.equal(activeCueAt([cue],5),null)
 assert.equal(activeCueAt([cue],15).title,'Mech Keyboard')
 assert.throws(()=>validateCue({type:'product',title:'Bad',url:'javascript:alert(1)'}))

 const blocks=validateBlocks([{name:'Prime',startHour:0,endHour:24,rule:'top-rated',accent:'#b398ff'}])
 const epg=buildEpg({
  channelName:'After Hours',
  videos:[{id:'a',name:'Ep A',duration:1800},{id:'b',name:'Ep B',duration:1800}],
  blocks,ratings:{b:{avg:4.9,count:12}},cuesByVideo:{a:[cue]}
 })
 assert.ok(epg.slots.length>10)
 assert.ok(renderXmltv(epg).includes('Community rating: 4.9/5'))

 const pDir=fs.mkdtempSync(path.join(os.tmpdir(),'247-pair-'))
 try{
  const v=createVault(pDir)
  const p=createRemotePairing({dir:pDir,vault:v})
  const inv=p.createInvite({origin:'https://box.example.com',port:3247,bind:'127.0.0.1'})
  assert.ok(inv.url.includes('#t=')&&inv.asciiQr.includes('█'))
  const sess=p.claim({code:inv.code,label:'iPhone 16'})
  assert.equal(sess.status,'approved')
  assert.equal(p.verifyCookie('247_remote='+sess.secret),true)
  assert.equal(p.verifyRequest({headers:{authorization:'Bearer '+sess.secret}}),true)
  // Replay of used code fails
  assert.throws(()=>p.claim({code:inv.code}))
  // Pause disables access, resume restores it
  p.togglePause(sess.id)
  assert.equal(p.verifyCookie('247_remote='+sess.secret),false)
  p.togglePause(sess.id)
  assert.equal(p.verifyCookie('247_remote='+sess.secret),true)
  // Persistence across restart (encrypted on disk!)
  const disk=fs.readFileSync(path.join(pDir,'.remote-sessions.json'),'utf8')
  assert.ok(!disk.includes(sess.secret)&&disk.includes('enc:v1:'))
  const p2=createRemotePairing({dir:pDir,vault:v})
  assert.equal(p2.verifyCookie('247_remote='+sess.secret),true)
  // Stream-Safe Host Approval workflow
  p2.setRequireApproval(true)
  const inv2=p2.createInvite({origin:'https://box.example.com',port:3247,bind:'127.0.0.1'})
  const pend=p2.claim({token:inv2.token,label:'iPad Studio'})
  assert.equal(pend.status,'pending')
  assert.equal(p2.pollApproval(pend.approvalId).status,'pending')
  assert.equal(p2.approve(pend.code,true).status,'approved')
  const fin=p2.pollApproval(pend.approvalId)
  assert.equal(fin.status,'approved')
  assert.equal(p2.verifyCookie('247_remote='+fin.secret),true)
  p2.revokeAll()
  assert.equal(p2.verifyCookie('247_remote='+fin.secret),false)
 }finally{fs.rmSync(pDir,{recursive:true,force:true})}
})

test('Zero-trust LAN mode blocks unpaired Wi-Fi devices and allows paired phones',{timeout:25000},async t=>{
 const http=await import('node:http')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-lan-'))
 const port=33421
 const svr=spawn(process.execPath,['server.js'],{
  // Exercise the LAN policy with a mapped loopback address, never a public listener.
  env:{...process.env,PORT:String(port),BIND:'::ffff:127.0.0.1',SITE_ONLY:'0',DATA_DIR:dir},
  stdio:['ignore','pipe','inherit']
 })
 t.after(async()=>{svr.kill();if(svr.exitCode===null)await once(svr,'exit');fs.rmSync(dir,{recursive:true,force:true})})
 await once(svr.stdout,'data')
 const rawReq=(p,{method='GET',headers={},body}={})=>new Promise((resolve,reject)=>{
  const req=http.request({host:'127.0.0.1',port,path:p,method,headers},res=>{
   let data='';res.setEncoding('utf8');res.on('data',c=>data+=c);res.on('end',()=>resolve({status:res.statusCode,body:data,headers:res.headers}))
  })
  req.on('error',reject)
  if(body)req.write(body)
  req.end()
 })
 const lanHeaders={Host:'192.168.1.50:'+port}
 // Unpaired LAN device: blocked from /dashboard and /api/state, allowed on /watch and /remote/pair
 assert.equal((await rawReq('/dashboard',{headers:lanHeaders})).status,401)
 assert.equal((await rawReq('/api/state',{headers:lanHeaders})).status,401)
 assert.equal((await rawReq('/watch',{headers:lanHeaders})).status,200)
 assert.equal((await rawReq('/remote/pair',{headers:lanHeaders})).status,200)
 // Host on loopback mints invite; LAN phone claims via fragment token -> Bearer/cookie
 const inv=await (await fetch('http://127.0.0.1:'+port+'/api/remote/pair',{method:'POST',headers:{'X-247':'1','Content-Type':'application/json'},body:'{}'})).json()
 const claimRes=await rawReq('/api/remote/claim',{
  method:'POST',headers:{...lanHeaders,'X-247':'1','Content-Type':'application/json'},
  body:JSON.stringify({token:inv.token,label:'LAN iPhone'})
 })
 assert.equal(claimRes.status,200)
 const claim=JSON.parse(claimRes.body)
 assert.equal(claim.status,'approved')
 // Paired phone can access /remote and /api/state, still blocked from host /dashboard
 assert.equal((await rawReq('/remote',{headers:{...lanHeaders,Authorization:'Bearer '+claim.token}})).status,200)
 assert.equal((await rawReq('/api/state',{headers:{...lanHeaders,Authorization:'Bearer '+claim.token}})).status,200)
 assert.equal((await rawReq('/dashboard',{headers:{...lanHeaders,Authorization:'Bearer '+claim.token}})).status,401)
})

test('SAM 3.1 adapter normalizes Object Multiplex tracks & interpolates spatial polygons',async()=>{
 const hs=validateHotspot({
  tracker:'sam3.1',concept:'black hoodie',
  keyframes:[
   {t:0,x:0.2,y:0.4,w:0.2,h:0.3,polygon:[[0.1,0.25],[0.3,0.25],[0.3,0.55],[0.1,0.55]]},
   {t:10,x:0.6,y:0.6,w:0.2,h:0.3,polygon:[[0.5,0.45],[0.7,0.45],[0.7,0.75],[0.5,0.75]]}
  ]
 })
 const mid=interpolateHotspot(hs,5)
 assert.equal(mid.x,0.4)
 assert.equal(mid.y,0.5)
 assert.deepEqual(mid.polygon[0],[0.3,0.35])

 // Test mocked SAM 3.1 HTTP endpoint integration with real sampled video frames
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-sam31-'))
 try{
  const clip=path.join(dir,'clip.mp4')
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=320x180:r=24:d=2','-f','lavfi','-i','anullsrc=r=48000:cl=stereo:d=2','-c:v','libx264','-preset','ultrafast','-c:a','aac',clip])
  let seenBody=null
  const tracked=await trackHotspot(clip,{
   concept:'blue studio jacket',point:{x:0.4,y:0.5},atSec:0,durationSec:2,
   apiUrl:'https://sam3.example.test/v1/track',apiKey:'tok_test',
   fetchImpl:async(url,opts)=>{
    seenBody=JSON.parse(opts.body)
    return {ok:true,json:async()=>({
     tracks:[{id:1,keyframes:[{t:0,x:0.41,y:0.52,w:0.24,h:0.32,polygon:[[0.29,0.36],[0.53,0.36],[0.53,0.68],[0.29,0.68]]}]}]
    })}
   }
  })
  assert.equal(seenBody.model,'facebook/sam3.1')
  assert.equal(seenBody.mode,'object_multiplex')
  assert.equal(seenBody.prompt,'blue studio jacket')
  assert.ok(seenBody.frames.length>=1)
  assert.equal(tracked.tracker,'sam3.1')
  assert.equal(tracked.keyframes[0].x,0.41)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})

test('A full poll preserves earlier choices and releases its history for the next poll',()=>{
 const state={videos:[{id:'a'},{id:'b'}],ratings:{}}
 const audience=createAudience({getState:()=>state})
 const limit=262_144
 audience.startPoll(['a','b'])
 for(let i=0;i<limit;i++)audience.vote(1,'viewer'+i)
 assert.throws(()=>audience.vote(2,'newcomer'),/poll is full/)
 assert.equal(audience.vote(1,'viewer0').totalVotes,limit)
 for(const i of [0,4095,4096,limit-1])audience.vote(2,'viewer'+i)
 assert.deepEqual(audience.pollView().options.map(o=>o.votes),[limit-4,4])
 assert.equal(audience.rate(5,'newcomer').count,1)
 audience.closePoll()
 audience.startPoll(['a','b'])
 assert.equal(audience.vote(2,'viewer0').totalVotes,1)
 assert.equal(audience.vote(1,'newcomer').totalVotes,2)
})

test('Viewer and recording IDs are separate fields, even when either contains a colon',()=>{
 const state={videos:[{id:'a'},{id:'a:b'}],ratings:{}}
 const audience=createAudience({getState:()=>state})
 audience.rate(5,'b:c','a')
 audience.rate(5,'c','a:b')
 audience.rate(1,'b:c','a')
 assert.deepEqual(state.ratings.a.dist,[1,0,0,0,0])
 assert.deepEqual(state.ratings['a:b'].dist,[0,0,0,0,1])
})

test('A committed rating has a single notification owner, even when delivery fails',()=>{
 const state={videos:[{id:'a',name:'A'}],ratings:{}}
 const events=[]
 const audience=createAudience({
  getState:()=>state,
  onRateSave:id=>events.push('save '+id),
  onRateSaved:id=>{events.push('publish '+id);throw Error('viewer unavailable')},
  onChange:()=>events.push('change')
 })
 assert.throws(()=>audience.rate(4,'viewer'),/viewer unavailable/)
 assert.equal(audience.rate(4,'viewer').count,1)
 assert.equal(state.ratings.a.avg,4)
 assert.deepEqual(events,['save a','publish a'])
})

test('Queued ratings retain the original episode and serialize edits against committed votes',async()=>{
 const state={videos:[{id:'a'},{id:'b'}],ratings:{},clipPosition:1}
 const events=[],gate=Promise.withResolvers()
 const audience=createAudience({
  getState:()=>state,
  commitRating:async(id,rec,apply)=>{
   events.push(['write',id,rec.sum])
   await gate.promise
   apply()
   assert.equal(state.ratings[id],rec)
   assert.deepEqual(events.at(-1),['publish',id,rec.sum])
  },
  onRateSaved:id=>events.push(['publish',id,state.ratings[id].sum])
 })
 const pending=[audience.rate(4,'one'),audience.rate(3,'two'),audience.rate(5,'one'),audience.rate(5,'one')]
 state.clipPosition=2
 pending.push(audience.rate(2,'one'))
 await Promise.resolve()
 assert.deepEqual(state.ratings,{})
 assert.deepEqual(events,[['write','a',4]])
 gate.resolve()
 const results=await Promise.all(pending)
 assert.deepEqual(results.map(r=>[r.videoId,r.sum,r.count]),[['a',4,1],['a',7,2],['a',8,2],['a',8,2],['b',2,1]])
 assert.deepEqual(state.ratings.a,{sum:8,count:2,avg:4,dist:[0,0,1,0,1]})
 assert.equal(events.length,8)
})

test('Failed rating writes can retry and delayed notifications cannot roll back or double count',async()=>{
 const state={videos:[{id:'a'}],ratings:{}}
 let writes=0,late
 const audience=createAudience({
  getState:()=>state,
  commitRating:async(id,rec,apply)=>{
   writes++
   if(writes===1){late=apply;throw Error('disk full')}
   if(writes===3){
    assert.notEqual(rec.dist,state.ratings.a.dist)
    assert.deepEqual(state.ratings.a.dist,[0,0,0,1,0])
    throw Error('write failed')
   }
   apply()
   await new Promise(resolve=>setImmediate(resolve))
  },
  onRateSaved:()=>{
   if(writes===2)throw Error('notification failed')
   return Promise.reject(Error('delivery failed'))
  }
 })
 await assert.rejects(audience.rate(4,'one'),/disk full/)
 assert.deepEqual(state.ratings,{})
 assert.throws(late,/no longer pending/)
 await assert.rejects(audience.rate(4,'one'),/notification failed/)
 assert.equal((await audience.rate(4,'one')).count,1)
 await assert.rejects(audience.rate(1,'one'),/write failed/)
 assert.deepEqual(state.ratings.a,{sum:4,count:1,avg:4,dist:[0,0,0,1,0]})
 await assert.rejects(audience.rate(1,'one'),/delivery failed/)
 assert.equal((await audience.rate(1,'one')).avg,1)
 assert.equal(writes,4)
 assert.deepEqual(state.ratings.a,{sum:1,count:1,avg:1,dist:[1,0,0,0,0]})
})

test('A stalled rating writer bounds pending requests and skips removed episodes on recovery',async()=>{
 const state={videos:[{id:'a'},{id:'b'}],ratings:{}}
 const gate=Promise.withResolvers()
 const audience=createAudience({
  getState:()=>state,
  commitRating:async(id,rec,apply)=>{await gate.promise;apply()}
 })
 const first=audience.rate(5,'one','a')
 const removed=assert.rejects(audience.rate(3,'two','b'),/no longer available/)
 const rest=Array.from({length:30},(_,i)=>audience.rate(2,'fan'+i,'a'))
 assert.throws(()=>audience.rate(2,'overflow','a'),/busy/)
 state.videos.pop()
 gate.resolve()
 await Promise.all([first,removed,...rest])
 assert.equal(state.ratings.b,undefined)
 assert.equal((await audience.rate(2,'overflow','a')).count,32)
})

test('Failed new and edited ratings can be retried and survive a server restart',{timeout:20000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-rating-'))
 const file=path.join(dir,'state.json'),base='http://127.0.0.1:33772/api/'
 const videos=['a','b'].map(id=>({id,name:id,duration:60}))
 fs.writeFileSync(file,JSON.stringify({videos,outputs:[]}))
 let server
 async function stop(){
  if(server?.exitCode===null&&server.kill())await once(server,'exit')
 }
 t.after(async()=>{await stop();fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})})
 async function start(){
  server=spawn(process.execPath,['server.js'],{stdio:['ignore','pipe','inherit'],env:{
   ...process.env,DATA_DIR:dir,BIND:'127.0.0.1',PORT:'33772',SITE_ONLY:'0',PUBLIC_ORIGIN:'',ADMIN_DIGEST:'',
   NO_BROWSER:'1',RESUME_BROADCAST:'0',ALERT_WEBHOOK_URL:'',MEDIA_LIBRARY_DIRS:''
  }})
  await once(server.stdout,'data',{signal:AbortSignal.timeout(5000)})
 }
 const ratings=async()=> (await (await fetch(base+'state')).json()).ratings
 async function vote(videoId,stars,status=200){
  const r=await fetch(base+'public/rate',{method:'POST',headers:{'X-247':'1'},body:JSON.stringify({videoId,stars})})
  assert.equal(r.status,status)
  await r.json()
 }
 await start()
 await vote('b',2)
 const original={b:{sum:2,count:1,avg:2,dist:[0,1,0,0,0]}}
 // Fail publication even when each request uses a unique staging name.
 fs.renameSync(file,file+'.backup')
 fs.mkdirSync(file)
 for(const {id} of videos)await vote(id,4,400)
 assert.deepEqual(await ratings(),original)
 assert.deepEqual(JSON.parse(fs.readFileSync(file+'.backup')).ratings,original)
 assert.ok(!fs.readdirSync(dir).some(name=>name.startsWith('state.json.rating-')))
 fs.rmdirSync(file)
 fs.renameSync(file+'.backup',file)
 for(const {id} of videos)await vote(id,4)
 const expected={sum:4,count:1,avg:4,dist:[0,0,0,1,0]}
 assert.deepEqual(await ratings(),{a:expected,b:expected})
 await stop()
 await start()
 assert.deepEqual(await ratings(),{a:expected,b:expected})
})

test('Dashboard library deltas reconstruct missed edits and recover after a failed save',{timeout:20000},async t=>{
 const {runInNewContext}=await import('node:vm')
 const {createHash}=await import('node:crypto')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-deltas-'))
 const base='http://127.0.0.1:33771'
 const digest=createHash('sha256').update('clip').digest('hex')
 const videos=['a','b','c'].map(id=>({id,name:id,duration:30,size:4,digest}))
 for(const v of videos)fs.writeFileSync(path.join(dir,v.id+'.mp4'),'clip')
 fs.writeFileSync(path.join(dir,'state.json'),JSON.stringify({videos,outputs:[]}))
 const server=spawn(process.execPath,['server.js'],{stdio:['ignore','pipe','inherit'],env:{
  ...process.env,DATA_DIR:dir,BIND:'127.0.0.1',PORT:'33771',SITE_ONLY:'0',PUBLIC_ORIGIN:'',ADMIN_DIGEST:'',
  NO_BROWSER:'1',RESUME_BROADCAST:'0',ALERT_WEBHOOK_URL:'',MEDIA_LIBRARY_DIRS:''
 }})
 t.after(async()=>{
  if(server.kill())await once(server,'exit')
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})
 })
 await once(server.stdout,'data',{signal:AbortSignal.timeout(5000)})
 async function post(route,body,status=200){
  const r=await fetch(base+'/api/'+route,{method:'POST',headers:{'X-247':'1'},body:JSON.stringify(body)})
  assert.equal(r.status,status,route)
  return r.json()
 }
 const state=async revision=>(await fetch(base+'/api/state',{headers:revision?{'X-247-Library':revision}:{}})).json()
 const responses=[]
 const read=runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n;()=>readState(++stateRequest)',{
  fetch:async(url,options)=>{
   assert.equal(url,'/api/state')
   assert.equal(options.headers['X-247-Delta'],'1')
   const r=await fetch(base+url,options)
   responses.push(await r.clone().json())
   return r
  }
 })
 // Compare the actual browser merge with an independent, unversioned read.
 async function poll(){
  responses.length=0
  const merged=await read(),full=await state()
  assert.equal(responses.length,1,'a valid update should not trigger a second fetch')
  const wire=responses[0]
  assert.doesNotMatch(JSON.stringify(wire),/"digest"/)
  for(const key of ['videos','ratings','cues','review','outputs','settings','qualityPolicy','rotator','amazonStorefronts'])
   assert.deepEqual(structuredClone(merged[key]),full[key],key)
  assert.deepEqual(structuredClone(merged.epg.blocks),full.epg.blocks)
  if(wire.libraryDelta)for(const key of ['videos','ratings','cues'])assert.ok(!(key in wire))
  return wire
 }
 const initial=await poll(),legacy=await state('initial')
 assert.equal(initial.videos.length,3)
 assert.deepEqual(legacy.videos,initial.videos)
 assert.equal((await state(legacy.libraryRevision)).videos,undefined)
 // The existing delta protocol sends configuration on every read. Only
 // clients that acknowledge the current state revision can reuse it.
 const staticKeys=['outputs','settings','qualityPolicy','rotator','amazonStorefronts','epg']
 const readWire=async({libraryRevision,stateRevision})=>(await fetch(base+'/api/state',{headers:{
  'X-247-Delta':'1','X-247-Library':libraryRevision,...stateRevision?{'X-247-State':stateRevision}:{}
 }})).json()
 const oldClient=await readWire({libraryRevision:initial.libraryRevision})
 for(const key of staticKeys)assert.deepEqual(oldClient[key],initial[key],key)
 await post('public/react',{kind:'fire'})
 const same=await poll()
 for(const key of [...staticKeys,'videos','libraryDelta'])assert.ok(!(key in same),key)
 for(const key of ['jobs','events','alerts','serverTime','review','queueChanged','queueEditable','pairedRemotes'])
  assert.ok(key in same,key)
 assert.equal(same.audience.reactions.fire,1)
 assert.equal(same.pausedUpload,false)
 await post('transfer',{action:'begin',name:'test.mp4',size:4,preset:'original'})
 assert.equal((await readWire(initial)).pausedUpload,true)
 await post('transfer',{action:'discard'})
 assert.equal((await readWire(initial)).pausedUpload,false)
 await post('settings',{channelName:'Archive'})
 const channel=await poll()
 assert.equal(channel.settings.channelName,'Archive')
 assert.notEqual(channel.stateRevision,initial.stateRevision)
 assert.equal(channel.libraryRevision,initial.libraryRevision)
 for(const key of ['videos','ratings','cues','libraryDelta'])assert.ok(!(key in channel))
 assert.deepEqual((await state(legacy.libraryRevision)).videos,initial.videos)
 const stale=await readWire(initial)
 for(const key of staticKeys)assert.deepEqual(stale[key],channel[key],key)
 const {slot}=await post('sponsors/slot',{title:'Test sponsor'})
 await post('sponsors/trigger',{slotId:slot.id})
 const active=await readWire(channel)
 assert.equal(active.rotator.slots[0].impressions,1)
 assert.equal(active.activeSponsor.slotId,slot.id)
 await post('sponsors/clear',{})
 const cleared=await readWire(active)
 assert.equal(cleared.stateRevision,active.stateRevision)
 assert.equal(cleared.rotator,undefined)
 assert.equal(cleared.activeSponsor,null)
 assert.equal(cleared.audience.activeCue,null)

 await post('public/rate',{videoId:'b',stars:2})
 await post('public/rate',{videoId:'b',stars:5})
 const rating=(await poll()).libraryDelta
 assert.equal(rating.base,initial.libraryRevision)
 assert.deepEqual(rating.ratings.b,{sum:5,count:1,avg:5,dist:[0,0,0,0,1]})
 assert.deepEqual(rating.videos,[])
 const {cue}=await post('cues',{videoId:'b',title:'Drop',url:'https://example.test/item'})
 assert.equal((await poll()).libraryDelta.cues.b[0].id,cue.id)
 const click=await fetch(base+'/go/'+cue.id+'?region=US',{redirect:'manual'})
 assert.equal(click.status,302)
 const clicked=(await poll()).libraryDelta.cues.b[0]
 assert.equal(clicked.clicks,1)
 assert.equal(clicked.clicksByRegion.US,1)
 await post('cues/delete',{videoId:'b',cueId:cue.id})
 assert.deepEqual((await poll()).libraryDelta.cues.b,[])

 await post('air-date',{id:'a',airDate:'2020-01-01'})
 await post('move',{id:'c',front:true})
 await post('repeat',{id:'a'})
 const edits=(await poll()).libraryDelta
 const copy=edits.order[1].id
 assert.deepEqual(edits.order,[{id:'c',index:0},{id:copy,index:3}])
 assert.deepEqual(edits.videos.map(v=>v.airDate),['2020-01-01','2020-01-01'])
 await post('air-date',{id:'a',airDate:''})
 await post('remove',{id:copy})
 await post('remove',{id:'b',soft:true})
 const removed=(await poll()).libraryDelta
 assert.ok(!('airDate' in removed.videos[0]))
 assert.deepEqual(removed.order,[{id:copy,index:-1},{id:'b',index:-1}])
 await post('restore',{id:'b'})
 assert.deepEqual((await poll()).libraryDelta.order,[{id:'b',index:2}])

 const clip=path.join(dir,'c.mp4')
 fs.writeFileSync(clip,'oops')
 await post('audit',{})
 assert.equal((await poll()).libraryDelta.videos[0].quarantined,true)
 fs.writeFileSync(clip,'clip')
 await post('audit',{})
 const clean=await poll()
 assert.ok(!('quarantined' in clean.libraryDelta.videos[0]))

 // Make the next atomic save fail without touching the saved state.
 const blocker=path.join(dir,'state.json.tmp')
 fs.mkdirSync(blocker)
 await post('air-date',{id:'a',airDate:'2012-05-06'},400)
 fs.rmdirSync(blocker)
 const reset=await poll()
 assert.notEqual(reset.libraryRevision,clean.libraryRevision)
 assert.equal(reset.libraryDelta,undefined)
 assert.equal(reset.videos.find(v=>v.id==='a').airDate,undefined)
 await post('move',{id:'c',down:true})
 assert.deepEqual((await poll()).libraryDelta.order,[{id:'c',index:1}])
})
