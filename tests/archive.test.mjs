import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {spawn,execFileSync} from 'node:child_process'
import {runInNewContext} from 'node:vm'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createAudience} from '../src/audience.mjs'
import {validAirDate,fetchTwitchVods,fetchTwitchAirDate} from '../src/platforms.mjs'
import {importBudget} from '../src/twitch.js'
import {autopilot,defaults,discoverer} from '../src/workflow.mjs'

const archive={id:'123',user_id:'50',type:'archive',viewable:'public',created_at:'2024-02-29T23:59:00Z'}
const flush=()=>new Promise(resolve=>setImmediate(resolve))
const recipe={...defaults,channel:'sample'}
test('browser SDK uses UTF-8 Basic auth and does not grant import rights by default',async()=>{
 const source=fs.readFileSync('sdk/client.mjs','utf8').replace('export function createClient','function createClient')
 const create=runInNewContext(source+'\ncreateClient',{btoa,TextEncoder})
 const requests=[]
 const basicAuth='fixture:é'
 const api=create({basicAuth,fetchImpl:async(url,opts)=>{
  assert.equal(opts.headers.Authorization,'Basic '+Buffer.from(basicAuth).toString('base64'))
  requests.push(JSON.parse(opts.body))
  return {ok:true,json:async()=>({ok:true})}
 }})
 const url='https://www.twitch.tv/videos/123'
 await api.importTwitchVod(url)
 await api.importTwitchVod(url,true,'2024-02-29')
 assert.equal(requests[0].authorized,undefined)
 assert.deepEqual(requests[1],{url,authorized:true,airDate:'2024-02-29'})
})

test('Python SDK allows time for media work and respects explicit timeouts',()=>{
 execFileSync('python3',['-B','-c',`
from sdk.client import Client247
from unittest.mock import patch
with patch('urllib.request.urlopen') as send:
    send.return_value.__enter__.return_value.read.return_value = b'{}'
    c = Client247()
    c.analyze_clip('clip')
    c.preview_trim('clip', 0, 90)
    c.save_trim('clip', 0, 90, 'preview')
    c.set_air_date('clip', '')
    Client247(timeout=30).save_trim('clip', 0, 90, 'preview')
    assert [call.kwargs['timeout'] for call in send.call_args_list] == [630, 120, 3900, 15, 30]
`])
})

function helix(...data){
 const replies=[{access_token:'secret',expires_in:3600},...data.map(data=>({data}))]
 return async(url,options)=>{
  assert.equal(options.redirect,'error')
  assert.ok(!url.includes('secret'))
  return {ok:true,json:async()=>replies.shift()}
 }
}

test('VOD import uses the smaller of the configured cap and available disk with a reserve',()=>{
 assert.equal(importBudget(500e9),100e9)
 assert.equal(importBudget(32e9),31e9)
 assert.equal(importBudget(39e9,10e9),10e9)
 assert.equal(importBudget(200e9,300e9),100e9)
 for(const free of [null,NaN,0,9e8])assert.equal(importBudget(free),0)
})

test('Twitch discovery and manual selection share UTC dates without inferring missing dates',async()=>{
 const user={id:'50',login:'sample'}
 const discover=discoverer('app','secret',helix([user],[{}],[user],[],[archive]))
 assert.deepEqual(await discover('sample',false,true),{live:true})
 assert.deepEqual(await discover('sample',false,true),{id:'123',airDate:'2024-02-29'})
 const items=[{...archive,url:'https://example.org/bad'}, {...archive,id:'124',user_id:'51'}, {...archive,id:'125',viewable:'private'}]
 const picker=await fetchTwitchVods('@sample','app','secret',helix([user],items))
 assert.equal(picker.videos.length,1)
 assert.equal(picker.videos[0].url,'https://www.twitch.tv/videos/123')
 assert.equal(picker.videos[0].airDate,'2024-02-29')
 const lookup=v=>fetchTwitchAirDate('123','app','secret',helix([v]))
 assert.equal(await lookup(archive),'2024-02-29')
 for(const changes of [{type:'highlight'},{id:'124'},{viewable:'private'},{created_at:'2024-02-31T00:00:00Z'},{created_at:undefined}]){
  assert.equal(await lookup({...archive,...changes}),'')
 }
 for(const date of ['2024-02-31','2023-02-29','2999-01-01','2024-01-01Z',null,12])assert.equal(validAirDate(date),false)
})

test('automatic import carries a larger consented cap, preserves interrupted IDs, and supports manual recovery',async()=>{
 let now=Date.UTC(2025,0,1),free=10e9,busy=false
 const calls=[]
 const state={videos:[],outputs:[]}
 const make=()=>autopilot({
  state,save(){},note(){},clock:()=>now,inspect:()=>({ready:true,free,busy}),
  discover:async()=>({id:'123',airDate:'2024-02-29'}),
  ingest:async(...args)=>{calls.push(args);return {reason:'Twitch import cancelled.'}}
 })
 const tick=async p=>{now+=900001;p.tick();await flush()}
 const pilot=make()
 pilot.configure({action:'arm',recipe,authorized:true})
 await flush()
 assert.match(pilot.view().poll,/11 GB/)
 assert.equal(calls.length,0)
 free=60e9;busy=true
 await tick(pilot)
 assert.match(pilot.view().poll,/Waiting/)
 assert.equal(calls.length,0)
 busy=false
 await tick(pilot)
 assert.deepEqual(calls,[['123',100e9,'2024-02-29']])
 assert.deepEqual(pilot.view().archive,{id:'123',airDate:'2024-02-29',reason:'Twitch import cancelled.'})
 const restored=make()
 await tick(restored)
 assert.equal(calls.length,1)
 assert.equal(restored.view().archive.id,'123')
 state.videos.push({twitchId:'123'})
 assert.equal(restored.view().archive,null)
})

test('a workflow armed before the limit increase does not silently expand its allowance',async()=>{
 const state={videos:[],outputs:[],pilot:{enabled:true,recipe}}
 let limit
 const p=autopilot({state,save(){},note(){},clock:()=>0,inspect:()=>({ready:true,free:200e9}),
  discover:async()=>'42',ingest:async(id,cap)=>{limit=cap;state.videos.push({twitchId:id,duration:20})}})
 p.tick();await flush()
 assert.equal(limit,10e9)
 assert.equal(p.view().archive,null)
 assert.equal(p.view().poll,'Archive added')
 p.pause()
 assert.equal(p.configure({action:'arm',recipe,authorized:true}).archiveLimit,100e9)
 await flush()
 assert.equal(p.view().poll,'Already in library')
})

test('guide, cues, default ratings and EPG follow the committed recording without exposing the live backup',()=>{
 const first={id:'1',name:'A',duration:45},second={id:'2',name:'B',duration:60,airDate:'2024-02-29'}
 const s={videos:[first,second],playout:[second,first],ratings:{},mode:'broadcast',source:'playlist',
  cues:{'2':[{type:'chapter',title:'Intro',at:0}]},remainingMs:18000,estimated:true,
  mainChannelUrl:'https://twitch.tv/sample?token=PRIVATE#frag',pilot:{recipe:{channel:'PRIVATE'}}}
 const viewer=createAudience({getState:()=>s})
 const g=viewer.guide()
 assert.equal(g.mainChannelUrl,'https://twitch.tv/sample')
 assert.doesNotMatch(JSON.stringify(g),/PRIVATE/)
 assert.equal(g.nowPlaying.airDate,'2024-02-29')
 assert.equal(g.nowPlaying.chapters[0].title,'Intro')
 assert.equal(g.nowPlaying.estimated,true)
 assert.equal(g.nowPlaying.elapsedSec,42)
 assert.equal(g.upNext[0].id,'1')
 assert.equal(viewer.rate(5,'test').videoId,'2')
 const [a,b]=viewer.epg().slots
 assert.deepEqual([a.videoId,a.durationSec,b.videoId],['2',18,'1'])
 s.source='live'
 s.mainChannelUrl='https://name:PRIVATE@example.org/'
 assert.equal(viewer.guide().mainChannelUrl,'')
 assert.equal(viewer.guide().nowPlaying,null)
 assert.throws(()=>viewer.rate(3,'test'),/No episode/)
 assert.equal(viewer.epg().slots.length,0)
 s.source='playlist';s.playout=[]
 assert.equal(viewer.guide().nowPlaying,null)
 s.mode='idle';delete s.playout
 assert.equal(viewer.guide().nowPlaying.id,'1')
 assert.equal(viewer.guide().nowPlaying.airDate,undefined)
 assert.equal(viewer.epg().slots[0].live,false)
})

test('watch and OBS refresh replaced captions on the same recording even if the count is unchanged',async()=>{
 const clip={id:'a',duration:30,hasCaptions:true,captionCount:1}
 const viewer=createAudience({getState:()=>({videos:[clip]})})
 const now=()=>viewer.guide().nowPlaying
 const node=()=>({children:[],append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items},
  addEventListener(){},setAttribute(){}})
 const dom={},$=id=>dom[id]??=node()
 const pending=[]
 const source=fs.readFileSync('public/watch.js','utf8')
 const ensure=runInNewContext(source.slice(source.indexOf('let loadedCaptionVid='),source.indexOf('function sampleHotspot('))+'\nensureCaptions',{
  $,document:{createElement:node,createTextNode:text=>text},ico:node,fmtSec:String,ccEnabled:true,performance:{now:()=>0},
  fetch:()=>new Promise(resolve=>pending.push(text=>resolve({ok:true,json:()=>({cues:[{startSec:0,endSec:10,text}]})})))
 })
 const first=ensure(now())
 pending.shift()('Original')
 await first
 const live=()=>$('ccLiveBar').children.at(-1)
 const transcript=()=>$('txList').children[0]?.children[1].textContent
 assert.equal(live(),'Original')
 assert.equal(transcript(),'Original')
 await ensure(now())
 assert.equal(pending.length,0)
 clip.captionRevision='second'
 const slow=ensure(now())
 assert.equal(live(),undefined)
 assert.equal(transcript(),undefined)
 clip.captionRevision='third'
 const fresh=ensure(now())
 pending.pop()('Correction')
 await fresh
 pending.shift()('Outdated')
 await slow
 assert.equal(live(),'Correction')
 assert.equal(transcript(),'Correction')
})

test('air date is optional, validated and editable from the private dashboard',{timeout:20000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-air-date-'))
 const file=path.join(dir,'state.json')
 fs.writeFileSync(file,JSON.stringify({videos:[{id:'clip',name:'Episode',duration:60}],outputs:[]}))
 const env={...process.env,PORT:'33296',BIND:'127.0.0.1',DATA_DIR:dir,OPEN_247:'0',SITE_ONLY:'0',ADMIN_DIGEST:'',PUBLIC_ORIGIN:'',TWITCH_CLIENT_ID:'',TWITCH_CLIENT_SECRET:'',ALERT_WEBHOOK_URL:''}
 const server=spawn(process.execPath,['server.js'],{env,stdio:['ignore','pipe','inherit']})
 t.after(async()=>{
  if(server.exitCode===null&&server.signalCode===null){const exited=once(server,'exit');server.kill();await exited}
  fs.rmSync(dir,{recursive:true,force:true})
 })
 await once(server.stdout,'data')
 const api='http://127.0.0.1:33296/api/'
 const setDate=(airDate,id='clip')=>fetch(api+'air-date',{method:'POST',headers:{'x-247':'1'},body:JSON.stringify({airDate,id})})
 const getDate=async()=>(await (await fetch(api+'public/guide')).json()).nowPlaying.airDate
 assert.equal((await setDate('2024-02-30')).status,400)
 assert.equal((await setDate('2024-01-01','missing')).status,400)
 assert.equal((await setDate('2024-02-29')).status,200)
 assert.equal(JSON.parse(fs.readFileSync(file)).videos[0].airDate,'2024-02-29')
 assert.equal(await getDate(),'2024-02-29')
 assert.equal((await setDate('')).status,200)
 assert.equal(await getDate(),undefined)
})
