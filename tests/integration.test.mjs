import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fork,spawn,execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {createConnection} from 'node:net'
import {setTimeout as pause} from 'node:timers/promises'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import {libraryChanges} from '../src/library.mjs'
import {packDemo,inspectDemo} from '../public/demo-project.js'

test('demo projects preserve order and timing and reject damaged or unsafe metadata',async()=>{
 const videos=[new File(['first'],'Movie.mp4'),new File(['second'],'Movie.mp4')]
 const settings={index:1,seconds:12.25,loop:false,destinations:['YouTube']}
 const project=packDemo(videos,{...settings,streamKey:'excluded'})
 assert.deepEqual(await inspectDemo(project),{...settings,clips:[{name:'Movie.mp4',size:5},{name:'Movie.mp4',size:6}]})
 assert.ok((await project.text()).endsWith('firstsecond'))
 assert.ok(!(await project.text()).includes('excluded'))
 for(const broken of [project.slice(0,-1),new Blob([project,'extra']),new Blob([new Uint8Array(5).fill(255)])]){
  await assert.rejects(inspectDemo(broken),/complete/)
 }
 for(const bad of [{index:2},{seconds:-1},{loop:'yes'},{destinations:['other']}]){
  assert.throws(()=>packDemo(videos,{...settings,...bad}),/complete/)
 }
 assert.throws(()=>packDemo([videos[0],new File(['a'],'../movie.mp4')],settings),/complete/)
})
// Some FFmpeg builds reject the RTMP listener's default negative TCP timeout.
const listen=['-listen','1','-timeout','30']

test('Studio and Channel search preserve absolute order and duration for short loops',()=>{
 const {studioDuration,studioPlaylist}=vm.runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n;({studioDuration,studioPlaylist})')
 assert.equal(studioDuration(52.9),'00:53')
 assert.equal(studioDuration(3599.8),'1:00:00')
 assert.equal(studioDuration(90061),'25:01:01')
 const videos=Array.from({length:1203},(_,id)=>({id:String(id),name:id===1111||id===17?'Alder Lake':'Sample'}))
 assert.equal(studioPlaylist(videos,' ').items,videos)
 const result=studioPlaylist(videos,'  LAKE ')
 assert.deepEqual(result.items,[videos[17],videos[1111]])
 assert.equal(result.positions.get('1111'),1111)
 assert.equal(studioPlaylist(videos,'missing').items.length,0)
})

test('Studio distinguishes local progress from stalled or unconfirmed delivery',()=>{
 const status=vm.runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n;studioStatus')
 const fresh={status:'running',updated:9950}
 const inspect=(...jobs)=>status({jobs,tools:true,serverTime:10000,outputs:jobs,videos:[]})
 assert.equal(inspect(fresh,fresh).tone,'active')
 assert.equal(inspect(fresh,{status:'starting'}).tone,'idle')
 assert.equal(inspect({...fresh,updated:1000}).label,'Waiting for signal')
 assert.equal(inspect(fresh,{status:'failed'}).label,'Check outputs')
 assert.equal(inspect({...fresh,delivery:'unconfirmed'}).tone,'warn')
 assert.equal(inspect({...fresh,needsCheck:true}).tone,'warn')
 assert.equal(inspect({status:'failed'}).label,'Playout failed')
})

test('Studio controls distinguish queue staging, preparation, schedules and unusable files',()=>{
 const locks=vm.runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n;studioLocks')
 const ready={videos:[{duration:12}],jobs:[],tools:true,armed:false}
 assert.equal(locks(ready,false).manual,true)
 for(const state of [{armed:true},{importing:{}},{jobs:[{}]}]){
  const result=locks({...ready,...state},false)
  assert.ok(result.locked&&result.reason&&!result.manual)
 }
 for(const state of [{videos:[]},{tools:false},{videos:[{quarantined:true}]}])assert.equal(locks({...ready,...state},false).manual,false)
 assert.equal(locks({...ready,jobs:[{}]},false).queueLocked,false)
 assert.equal(locks({...ready,relay:{pending:{}}},false).queueLocked,true)
 assert.equal(locks(ready,true).queueLocked,true)
 const html=fs.readFileSync('public/dashboard.html','utf8')
 const quality=html.match(/<select id="quality">([\s\S]*?)<\/select>/)[1]
 assert.deepEqual([...quality.matchAll(/value="(.*?)"/g)].map(m=>m[1]),['original','auto','1080','720'])
})

test('A changed or disconnected dashboard cannot submit an open broadcast review',async()=>{
 const launch=fs.readFileSync('public/launch.js','utf8'),dashboard=fs.readFileSync('public/dashboard.js','utf8')
 const nodes=new Map(),calls=[]
 const $=key=>{
  if(!nodes.has(key))nodes.set(key,{showModal(){this.open=true},close(){this.open=false},replaceChildren(){}})
  return nodes.get(key)
 }
 const context={$,document:{createElement:()=>({}),body:{classList:{contains:()=>true}}},action:async(path,{review})=>calls.push([path,review])}
 const {reviewStart,expireReview}=vm.runInNewContext(launch.slice(launch.indexOf('function reviewStart('),launch.indexOf('const alertButton='))+
  dashboard.slice(dashboard.indexOf('function expireReview('),dashboard.indexOf('async function refreshState('))+'\n;({reviewStart,expireReview})',context)
 const s={review:'old',videos:[{name:'Clip'}],outputs:[{name:'Screen'}]}
 reviewStart(s)
 expireReview('Connection lost.')
 assert.equal($('#confirmStart').disabled,true)
 await $('#confirmStart').onclick()
 assert.equal(calls.length,0)
 reviewStart({...s,review:'fresh'})
 await $('#confirmStart').onclick()
 assert.deepEqual(calls,[['start','fresh']])
})

test('channel preview follows the committed programme and clears on stale progress, live input or lost contact',()=>{
 const program=vm.runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n;channelProgram')
 const s={videos:[{id:'draft'}],jobs:[],mode:'idle',serverTime:10000,audience:{nowPlaying:{id:'committed'}}}
 assert.equal(program(s,true).file.id,'draft')
 s.mode='test'
 const job={status:'running',updated:9500}
 s.jobs.push(job)
 assert.equal(program(s,true).phase,'Private test')
 assert.equal(program(s,true).file.id,'committed')
 assert.equal(program(s,false).phase,'Disconnected')
 assert.equal(program(s,false).file,null)
 for(const updated of [5000,10001,0]){
  job.updated=updated
  assert.equal(program(s,true).phase,'Needs attention')
  assert.equal(program(s,true).file,null)
 }
 job.updated=9990
 s.audience.liveSource=true
 assert.equal(program(s,true).file,null)
 s.mode='broadcast'
 assert.equal(program(s,true).phase,'Sending')
 s.jobs.push({status:'starting'})
 assert.equal(program(s,true).phase,'Starting outputs')
 job.delivery='unconfirmed'
 assert.equal(program(s,true).phase,'Needs attention')
 assert.equal(program(s,true).sending,1)
})

test('Channel keeps receiver warnings through rechecks and reconnection while sending continues',()=>{
 const program=vm.runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n;channelProgram')
 const job={status:'running',updated:9990,autoCheck:true,issues:[],delivery:'checking'}
 const s={videos:[],jobs:[job],mode:'broadcast',serverTime:10000}
 function expectPhase(phase){
  const result=program(s,true)
  assert.equal(result.phase,phase)
  assert.equal(result.sending,1)
 }
 expectPhase('Sending')
 job.delivery='unconfirmed'
 recordCheck(job,false)
 expectPhase('Needs attention')
 job.delivery='checking'
 expectPhase('Needs attention')
 job.delivery='confirmed'
 recordCheck(job,true)
 expectPhase('Sending')
 job.delivery='unchecked'
 job.awaitingReceiver=true
 expectPhase('Needs attention')
 job.delivery='checking'
 expectPhase('Needs attention')
 job.delivery='confirmed'
 recordCheck(job,true)
 expectPhase('Sending')
})

test('Slow dashboard and phone reads make progress during a burst and queue only one fresh follow-up',async()=>{
 const coalesce=vm.runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n;coalesceRefresh')
 const pending=[]
 let active=0,peak=0
 const refresh=coalesce(async()=>{
  const request=Promise.withResolvers()
  pending.push(request)
  peak=Math.max(peak,++active)
  try{return await request.promise}finally{active--}
 })
 const first=refresh()
 for(let i=0;i<100;i++)assert.notEqual(refresh(),first)
 const afterMove=refresh()
 assert.equal(pending.length,1)
 pending[0].resolve('before')
 assert.equal(await first,'before')
 await pause(0)
 assert.equal(pending.length,2)
 const nextBurst=Array.from({length:100},refresh)
 pending[1].resolve('after')
 assert.equal(await afterMove,'after')
 await pause(0)
 assert.equal(pending.length,3)
 const recovery=refresh()
 pending[2].reject(Error('timed out'))
 await assert.rejects(Promise.all(nextBurst),/timed out/)
 await pause(0)
 assert.equal(pending.length,4)
 pending[3].resolve('recovered')
 assert.equal(await recovery,'recovered')
 assert.equal(peak,1)
})

test('Large playlists keep controls bounded across scrolling, offscreen edits and list shrinkage',()=>{
 const listeners=new Map()
 let next
 function element(){
  return {
   style:{},children:[],attrs:{},scrollTop:0,clientHeight:500,scrollHeight:800000,
   setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k]},
   addEventListener(k,v){listeners.set(k,v)},removeEventListener(k){listeners.delete(k)},
   append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node)}},
   replaceChildren(){this.children=[]},
   insertBefore(node,before){node.parent=this;this.children.splice(this.children.indexOf(before),0,node)},
   remove(){this.parent.children.splice(this.parent.children.indexOf(this),1)},
   replaceWith(node){node.parent=this.parent;this.parent.children[this.parent.children.indexOf(this)]=node},
   getBoundingClientRect(){return {top:0}}
  }
 }
 const list=element()
 const update=vm.runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n;playlistRows(list)',{
  list,document:{createElement:element},requestAnimationFrame(task){next=task;return 1}
 })
 const videos=Array.from({length:10000},(_,i)=>({id:String(i)}))
 const draw=(v,i)=>Object.assign(element(),{id:v.id,title:v.title,index:i})
 const rows=()=>list.children.flatMap(block=>block.children)
 const jump=y=>{list.scrollTop=y;listeners.get('scroll')();next()}
 update(videos,draw)
 assert.equal(rows()[0].id,'0')
 assert.equal(rows()[0].attrs['aria-setsize'],10000)
 const first=rows()[0]
 const changed=videos.with(9999,{id:'9999',title:'updated'})
 update(changed,draw,{videos:[changed.at(-1)],cues:{},ratings:{}})
 assert.equal(rows()[0],first)
 for(const y of [400000,398720,396160,0,799500]){
  jump(y)
  const mounted=rows()
  assert.ok(mounted.length<=48)
  assert.ok(mounted.some(r=>r.index===Math.floor(y/80)))
  assert.ok(mounted.every((r,i)=>r.index===mounted[0].index+i))
 }
 assert.equal(rows().at(-1).title,'updated')
 assert.equal(rows().at(-1).attrs['aria-posinset'],10000)
 update(videos.slice(0,3),draw)
 assert.deepEqual(list.children.map(r=>r.id),['0','1','2'])
 assert.equal(listeners.size,0)
 assert.equal(list.style.maxHeight,'')
})

test('Storage display refreshes off the polling path and discards late transfer samples',async()=>{
 const server=fs.readFileSync('server.js','utf8')
 let clock=0,reads=0,free=100,paused=false,slow=false
 const pending=[]
 const context={performance:{now:()=>clock},dir:'test',busy:false,storageCache:{},setTimeout,clearTimeout,
  fs:{promises:{access:async()=>{if(!paused)throw Error('missing')},
   statfs:async()=>{reads++;return slow?new Promise(resolve=>pending.push(resolve)):{bavail:free,bsize:1}}}}}
 const display=vm.runInNewContext(server.slice(server.indexOf('function storageStatus('),server.indexOf('function libraryLabels('))+'\n;storageStatus',context)
 assert.equal((await display(false)).freeBytes,100)
 clock=1500
 slow=true
 assert.equal(display(true).freeBytes,100)
 assert.equal(display(true).freeBytes,100)
 assert.equal(reads,2)
 assert.equal(pending.length,1)
 pending.shift()({bavail:30,bsize:3})
 await pause(0)
 assert.equal(display(true).freeBytes,90)
 clock=3000
 assert.equal(display(true).freeBytes,90)
 context.storageCache={}
 paused=true
 slow=false
 free=80
 assert.equal((await display(true)).pausedUpload,true)
 pending.shift()({bavail:100,bsize:1})
 await pause(0)
 assert.equal(display(true).freeBytes,80)
 clock=5100
 free=70
 assert.equal((await display(true)).freeBytes,70)
 free=60
 assert.equal((await display(false)).freeBytes,60)
 // A stuck OS request cannot queue a new probe per cold tab or poll.
 context.storageCache={}
 slow=true
 const probes=await Promise.all(Array.from({length:100},()=>display(true)))
 assert.ok(probes.every(p=>p.freeBytes===null))
 assert.equal((await display(true)).freeBytes,null)
 assert.equal(pending.length,1)
 pending.shift()({bavail:50,bsize:1})
 await pause(0)
 assert.equal(display(true).freeBytes,50)
})

test('Versioned settings reuse only complete matches and never mask new live status',async()=>{
 const config={outputs:[],rotator:{},epg:{blocks:[]},amazonStorefronts:[],qualityPolicy:[],settings:{channelName:'A'}}
 const first={libraryRevision:'a',videos:[],ratings:{},cues:{},stateRevision:'1',review:'old',...config}
 const updates=[first,{libraryRevision:'a',stateRevision:'1',review:'new',jobs:[{}]},
  {libraryRevision:'a',stateRevision:'2',settings:{channelName:'partial'}},
  {...first,stateRevision:'2',settings:{channelName:'B'}},
  {libraryRevision:'a',stateRevision:'2',settings:{channelName:'mixed'}},first]
 const sent=[]
 const read=vm.runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n;()=>readState(++stateRequest)',{
  fetch:async(url,{headers})=>{
   sent.push([headers['X-247-Library'],headers['X-247-State']])
   return {ok:true,json:async()=>updates.shift()}
  }
 })
 await read()
 const fresh=await read()
 assert.equal(fresh.settings,config.settings)
 assert.equal(fresh.review,'new')
 assert.equal(fresh.jobs.length,1)
 assert.equal((await read()).settings.channelName,'B')
 assert.equal((await read()).settings.channelName,'A')
 assert.deepEqual(sent,[['initial',undefined],['a','1'],['a','1'],['initial',undefined],['a','2'],['initial',undefined]])
})

test('Phone queue upgrades from full snapshots and replaces only rows affected by edits',()=>{
 const source=fs.readFileSync('public/remote.js','utf8')
 const list={children:[],replaceChildren(){this.children=[]},append(row){this.children.push(row)}}
 const render=vm.runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n'+source.slice(source.indexOf('let lastQueue,'),source.indexOf('function renderDrops('))+'\n;renderQueue',{
  $:()=>list,
  queueRow:(v,i,current,editable,cues,rating)=>({id:v.id,cues,rating,editable,replaceWith(row){list.children[i]=row}})
 })
 const videos=[{id:'a'},{id:'b'},{id:'c'}]
 render({videos},false,false)
 render({videos,libraryRevision:'first'},false,false)
 const [a,b,c]=list.children
 const ratings={b:{avg:5}},cues={b:[{id:'drop'}]}
 const libraryDelta={base:'first',videos:[],order:[],ratings,cues}
 const edited={videos,libraryRevision:'second',libraryDelta,ratings,cues}
 render(edited,false,false)
 assert.equal(list.children[0],a)
 assert.notEqual(list.children[1],b)
 assert.equal(list.children[1].rating.avg,5)
 assert.equal(list.children[1].cues,1)
 assert.equal(list.children[2],c)
 render(edited,true,true)
 assert.equal(list.children[0].editable,true)
 render({...edited,libraryRevision:'third',videos:[videos[2],videos[0],videos[1]],
  libraryDelta:{...libraryDelta,base:'second',order:[{id:'c',index:0}]}},true,true)
 assert.deepEqual(list.children.map(row=>row.id),['c','a','b'])
})

test('Incremental reads coalesce edits, bound retained history and recover from a mismatched patch',async()=>{
 const state={videos:[{id:'a',digest:'private'},{id:'b'}],ratings:{},cues:{}}
 const journal=libraryChanges(state)
 const first=journal.revision
 const full=journal.snapshot()
 assert.deepEqual(full.videos,[{id:'a'},{id:'b'}])
 state.videos[0].airDate='2024-12-01'
 journal.record({videos:[state.videos[0]]})
 state.ratings.a={avg:4,count:1}
 journal.record({rating:'a'})
 state.ratings.a={avg:3,count:2}
 journal.record({rating:'a'})
 state.cues.b=[]
 journal.record({cues:'b'})
 const patch=journal.snapshot(first)
 assert.equal(patch.libraryDelta.videos.length,1)
 assert.equal(patch.libraryDelta.videos[0].digest,undefined)
 assert.deepEqual(Object.keys(patch.libraryDelta.ratings),['a'])
 assert.equal(patch.libraryDelta.ratings.a.avg,3)
 assert.deepEqual(patch.libraryDelta.cues.b,[])
 const calls=[],responses=[
  {...full,libraryRevision:first},
  {...patch,libraryRevision:journal.revision},
  {...patch,libraryRevision:'wrong-base'},
  {...journal.snapshot(),libraryRevision:'restarted'},
  {libraryRevision:'invalid',libraryDelta:{...patch.libraryDelta,base:'restarted',ratings:{a:{}}}},
  {...journal.snapshot(),libraryRevision:'recovered'}
 ]
 const read=vm.runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n;()=>readState(++stateRequest)',{
  fetch:async(url,{headers})=>{
   calls.push(headers['X-247-Library'])
   assert.equal(headers['X-247-Delta'],'1')
   return {ok:true,json:async()=>responses.shift()}
  }
 })
 await read()
 const updated=await read()
 assert.equal(updated.videos[0].airDate,'2024-12-01')
 assert.equal((await read()).libraryRevision,'restarted')
 assert.equal((await read()).libraryRevision,'recovered')
 assert.deepEqual(calls,['initial',first,journal.revision,'initial','restarted','initial'])
 for(let i=0;i<130;i++)journal.record({rating:'a'})
 assert.deepEqual(journal.snapshot(first),journal.snapshot())
 assert.deepEqual(journal.snapshot(journal.revision),{})
})

test('Dashboard polling only reuses matching library fields, even after a restart or delayed reply',async()=>{
 const calls=[],responses=[]
 const read=vm.runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n;()=>readState(++stateRequest)',{
  fetch:async(url,{headers})=>{
   assert.equal(url,'/api/state')
   calls.push(headers['X-247-Library'])
   const data=responses.shift()
   return {ok:true,json:()=>data}
  }
 })
 const full={libraryRevision:'A',videos:[{id:'old'}],ratings:{},cues:{},jobs:[{}],review:'first'}
 responses.push(full,{libraryRevision:'A',review:'fresh',jobs:[]})
 await read()
 assert.deepEqual(await read(),{...full,review:'fresh',jobs:[]})
 const slow=Promise.withResolvers()
 const next={...full,libraryRevision:'B',videos:[{id:'new'}]}
 responses.push(slow.promise,next)
 const pending=read()
 await Promise.resolve()
 await read()
 slow.resolve(full)
 assert.equal(await pending,undefined)
 responses.push({libraryRevision:'C'},full,{videos:[]})
 assert.deepEqual(await read(),full)
 assert.deepEqual(await read(),{videos:[]})
 assert.deepEqual(calls,['initial','A','A','A','B','initial','A'])
})

test('Stop interrupts a large Autopilot start before it can replace the queue or publish',{timeout:15000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-start-'))
 const videos=Array.from({length:10000},(_,i)=>({id:'clip'+(i%2),size:1,duration:4,profile:'640/360/25/1/1/12800/48000/2'}))
 for(const id of ['clip0','clip1'])fs.writeFileSync(path.join(dir,id+'.mp4'),'x')
 fs.writeFileSync(path.join(dir,'state.json'),JSON.stringify({videos,outputs:[]}))
 fs.writeFileSync(path.join(dir,'queue.txt'),'previous')
 const server=fork('tests/support/hold-start.mjs',[],{silent:true,env:{PATH:process.env.PATH,
  SystemRoot:process.env.SystemRoot,TEMP:dir,TMP:dir,DATA_DIR:dir,BIND:'127.0.0.1',PORT:'33289'}})
 t.after(async()=>{
  if(server.kill())await once(server,'exit')
  fs.rmSync(dir,{recursive:true,force:true})
 })
 await once(server.stdout,'data')
 const api=async(route,body)=>{
  const res=await fetch('http://127.0.0.1:33289/api/'+route,body&&{method:'POST',headers:{'X-247':'1'},body:JSON.stringify(body)})
  const result=await res.json()
  assert.ok(res.ok,JSON.stringify(result))
  return result
 }
 const checking=once(server,'message')
 const recipe={...(await import('../src/workflow.mjs')).defaults,continuous:true}
 const arm=api('workflow',{action:'arm',recipe})
 await Promise.race([checking,arm.then(()=>assert.fail('Arm returned before checking the queue'))])
 assert.equal((await api('workflow')).status,'Checking recordings')
 await api('stop',{})
 server.send('release')
 assert.equal((await arm).enabled,false)
 assert.equal(fs.readFileSync(path.join(dir,'queue.txt'),'utf8'),'previous')
 assert.equal((await api('state')).jobs.length,0)
})

test('Queue staging handles Stop, a replaced final recording and a switch falling due during restart',{timeout:35000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-stage-'))
 let server
 t.after(async()=>{
  if(server?.kill())await once(server,'exit')
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:8,retryDelay:150})
 })
 const file=id=>path.join(dir,id+'.mp4')
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=s=320x180:r=30','-f','lavfi','-i','anullsrc=r=48000:cl=stereo',
  '-t','6','-c:v','libx264','-preset','ultrafast','-g','30','-c:a','aac',file('clip0')])
 const videos=['clip0','clip1','clip2'].map(id=>{
  if(id!=='clip0')fs.copyFileSync(file('clip0'),file(id))
  return {id,name:id,size:fs.statSync(file(id)).size,duration:6,frames:180,profile:'320/180/30/1/1/15360/48000/2'}
 })
 fs.writeFileSync(path.join(dir,'state.json'),JSON.stringify({videos,outputs:[]}))
 const launch=()=>fork('tests/support/hold-start.mjs',[],{silent:true,env:{PATH:process.env.PATH,
  SystemRoot:process.env.SystemRoot,TEMP:dir,TMP:dir,DATA_DIR:dir,BIND:'127.0.0.1',PORT:'33689',READ_AHEAD:'0'}})
 server=launch()
 await once(server.stdout,'data')
 const api=async(route='state',body)=>{
  const res=await fetch('http://127.0.0.1:33689/api/'+route,body&&{method:'POST',headers:{'X-247':'1'},body:JSON.stringify(body)})
  const result=await res.json()
  assert.ok(res.ok,JSON.stringify(result))
  return result
 }
 const wait=async fn=>{
  for(let i=0;i<100;i++){const s=await api();if(fn(s))return s;await pause(80)}
  assert.fail('Expected playlist transition')
 }
 const draft=async id=>{
  await api('start',{test:true})
  await wait(s=>s.relay?.backup==='ready')
  await api('move',{id,front:true})
  return (await api()).review
 }
 const queue=()=>fs.readFileSync(path.join(dir,'queue.txt'),'utf8')
 const checking=once(server,'message')
 const review=await draft('clip1'),before=queue()
 const change=api('queue',{review})
 await Promise.race([checking,change.then(()=>assert.fail('Queue change returned during validation'))])
 await assert.rejects(api('queue',{review}),/unavailable/)
 await api('stop',{})
 server.send('release')
 await assert.rejects(change,/cancelled/)
 assert.equal(queue(),before)
 await wait(s=>s.jobs.length===0)
 assert.ok(!fs.readdirSync(dir).some(n=>n.startsWith('next-')))
 const next=await draft('clip0'),old=queue()
 const switchAt=Date.now()+2500
 await api('queue',{review:next,when:'time',at:switchAt})
 assert.ok((await api()).relay.pending)
 // Keep the same length and encoding. Only the recording identity changes.
 fs.copyFileSync(file('clip2'),file('replacement'))
 // A short-lived Windows file handle can block the fixture swap. Never move
 // the scheduled switch or allow a late replacement to satisfy this test.
 for(let attempt=0;;attempt++){
  try{fs.renameSync(file('replacement'),file('clip2'));break}
  catch(error){
   if(process.platform!=='win32'||!['EPERM','EBUSY'].includes(error.code)||attempt>=10)throw error
   await pause(25)
  }
 }
 assert.ok(Date.now()<switchAt,'Recording must be replaced before the switch')
 const stayed=await wait(s=>s.relay?.update==='rejected')
 assert.equal(queue(),old)
 assert.equal(stayed.queueChanged,true)
 assert.equal(stayed.jobs[0].retries,0)
 await api('stop',{})
 await wait(s=>s.jobs.length===0)
 if(server.kill())await once(server,'exit')

 // Cross a scheduled switch deadline during asynchronous restart checks.
 const pilot={enabled:true,outputs:[],recipe:{...(await import('../src/workflow.mjs')).defaults,continuous:true}}
 const at=Date.now()+3000
 const switchPlan={before:['clip1'],after:JSON.stringify(videos.map(v=>v.id)),at,test:true,auto:true}
 fs.writeFileSync(path.join(dir,'state.json'),JSON.stringify({videos,outputs:[],pilot,switchPlan}))
 server=launch()
 const ready=once(server.stdout,'data')
 await once(server,'message')
 assert.equal(queue(),"file 'clip1.mp4'\n")
 await pause(Math.max(0,at-Date.now()+50))
 server.send('release')
 await ready
 const restored=await wait(s=>s.relay?.backup==='ready')
 assert.equal(restored.jobs.length,1)
 assert.equal(restored.relay.pending,undefined)
 assert.equal(queue(),before)
 assert.ok(!JSON.parse(fs.readFileSync(path.join(dir,'state.json'))).switchPlan)
 await api('stop',{})
})

test('Autopilot guide, timed cues, ratings and XMLTV follow the selected occurrences while drafts change',{timeout:30000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-guide-')),archive=path.join(dir,'archive')
 fs.mkdirSync(archive)
 const base='http://127.0.0.1:33259'
 const svr=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'33259',BIND:'127.0.0.1',SITE_ONLY:'0',
  DATA_DIR:dir,MEDIA_LIBRARY_DIRS:archive,SHARED_READER:'0'},stdio:['ignore','pipe','inherit']})
 t.after(async()=>{
  if(svr.kill())await once(svr,'exit')
  fs.rmSync(dir,{recursive:true,force:true})
 })
 await once(svr.stdout,'data')
 const api=async(route,body,revision)=>{
  const response=await fetch(base+'/api/'+route,body?{method:'POST',headers:{'X-247':'1'},body:JSON.stringify(body)}
   :{headers:revision?{'X-247-Library':revision}:{}})
  const result=await response.json()
  assert.ok(response.ok,JSON.stringify(result))
  return result
 }
 const poll=rev=>api('state',null,rev)
 const empty=await poll('initial')
 assert.deepEqual(empty.libraryRoots,['archive'])
 assert.equal(empty.epg.slots,undefined)
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=s=320x180:r=30','-f','lavfi','-i','anullsrc=r=48000:cl=stereo',
  '-t','4','-c:v','libx264','-preset','ultrafast','-g','30','-c:a','aac',path.join(archive,'A.mp4')])
 for(const name of ['A','B','C']){
  if(name!=='A')fs.copyFileSync(path.join(archive,'A.mp4'),path.join(archive,name+'.mp4'))
  const result=await api('library/attach',{relPath:name+'.mp4'})
  assert.equal(result.linked,true)
 }
 const full=await poll(empty.libraryRevision)
 assert.notEqual(full.libraryRevision,empty.libraryRevision)
 assert.deepEqual(full.videos.map(v=>v.name),['A.mp4','B.mp4','C.mp4'])
 assert.ok(full.videos.every(v=>!('digest' in v)))
 const [a,b,c]=full.videos
 const delta=await poll(full.libraryRevision)
 assert.equal(delta.review,full.review)
 for(const key of ['videos','ratings','cues'])assert.ok(!(key in delta))
 const idle=await api('state')
 assert.deepEqual(idle.videos,full.videos)
 assert.equal(idle.epg.slots[0].live,false)
 await api('cues',{videoId:c.id,type:'chapter',atSec:0,title:'Chapter C'})
 const changed=await poll(full.libraryRevision)
 assert.equal(changed.cues[c.id][0].title,'Chapter C')
 const recipe={version:1,channel:'',target:'rehearsal',order:'recent',limit:2,start:'00:00',minutes:1440}
 await api('workflow',{action:'arm',recipe})
 const guide=()=>api('public/guide')
 let g
 for(let n=0;n<80;n++){
  g=await guide()
  if(g.nowPlaying)break
  await pause(50)
 }
 assert.equal(g.nowPlaying?.id,c.id)
 assert.equal(g.nowPlaying.estimated,true)
 assert.equal(g.activeCue.title,'Chapter C')
 assert.deepEqual(g.upNext.map(v=>v.id),[b.id])
 assert.equal((await api('public/rate',{stars:4})).videoId,c.id)
 const rated=await poll(changed.libraryRevision)
 assert.equal(rated.ratings[c.id].avg,4)
 assert.equal(rated.queueEditable,false)
 const slots=(await api('public/epg')).slots
 assert.deepEqual(slots.slice(0,4).map(s=>s.videoId),[c.id,b.id,c.id,b.id])
 assert.equal(slots[1].durationSec,4)
 const xml=await (await fetch(base+'/epg.xml')).text()
 assert.match(xml,/<title lang="en">C\.mp4<\/title>[\s\S]*<title lang="en">B\.mp4<\/title>/)
 assert.doesNotMatch(xml,/>A\.mp4</)
 await api('move',{id:c.id,front:true})
 const moved=await poll(rated.libraryRevision)
 assert.notEqual(moved.review,rated.review)
 assert.deepEqual(moved.videos.map(v=>v.id),[c.id,a.id,b.id])
 assert.equal(moved.audience.upNext[0].id,b.id)
 const events=await fetch(base+'/api/public/events',{signal:AbortSignal.timeout(9500)})
 let buffer=''
 for await(const chunk of events.body){
  buffer+=Buffer.from(chunk).toString()
  if(buffer.includes('"nowPlaying":{"id":"'+b.id+'"'))break
 }
 assert.match(buffer,/event: guide/)
 assert.equal((await guide()).activeCue,null)
 assert.equal((await api('public/epg')).slots[0].videoId,b.id)
 await api('stop',{})
 for(let i=0;i<60&&(await api('state')).jobs.length;i++)await pause(100)
 assert.equal((await guide()).upNext[0].id,a.id)
 assert.deepEqual(fs.readdirSync(archive).sort(),['A.mp4','B.mp4','C.mp4'])
})

test('Public downloads follow the approved release independently of the working version',()=>{
 const {version}=JSON.parse(fs.readFileSync('package.json','utf8'))
 assert.equal(JSON.parse(fs.readFileSync('openapi.json','utf8')).info.version,version)
 const stable=JSON.parse(fs.readFileSync('release/stable.json'))
 const readme=fs.readFileSync('README.md','utf8')
 for(const {file} of Object.values(stable.downloads)){
  assert.ok(readme.includes('https://github.com/itsanderz/247ctrl/releases/download/v'+stable.version+'/'+file))
 }
 const client=fs.readFileSync('public/app.js','utf8')
 assert.ok(client.includes('/release.json'))
 assert.doesNotMatch(client,/releases\/download\/v[0-9]/)
})

test('Desktop downloads include runtime dependencies without the development tree or website',()=>{
 const source=new Set(JSON.parse(fs.readFileSync('docs/source.json')))
 const common=JSON.parse(fs.readFileSync('docs/runtime.json'))
 assert.equal(new Set(common).size,common.length)
 for(const file of common){
  assert.ok(source.has(file)&&fs.lstatSync(file).isFile(),file)
  assert.doesNotMatch(file,/^(tests\/|\.github\/|desktop\/|scripts\/|Start |bin\/build-|public\/(dusk|dashboard-preview|workflow-preview)\.png)|\.(test\.\w+|cpp)$/)
  if(!/\.m?js$/.test(file)||file.startsWith('public/'))continue
  for(const [,dep] of fs.readFileSync(file,'utf8').matchAll(/(?:^import .*?from\s*|new URL\(\s*)['"](\.\.?\/[^'"]+)['"]/gm)){
   assert.ok(common.includes(path.posix.join(path.posix.dirname(file),dep)),file+' requires '+dep)
  }
 }
 for(const asset of ['LICENSE','server.js','public/docs.html','public/dashboard.html','public/remote.html','public/watch.html','deploy/payload.js','bin/fit.wasm']){
  assert.ok(common.includes(asset),asset)
 }
})

test('Documentation builds identically from CRLF and LF and detects stale output',t=>{
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'247-docs-'))
 t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}))
 for(const dir of ['docs','public'])fs.mkdirSync(path.join(cwd,dir))
 fs.copyFileSync('docs/build.mjs',path.join(cwd,'docs/build.mjs'))
 const output=path.join(cwd,'public/docs.html')
 const read=file=>fs.readFileSync(file,'utf8').replaceAll('\r\n','\n')
 const run=(...args)=>execFileSync(process.execPath,['docs/build.mjs',...args],{cwd,stdio:'pipe'})
 for(const eol of ['\n','\r\n']){
  for(const file of ['docs/guide.md','public/index.html','public/docs.html']){
   fs.writeFileSync(path.join(cwd,file),read(file).replaceAll('\n',eol))
  }
  run('--check')
  run()
  assert.equal(fs.readFileSync(output,'utf8'),read('public/docs.html'))
 }
 fs.appendFileSync(output,'stale')
 assert.throws(()=>run('--check'),/Run npm run build:docs/)
})

test('Only the private server reclaims abandoned reader copies on startup',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-readers-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 // Older Windows releases created reader copies without an owner PID.
 const stale=['reader-','next-reader-'].map(prefix=>prefix+randomUUID()+'.txt')
 const keep=['queue.txt','reader-notes.txt','next-reader-other.txt','reader-'+randomUUID()+'.txt','next-'+randomUUID()+'.txt',
  'reader-'+process.pid+'-'+randomUUID()+'.txt','next-'+process.pid+'-'+randomUUID()+'.txt']
 const directory='reader-'+randomUUID()+'.txt'
 fs.mkdirSync(path.join(dir,directory))
 for(const name of stale)fs.writeFileSync(path.join(dir,name),"file '"+randomUUID()+".mp4'\n")
 for(const name of keep)fs.writeFileSync(path.join(dir,name),'untouched')
 for(const hosted of [true,false]){
  const env={...process.env,PORT:'0',BIND:'127.0.0.1',SITE_ONLY:hosted?'1':'0',DATA_DIR:dir}
  const svr=spawn(process.execPath,['server.js'],{env,stdio:['ignore','pipe','inherit']})
  try{
   await once(svr.stdout,'data',{signal:AbortSignal.timeout(5000)})
   const exists=name=>fs.existsSync(path.join(dir,name))
   if(!hosted)for(let i=0;i<50&&stale.some(exists);i++)await pause(20)
   for(const name of stale)assert.equal(exists(name),hosted,name)
  }finally{if(svr.kill())await once(svr,'exit')}
 }
 for(const name of keep)assert.equal(fs.readFileSync(path.join(dir,name),'utf8'),'untouched')
 assert.ok(fs.statSync(path.join(dir,directory)).isDirectory())
})

for(const hosted of [false,true])test(hosted?'Public site isolation':'Self-hosted playlist and RTMP delivery',{timeout:45000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studio-')),port=hosted?33249:33248
 const env={...process.env,PORT:String(port),SITE_ONLY:hosted?'1':'0',DATA_DIR:dir,SITE_URL:hosted?'https://preview.example.org':''}
 const svr=spawn(process.execPath,['server.js'],{env,stdio:['ignore','pipe','inherit']})
 let sink
 t.after(async()=>{
  // FFmpeg holds the progress file open on Windows until the receiver exits.
  for(const child of [svr,sink]){
   if(child?.exitCode===null&&child.signalCode===null&&child.kill('SIGKILL'))await once(child,'exit')
  }
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100})
 })
 await once(svr.stdout,'data')
 const get=(endpoint)=>fetch('http://127.0.0.1:'+port+endpoint)
 const state=async()=> (await get('/api/state')).json()
 assert.equal((await get('/demo-project.js')).status,200)
 const demoRequest=origin=>fetch('http://127.0.0.1:'+port+'/api/demo',{method:'POST',headers:{'X-247':'1',...origin},body:'invalid'})
 assert.equal((await demoRequest({})).status,hosted?404:403)
 if(!hosted){
  assert.equal((await demoRequest({Origin:'https://example.org'})).status,403)
  assert.equal((await demoRequest({Origin:'http://127.0.0.1:'+port,'X-Demo-Review':'expired'})).status,400)
 }
 async function post(route,d={}){
  const r=await fetch('http://127.0.0.1:'+port+'/api/'+route,{method:'POST',headers:{'x-247':'1'},body:Buffer.isBuffer(d)?d:JSON.stringify(d)})
  const data=await r.json();assert.ok(r.ok,JSON.stringify(data));return data
 }
 if(hosted){
 for(let i=0;i<2;i++)await post('join',{email:'test@example.org'})
 assert.equal(fs.readFileSync(dir+'/waitlist.jsonl','utf8').trim().split('\n').length,1)
 }else await assert.rejects(post('join',{email:'test@example.org'}))
 for(const path of ['/press','/tools/channel','/channel.js','/signal.svg','/setup/assistant','/tools/obs-countdown','/llms.txt','/robots.txt'])assert.equal((await get(path)).status,200,path)
 assert.equal((await get('/sitemap.xml')).status,hosted?200:404)
 const ticket=await post('feedback',{kind:'Idea',message:'Try a longer playlist 🎬'})
 assert.equal(JSON.parse(fs.readFileSync(dir+'/feedback.jsonl')).id,ticket.id)
 await assert.rejects(post('feedback',{kind:'Bug',message:' '}))
 assert.equal((await get('/community')).status,200)
 assert.match(await (await get('/roadmap')).text(),/Next to verify/)
 const home=await (await get('/')).text()
 assert.equal(home.includes('id="join"'),hosted)
 assert.equal(home.includes('Join the Cloud waitlist'),hosted)
 for(const id of ['launch-wizard','demo','capacity'])assert.match(home,new RegExp('<section [^>]*id="'+id+'"'))
 assert.match(home,/id="cloud"[\s\S]*?247ctrl Cloud/)
 assert.doesNotMatch(home,/Customize the sample channel|Full screenshot|expandFlow/)
 assert.match(home, /id="mission-control"/)
 assert.match(home, /<canvas class="skyline" aria-hidden="true"><\/canvas>/)
 assert.match(home,/id="wizPlanEta">Free and open source</)
 assert.match(home,/Free and open source · All features included/)
 assert.match(home,/Optional managed hosting/)
 assert.match(home,/class="demoLabel">Free and open source</)
 assert.match(home,/href="\/community#report"/)
 assert.match(home,/id="demo"[\s\S]*?This is a simulation\. Nothing is connected or broadcast\./)
 assert.doesNotMatch(home,/private\s+demo/i)
 assert.match(home, /<h1>[\s\S]*?id="tryPlaylist"[\s\S]*?id="heroStation"[\s\S]*?id="how"[\s\S]*?id="launch-wizard"/)
 assert.match(home, /<summary>Developers<\/summary>[\s\S]*?href="\/openapi.json"[\s\S]*?href="\/docs#server-setup"/)
 assert.equal(home.includes('id="openWorkspace"'),!hosted)
 assert.match(home,/src="\/playlist.js"/)
 assert.equal((await get('/playlist.js')).status,200)
 const covers=[...home.matchAll(/<img src="(\/[^"]+\.webp)"[^>]*><span>([^<]+)<small>/g)]
 assert.deepEqual(covers.map(m=>m[2]),['Midnight Line','Ember Coast','The Quiet North'])
 for(const [,path] of covers){
  const response=await get(path)
  assert.equal(response.headers.get('content-type'),'image/webp')
  assert.equal(Buffer.from(await response.arrayBuffer()).toString('ascii',8,12),'WEBP')
 }
 assert.equal((await get('/icons.js')).status,200)
 const support=home.split('<details class="supportMenu">')[1].split('</details>')[0]
 for(const host of ['github.com','buymeacoffee.com','twitch.tv'])assert.ok(support.includes(host))
 assert.doesNotMatch(home,/class="library"/)
 const guides=await (await get('/guides')).text()
 assert.match(guides,/<h1>Guides and tools<\/h1>/)
 assert.match(await (await get('/guides/twitch-vod-playlist')).text(),/href="\/guides">All guides/)
 assert.match(await (await get('/self-host/hetzner')).text(),/href="\/deploy#hetzner-installer"/)
 for(const [,href] of guides.matchAll(/href="(\/[^"#]+)"/g))assert.equal((await get(href)).status,200,href)
 assert.deepEqual([...home.matchAll(/data-focus="(.*?)"/g)].map(m=>m[1]),['overview','playlist','shield','output'])
 const serverCard=home.split('Your server</h3>')[1].split('</article>')[0]
 assert.match(serverCard,/data-open="server"/)
 assert.doesNotMatch(serverCard,/data-open="join"/)
 assert.doesNotMatch(home,/Inside the dashboard|1 TB of storage/)
 assert.ok(home.includes('https://x.com/itsanderz'))
 assert.ok(home.includes('Made with <i data-sico="heart"></i> by'))
 assert.equal((await get('/api/report')).status,hosted?404:200)
 assert.equal(home.includes('rel="canonical"'),hosted)
 assert.match(home,/id="server"[\s\S]+href="\/docs#server-setup"[\s\S]+href="\/deploy"/)
 assert.equal((await get('/api/feedback')).status,404)
 for(const path of ['/api/workflow','/workflow.css','/workflow.js','/state.js'])assert.equal((await get(path)).status,hosted?404:200)
 assert.equal((await get('/api/logs')).status,hosted?404:200)
 const src=Buffer.from(await (await get('/source')).arrayBuffer())
 const list=execFileSync('tar',['tzf','-'],{input:src,encoding:'utf8'}).replaceAll('\r\n','\n')
 assert.deepEqual(list.trim().split('\n').sort(),JSON.parse(fs.readFileSync('docs/source.json')).sort())
 assert.match(list,/public\/index.html/);assert.doesNotMatch(list,/feedback.jsonl|activity.json|state.json|waitlist.jsonl|\.fonts|\.hetzner-token/)
 for(const member of ['Start 247.command','Start 247.cmd','Start 247.sh','bin/desktop.mjs','desktop/build-deb.sh','docs/SETUP.txt','skills/setup-247/SKILL.md','deploy/healthcheck.js'])assert.ok(list.split('\n').includes(member))
 assert.match(await (await get('/setup-prompt')).text(),/setup-247/)
 for(const member of ['docs/guide.md','docs/build.mjs','CONTRIBUTING.md','public/dashboard-preview.png','.github/ISSUE_TEMPLATE/bug.yml'])assert.ok(list.split('\n').includes(member))
 const docs=await (await get('/docs')).text()
 assert.match(docs,/id="your-first-stream"/)
 assert.ok((await (await get('/docs.md')).text()).includes('## Your first stream'))
 assert.equal((await get('/dashboard-preview.png')).headers.get('content-type'),'image/png')
 for(const [,id] of (await (await get('/')).text()).matchAll(/href="\/docs#([a-z-]+)"/g))assert.ok(docs.includes('id="'+id+'"'))
 assert.equal((await get('/api/diagnostics')).status,hosted?404:200)
 if(hosted){for(const path of ['/mcp','/api/assistants','/.well-known/oauth-authorization-server'])assert.equal((await get(path)).status,404);assert.equal((await get('/api/health')).status,404);assert.equal((await get('/dashboard')).status,404);assert.equal((await get('/api/state')).status,404);return}
 const sampleStart=Date.now()
 const sample=await post('rehearse')
 assert.ok(sample.frames>=144&&Buffer.from(sample.clip,'base64').length>1000)
 assert.equal((await state()).mode,'idle')
 assert.equal((await state()).videos.length,0)
 assert.equal(fs.readdirSync(dir).some(f=>f.startsWith('.sample-')),false)
 console.log('Sample rehearsal ms',Date.now()-sampleStart)
 execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=s=320x180:r=30','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','2','-c:v','libx264','-g','15','-sc_threshold','0','-c:a','aac',dir+'/demo.mp4'])
 const firstClip=review=>fetch('http://127.0.0.1:'+port+'/api/upload',{
  method:'POST',headers:{'X-247':'1','X-Prepare':'conform','X-First-Review':review},body:fs.readFileSync(dir+'/demo.mp4')
 })
 const initial=(await state()).review
 assert.equal((await firstClip('expired')).status,400)
 assert.equal((await state()).videos.length,0)
 const firstUpload=await firstClip(initial)
 assert.equal(firstUpload.status,200)
 const saved=await firstUpload.json()
 const beforeEdit=await state()
 assert.equal(saved.conforming,false)
 assert.equal(saved.id,beforeEdit.videos[0].id)
 assert.equal(beforeEdit.mode,'idle')
 for(const review of [initial,beforeEdit.review])assert.equal((await firstClip(review)).status,400)
 assert.equal((await state()).videos.length,1)
 await post('upload',fs.readFileSync(dir+'/demo.mp4'))
 await assert.rejects(post('start',{test:true,review:beforeEdit.review}),/changed/)
 assert.equal((await state()).mode,'idle')
 assert.equal((await (await get('/api/health')).json()).ready,true)
 const [first,second]=(await state()).videos
 const id=second.id
 const range={id,start:0.1,end:1.9}
 await assert.rejects(post('trim',{...range,action:'preview',start:2}),/range/)
 const plan=await post('trim',{...range,action:'preview'})
 assert.deepEqual([plan.from,plan.to],[.5,1.5])
 await assert.rejects(post('trim',{...range,action:'save',token:'bad'}),/changed/)
 const clip=await post('trim',{...range,action:'save',token:plan.token})
 const hashes=(file,stream)=>JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams',stream,'-show_packets','-show_entries','packet=data_hash','-show_data_hash','sha256','-of','json',file])).packets.map(p=>p.data_hash)
 for(const track of ['v:0','a:0']){
  const original=hashes(dir+'/demo.mp4',track),copied=hashes(dir+'/'+clip.id+'.mp4',track)
  assert.ok(copied.length>=30)
  assert.ok(original.join('|').includes(copied.join('|')))
  if(track==='v:0')assert.deepEqual(copied,original.slice(15,45))
 }
 assert.deepEqual(fs.readFileSync(dir+'/'+id+'.mp4'),fs.readFileSync(dir+'/demo.mp4'))
 await post('remove',{id:clip.id})
 assert.equal(fs.statSync(dir+'/'+id+'.mp4').ino,fs.statSync(dir+'/'+first.id+'.mp4').ino)
 await post('repeat',{id})
 const repeated=(await state()).videos[2]
 assert.equal(fs.statSync(dir+'/'+id+'.mp4').ino,fs.statSync(dir+'/'+repeated.id+'.mp4').ino)
 await post('remove',{id:repeated.id})
 const bytes=fs.readFileSync(dir+'/demo.mp4')
 const broken=Buffer.from(bytes)
 broken[broken.length-1]^=1
 fs.writeFileSync(dir+'/'+id+'.mp4',broken)
 assert.deepEqual((await post('audit')).failed,[1,2])
 await assert.rejects(post('start',{test:true}),/verification/)
 assert.equal(JSON.parse(fs.readFileSync(dir+'/state.json')).videos[0].quarantined,true)
 await post('upload',bytes)
 const fresh=(await state()).videos[2]
 assert.deepEqual(fs.readFileSync(dir+'/'+fresh.id+'.mp4'),bytes)
 await post('remove',{id:fresh.id})
 fs.writeFileSync(dir+'/'+id+'.mp4',bytes)
 const report=await post('audit')
 assert.equal(report.verified,2)
 assert.equal(report.sharedBytes,bytes.length)
 const preview=(range,method='GET')=>fetch('http://127.0.0.1:'+port+'/video/'+id,{method,headers:{range}})
 for(const [range,lo,hi] of [['bytes=0-31',0,32],['bytes=-8',bytes.length-8,bytes.length],['bytes=33-',33,bytes.length]]){
  const r=await preview(range)
  assert.equal(r.status,206)
  assert.equal(r.headers.get('content-range'),'bytes '+lo+'-'+(hi-1)+'/'+bytes.length)
  assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes.subarray(lo,hi))
 }
 assert.equal((await preview('bytes=99999999-')).status,416)
 assert.equal((await (await preview('bytes=0-1','HEAD')).arrayBuffer()).byteLength,0)
 await post('move',{id});assert.equal((await state()).videos[0].id,id)
 const recipe={version:1,channel:'',target:'rehearsal',order:'recent',limit:1,start:'00:00',minutes:1440}
 await post('workflow',{action:'save',recipe})
 assert.equal((await state()).jobs.length,0)
 await post('workflow',{action:'arm',recipe})
 const snapshot=fs.readFileSync(dir+'/queue.txt','utf8')
 await post('move',{id,down:true})
 assert.equal(fs.readFileSync(dir+'/queue.txt','utf8'),snapshot)
 await assert.rejects(post('remove',{id}))
 await post('move',{id})
 const looped=j=>j.frame>0?j.frame>60:j.outputUs>2000000
 for(let i=0;i<100&&!looped((await state()).jobs[0]);i++)await pause(100)
 const local=(await state()).jobs[0]
 const diag=await (await get('/api/diagnostics')).json()
 assert.equal(diag.mode,'test');assert.ok(looped(diag.outputs[0]))
 assert.ok(looped(local),JSON.stringify(local))
 await post('stop');for(let i=0;i<55&&(await state()).jobs.length;i++)await pause(100)
 assert.equal((await (await get('/api/workflow')).json()).enabled,false)
 const url='rtmp://127.0.0.1:33250/live/temporary-test-key'
 sink=spawn('ffmpeg',['-v','error',...listen,'-analyzeduration','500000','-i',url,'-map','0:v:0','-progress',dir+'/progress','-f','null','-'])
 await pause(650)
 await post('output',{name:'Receiver',url});assert.ok(!JSON.stringify(await state()).includes('temporary-test-key'))
 await assert.rejects(post('rehearse'),/Local test/)
 const stale=(await state()).review
 await post('output',{name:'Second',url:'rtmp://127.0.0.1:33251/live/stale'})
 await assert.rejects(post('start',{review:stale}),/changed/)
 await post('drop',{id:(await state()).outputs[1].id})
 const pub={...recipe,limit:0,target:'broadcast'}
 const previewPlan=await post('workflow',{action:'preview',recipe:pub})
 await assert.rejects(post('workflow',{action:'arm',recipe:pub,outputs:previewPlan.outputs}))
 assert.deepEqual(previewPlan.names,['Receiver'])
 await assert.rejects(post('workflow',{action:'arm',recipe:pub,outputs:previewPlan.outputs,confirm:true,review:'stale'}),/changed/)
 await post('workflow',{action:'arm',recipe:pub,outputs:previewPlan.outputs,confirm:true,review:previewPlan.review})
 const delivered=()=>fs.existsSync(dir+'/progress')&&[...fs.readFileSync(dir+'/progress','utf8').matchAll(/frame=\s*(\d+)/g)].some(m=>+m[1]>60)
 for(let i=0;i<100&&!delivered();i++)await pause(100)
 const logs=await (await get('/api/logs')).text()
 assert.doesNotMatch(logs,/Receiver|temporary-test-key|rtmp:/)
 assert.deepEqual(JSON.parse(logs),JSON.parse(fs.readFileSync(dir+'/activity.json')))
 assert.ok(delivered(),'Receiver must advance beyond the first clip')
 await post('stop');for(let i=0;i<55&&(await state()).jobs.length;i++)await pause(100);await post('remove',{id});assert.equal((await state()).videos.length,1);assert.deepEqual(fs.readFileSync(dir+'/'+first.id+'.mp4'),bytes)
})

import {retryDelay} from '../src/supervisor.js'
test('active handoff keeps the first receiver connected and rejects stale sessions',{timeout:35000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'handoff-'))
 const children=[]
 function start(cmd,args,env={}){
  const p=spawn(cmd,args,{env:{...process.env,...env},stdio:['ignore','pipe','ignore']})
  children.push(p)
  return p
 }
 t.after(async()=>{
  for(const p of children)if(p.exitCode===null&&p.signalCode===null)p.kill()
  await Promise.all(children.map(p=>p.exitCode===null&&p.signalCode===null?once(p,'exit'):null))
  fs.rmSync(dir,{force:true,recursive:true})
 })
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=320x180:r=30','-f','lavfi','-i','sine=frequency=500','-t','4','-c:v','libx264','-g','30','-c:a','aac',dir+'/clip.mp4'])
 const outputs=[0,1].map(i=>({id:String(i),name:'output'+i,url:'rtmp://127.0.0.1:'+(33381+i)+'/live/test'}))
 fs.writeFileSync(dir+'/state.json',JSON.stringify({videos:[{id:'clip'}],outputs}))
 const frames=[0,0]
 const receivers=outputs.map((o,i)=>{
  // Count decoded pixels. Stream-copy progress can omit frame counters.
  const p=start('ffmpeg',['-v','error',...listen,'-analyzeduration','200000','-i',o.url,
   '-map','0:v:0','-vf','scale=2:2,format=gray','-threads','1','-f','rawvideo','pipe:1'])
  p.stdout.on('data',b=>{frames[i]+=b.length/4})
  return p
 })
 const app=start(process.execPath,['server.js'],{DATA_DIR:dir,PORT:'33380',SITE_ONLY:'0',BIND:'127.0.0.1',RESUME_BROADCAST:'0'})
 await once(app.stdout,'data')
 const api=async(route,body)=>{
  const r=await fetch('http://127.0.0.1:33380/api/'+route,body?{method:'POST',headers:{'X-247':'1'},body:JSON.stringify(body)}:{})
  return r.json()
 }
 await pause(400)
 await api('start',{initialOutputs:['0'],confirm:true})
 for(let i=0;i<110&&(!frames[0]||!(await api('state')).standby?.ready);i++)await pause(100)
 const s=await api('state'),prior=frames[0]
 assert.ok(s.standby.ready&&prior>0,JSON.stringify({prior,standbyReady:s.standby.ready,relay:s.relay,jobs:s.jobs}))
 assert.equal(frames[1],0)
 assert.equal(s.jobs.length,1)
 const request={session:s.standby.session,confirm:true}
 assert.equal((await api('promote',request)).ok,true)
 assert.ok((await api('promote',request)).error)
 for(let i=0;i<100&&!frames[1];i++)await pause(100)
 assert.ok(frames[0]>prior&&frames[1]>0)
 assert.ok(receivers.every(p=>p.exitCode===null))
 assert.equal((await api('state')).jobs.length,2)
 await api('stop',{})
})

test('retry delay grows and caps',()=>{
 assert.deepEqual([1,2,3,15,16,100].map(retryDelay),[2000,3000,4500,30000,300000,300000])
})

test('publisher recovery and live source loss',{timeout:125000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-outage-'))
 const children=[],closed=[]
 const child=(cmd,args,env={})=>{
  const p=spawn(cmd,args,{env:{...process.env,...env},stdio:['ignore','pipe','ignore']})
  closed.push(new Promise(resolve=>p.once('close',resolve)))
  children.push(p);return p
 }
 const ff=(...args)=>child('ffmpeg',['-nostdin','-v','error',...args])
 const live='rtmp://127.0.0.1:33255/live/private-source',out='rtmp://127.0.0.1:33256/live/private-target'
 const server=child(process.execPath,['server.js'],{PORT:'33254',SHARED_READER:'1',SITE_ONLY:'0',DATA_DIR:dir,BIND:'127.0.0.1'})
 t.after(async()=>{
  server.kill()
  for(const p of children)if(p!==server)p.kill('SIGKILL')
  await Promise.all(closed)
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100})
 })
 await once(server.stdout,'data')
 async function api(path,body){
  const r=await fetch('http://127.0.0.1:33254/api/'+path,body?{method:'POST',headers:{'x-247':'1'},body:Buffer.isBuffer(body)?body:JSON.stringify(body)}:{})
  const data=await r.json()
  assert.ok(r.ok,JSON.stringify(data))
  return data
 }
 async function until(fn,timeout=13000){
  const start=Date.now()
  while(Date.now()-start<timeout){
   const s=await api('state')
   assert.ok(!JSON.stringify(s).includes('private-'))
   if(fn(s))return Date.now()-start
   await pause(80)
  }
  assert.fail('Timed out waiting for '+fn+' '+JSON.stringify(await api('state')))
 }
 function clip(color,pix='yuv420p'){
  const path=dir+'/'+color+'.mp4'
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c='+color+':s=1920x1080:r=60','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','4','-pix_fmt',pix,'-preset','veryfast','-g','120','-c:v','libx264','-c:a','aac',path])
  return fs.readFileSync(path)
 }
 await assert.rejects(api('upload',clip('red','yuv444p')),/4:2:0/)
 await api('upload',clip('black'))
 await api('output',{name:'test',url:out})
 await assert.rejects(api('output',{name:'another',url:out}),/unique/)
 const secondURL='rtmp://127.0.0.1:33257/live/private-second'
 const second=spawn('ffmpeg',['-nostdin','-v','error',...listen,'-analyzeduration','200000','-i',secondURL,'-map','0:v:0','-map','0:a:0','-progress','pipe:1','-f','null','-'])
 children.push(second)
 let timestampError=false
 second.stderr.on('data',b=>{if(/non.?monoton|invalid.*dts/i.test(b.toString()))timestampError=true})
 let received=0
 second.stdout.on('data',b=>{const m=b.toString().match(/frame=\s*(\d+)/);if(m)received=+m[1]})
 await api('output',{name:'second',url:secondURL})
 const [firstId,secondId]=(await api('state')).outputs.map(o=>o.id)
 await assert.rejects(api('start',{initialOutputs:[firstId]}),/Confirm/)
 for(const list of [[],[secondId],[firstId,secondId],['invalid']]){
  await assert.rejects(api('start',{initialOutputs:list,confirm:true}),/first configured/)
 }
 await pause(350)
 await api('start',{})
 await assert.rejects(api('start',{}),/Stop playout/)
 await until(s=>s.jobs[0]?.status==='retrying')
 let frames=0,bright=false
 function receiver(url=out){
  const sink=ff(...listen,'-analyzeduration','200000','-i',url,'-vf','scale=2:2,format=gray','-fps_mode','passthrough','-f','rawvideo','pipe:1')
  sink.stdout.on('data',b=>{frames+=b.length/4;bright=b.at(-1)>120})
  return sink
 }
 const first=receiver()
 console.log('Recovered destination in ms',await until(s=>frames>5&&s.jobs[0]?.retries>0))
 await until(()=>received>0)
 const diag=await api('diagnostics')
 assert.equal((await api('state')).relay.live,'inactive');assert.equal(diag.mode,'broadcast');assert.ok(diag.outputs[0].retries>0);assert.equal(diag.outputs[1].retries,0)
 assert.doesNotMatch(JSON.stringify(diag),/private-|rtmp:/)
 // Replace the queue while the two original receiver sockets stay open.
 const old=(await api('state')).review
 const black=(await api('state')).videos[0]
 await api('upload',clip('white'))
 const white=(await api('state')).videos[1]
 await api('move',{id:white.id})
 await assert.rejects(api('queue',{review:old}),/changed/)
 // A damaged candidate must not retire a healthy reader or publisher.
 const badPath=dir+'/'+white.id+'.mp4',original=fs.readFileSync(badPath)
 fs.writeFileSync(badPath,Buffer.alloc(original.length))
 const priorQueue=fs.readFileSync(dir+'/queue.txt','utf8')
 await api('queue',{review:(await api('state')).review})
 await until(s=>s.relay.update==='rejected')
 assert.equal(fs.readFileSync(dir+'/queue.txt','utf8'),priorQueue)
 assert.equal(bright,false)
 assert.ok((await api('state')).jobs[0].recoveryMs>=0)
 fs.writeFileSync(badPath,original)
 const beforeSwitch=await api('state')
 assert.equal(beforeSwitch.queueChanged,true)
 assert.equal(beforeSwitch.audience.nowPlaying.id,black.id)
 assert.equal(beforeSwitch.audience.upNext.length,0)
 assert.ok((await api('public/epg')).slots.every(s=>s.videoId===black.id))
 await assert.rejects(api('queue',{review:beforeSwitch.review,when:'time',at:Date.now()-1}),/future/)
 await api('queue',{review:beforeSwitch.review,when:'time',at:Date.now()+30000})
 const waiting=(await api('state')).relay.pending
 assert.equal(waiting.when,'time')
 assert.equal((await api('public/guide')).nowPlaying.id,black.id)
 await assert.rejects(api('queue/cancel',{id:'stale'}),/no longer/)
 await api('queue/cancel',{id:waiting.id})
 assert.equal((await api('state')).relay.update,'cancelled')
 assert.equal((await api('public/guide')).nowPlaying.id,black.id)
 await api('queue',{review:beforeSwitch.review,when:'time',at:Date.now()+500})
 console.log('White queue at original receiver ms',await until(s=>bright&&s.relay.update==='applied'&&!s.queueChanged))
 assert.equal((await api('public/guide')).nowPlaying.id,white.id)
 assert.deepEqual((await api('state')).jobs.map(j=>j.started),beforeSwitch.jobs.map(j=>j.started))
 await api('move',{id:white.id,down:true})
 await api('queue',{review:(await api('state')).review,when:'end'})
 assert.equal((await api('state')).relay.pending.when,'end')
 await pause(500)
 assert.ok(bright,'Do not cut the current clip')
 await until(s=>!bright&&s.relay.update==='applied'&&!s.queueChanged)
 const prior=received
 assert.ok(prior>0)
 const interrupted=(await api('state')).jobs[0]
 const drained=once(first,'close')
 first.kill('SIGKILL')
 await drained
 await until(s=>s.jobs[0]?.status==='retrying')
 await until(s=>received>prior+20&&s.jobs[1].retries===0)
 // A fresh receiver must decode video after an established connection
 // drops, without resetting the other publisher or relying on old frames.
 frames=0
 const recovered=receiver()
 await until(s=>frames>5&&s.jobs[0]?.status==='running'&&s.jobs[0].recoveredAt>interrupted.recoveredAt)
 const resumed=(await api('state')).jobs
 assert.ok(resumed[0].retries>interrupted.retries)
 assert.equal(resumed[0].outageAt,null)
 assert.equal(resumed[1].retries,0)
 assert.equal(resumed[1].started,beforeSwitch.jobs[1].started)
 assert.equal(timestampError,false,'Receiver timestamps must advance during queue changes')
 await api('stop',{})
 // A stopped or rejected reader must release its private concat list.
 await until(s=>!s.jobs.length&&!fs.readdirSync(dir).some(f=>/^(?:next-)?reader-.*\.txt$/.test(f)))
 await api('remove',{id:white.id})
 await api('drop',{id:(await api('state')).outputs[1].id})
 if(!process.env.MEDIAMTX){t.diagnostic('Set MEDIAMTX for live switching checks');return}
 // A gracefully closed RTMP socket can still occupy the recovery port on
 // Linux. Drain the decoder and isolate standby from that connection.
 if(recovered.exitCode===null&&recovered.signalCode===null)await once(recovered,'close')
 const standbyURL='rtmp://127.0.0.1:33246/live/private-standby'
 await api('drop',{id:firstId})
 await api('output',{name:'standby',url:standbyURL})
 fs.writeFileSync(dir+'/mtx.yml','rtsp: false\nrtmpAddress: 127.0.0.1:33255\nhls: false\nwebrtc: false\nsrt: false\nmoq: false\npaths:\n  all_others:\n')
 const receiverServer=child(process.env.MEDIAMTX,[dir+'/mtx.yml'])
 receiverServer.stdout.resume()
 const send=()=>ff('-re','-stream_loop','-1','-i',dir+'/white.mp4','-c','copy','-f','flv',live)
 await api('live',{url:live})
 await assert.rejects(api('quality',{policy:['invalid']}))
 await api('quality',{policy:['observe']})
 assert.deepEqual((await api('state')).qualityPolicy,['observe'])
 await api('quality',{policy:[]})
 // Shield can rehearse without opening a destination.
 // Wait for the actual listener. A one-shot publisher cannot recover if it
 // races the receiver on a busy test host.
 for(let attempt=0;;attempt++){
  assert.equal(receiverServer.exitCode,null,'Local receiver exited before accepting input')
  const socket=createConnection(33255,'127.0.0.1')
  try{await once(socket,'connect');break}
  catch(error){if(attempt>=99)throw error;await pause(50)}
  finally{socket.destroy()}
 }
 const testFeed=send()
 await pause(450)
 await api('start',{test:true,review:(await api('state')).review})
 await until(s=>s.relay?.drill==='live'&&s.relay.backup==='ready')
 assert.equal((await api('public/guide')).nowPlaying,null)
 assert.deepEqual((await api('public/epg')).slots,[])
 assert.equal((await api('state')).mode,'test')
 await assert.rejects(api('stop',{drill:'stale'}),/changed/)
 testFeed.kill('SIGKILL')
 console.log('Private rehearsal backup ms',await until(s=>s.relay.drill==='backup'&&s.relay.source==='playlist'))
 const restoredFeed=send()
 console.log('Private rehearsal live return ms',await until(s=>s.relay.drill==='returned'&&s.relay.source==='live',18000))
 await api('stop',{drill:(await api('state')).review})
 await until(s=>!s.jobs.length)
 restoredFeed.kill('SIGKILL')
 frames=0
 const sink=receiver(standbyURL)
 await pause(400)
 await assert.rejects(api('start',{standby:true}),/manual local test/)
 await api('start',{test:true,standby:true})
 await until(s=>s.standby?.ready)
 const session=(await api('state')).standby.session
 assert.equal(frames,0)
 assert.equal((await api('state')).mode,'test')
 await assert.rejects(api('promote',{session}),/Confirm/)
 await assert.rejects(api('promote',{session:'stale',confirm:true}),/Confirm/)
 assert.doesNotMatch(JSON.stringify(await api('report')),new RegExp(session))
 await api('promote',{session,confirm:true})
 await assert.rejects(api('promote',{session,confirm:true}),/Confirm/)
 assert.equal((await api('state')).standby,null)
 assert.equal((await api('state')).mode,'broadcast')
 await until(s=>s.relay.source==='playlist'&&frames>10&&!bright)
 await until(s=>s.videos.some(v=>v.lastAiredAt>=s.jobs[0].started))
 const publisher=send()
 await until(s=>s.relay.source==='live'&&bright)
 const before=frames
 publisher.kill('SIGKILL')
 console.log('Live loss to backup picture in ms',await until(s=>s.relay.source==='playlist'&&frames>before&&!bright))
 assert.equal((await api('diagnostics')).source,'playlist')
 send()
 console.log('Restored live picture in ms',await until(s=>s.relay.source==='live'&&bright,17000))
 assert.equal((await api('diagnostics')).source,'live')
 assert.equal((await api('state')).relay.backup,'ready')
 assert.doesNotMatch(JSON.stringify(await api('report')),/private-|rtmp:|srt:|\.mp4/)
 assert.equal(sink.exitCode,null)
 assert.equal((await api('state')).jobs[0].retries,0)
 await api('stop',{});await until(s=>!s.jobs.length)
 await api('drop',{id:(await api('state')).outputs[0].id})
 await api('live',{url:''})
 const receiverURL='rtmp://127.0.0.1:33255/live/private-check'
 await api('output',{name:'check',url:receiverURL,monitor:receiverURL})
 await api('start',{})
 await until(s=>s.jobs[0]?.status==='running')
 await until(s=>s.jobs[0]?.frame>125||s.jobs[0]?.outputUs>2200000)
 const id=(await api('state')).outputs[0].id
 await api('verify',{id})
 await assert.rejects(api('verify',{id}))
 await until(s=>s.jobs[0].delivery==='confirmed',18000)
 assert.equal((await api('report')).outputs[0].delivery,'confirmed')
 assert.deepEqual((await api('report')).outputs[0].issues.sort(),['freeze','silence'])
 await api('stop',{});await until(s=>!s.jobs.length)
 await api('drop',{id})
 await api('output',{name:'missing',url:receiverURL,monitor:receiverURL+'-missing',autoCheck:true})
 await api('start',{})
 await until(s=>s.jobs[0]?.status==='running')
 await api('verify',{id:(await api('state')).outputs[0].id})
 await until(s=>s.jobs[0].delivery==='unconfirmed',18000)
 const missed=(await api('state')).jobs[0]
 assert.equal(missed.missed,1)
 assert.equal(missed.status,'running')
 assert.ok(missed.nextCheck>=missed.checked+14900)
 const history=await api('receivers')
 assert.deepEqual(history.rows.map(x=>x.confirmed),[false,true])
 assert.doesNotMatch(JSON.stringify(history),/private-check/)
 await api('stop',{});await until(s=>!s.jobs.length)
})

test('Twitch VOD import with a synthetic MPEG-TS source',{timeout:22000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-vod-'))
 const file=dir+'/fixture.ts'
 fs.writeFileSync(dir+'/state.json',JSON.stringify({outputs:[],videos:[],pilot:{
  enabled:false,last:'123',archive:{id:'123',reason:'Retry manually.',airDate:'2024-01-01'}
 }}))
 execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=s=320x180:r=30','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','2','-c:v','libx264','-c:a','aac',file])
 // Satisfy installed() without ever invoking the machine's real downloader.
 fs.writeFileSync(path.join(dir,process.platform==='win32'?'yt-dlp.exe':'yt-dlp'),'',{mode:0o700})
 const env={...process.env,SITE_ONLY:'0',PORT:'33258',DATA_DIR:dir,PATH:dir+path.delimiter+process.env.PATH}
 const server=spawn(process.execPath,['--import','./tests/support/media.mjs','server.js'],{env,stdio:['ignore','pipe','inherit']})
 t.after(async()=>{server.kill();if(server.exitCode===null)await once(server,'exit');fs.rmSync(dir,{recursive:true,force:true})})
 await once(server.stdout,'data')
 const api=(path,body)=>fetch('http://127.0.0.1:33258/api/'+path,body?{method:'POST',headers:{'x-247':'1'},body:JSON.stringify(body)}:{})
 const start=(url,authorized=true)=>api('twitch',{url,authorized})
 async function done(){
  for(let i=0;i<120;i++){
   const state=await (await api('state')).json()
   if(!state.importing)return state
   await pause(75)
  }
  assert.fail('Import never finished')
 }
 const url='https://twitch.tv/videos/123?t=1h'
 assert.equal((await start('https://twitch.tv.example.com/videos/123')).status,400)
 assert.equal((await start(url,false)).status,400)
 assert.equal((await start(url)).status,202)
 const result=await done()
 assert.match(JSON.parse(fs.readFileSync(dir+'/state.json')).videos[0].digest,/^[a-f0-9]{64}$/)
 assert.equal(result.videos[0]?.twitchId,'123',JSON.stringify(result))
 const saved=JSON.parse(fs.readFileSync(dir+'/state.json'))
 assert.equal(saved.pilot.last,'123')
 assert.equal(saved.pilot.archive,undefined)
 assert.equal(result.videos[0].airDate,'2024-01-01')
 assert.ok(result.videos[0].duration>1)
 assert.equal((await start(url)).status,400)
 assert.equal((await start('https://www.twitch.tv/videos/124')).status,202)
 assert.equal((await api('start',{test:true})).status,400)
 assert.ok((await api('twitch/cancel',{})).ok)
 assert.match((await done()).events[0].message,/cancelled/)
 assert.equal((await start('https://twitch.tv/videos/125')).status,202)
 assert.match((await done()).events[0].message,/Could not import/)
 assert.equal(fs.readdirSync(dir).filter(f=>f.endsWith('.mp4')).length,1)
})

import {caller} from '../src/links.mjs'
test('SRT supports caller endpoints only',()=>{
 for(const url of ['srt://127.0.0.1:8888','srt://example.org:6000?streamid=channel&mode=caller&latency=200000'])assert.ok(caller(url))
 for(const url of ['srt://x:0','srt://x:70000','srt://x:1?mode=listener','srt://x:1?mode=caller&mode=listener','srt://x:4?passphrase=short','file:///tmp/a'])assert.ok(!caller(url))
})

test('Optimize an upload without changing the local source', {timeout:35000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-opt-'))
 const p=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'33279',BIND:'127.0.0.1',DATA_DIR:dir,SITE_ONLY:'0'}})
 t.after(async()=>{if(p.kill())await once(p,'exit');fs.rmSync(dir,{recursive:true,force:true})})
 await once(p.stdout,'data')
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=1920x1080:r=30','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','1','-c:v','libx264','-preset','ultrafast','-c:a','aac',dir+'/original.mp4'])
 const body=fs.readFileSync(dir+'/original.mp4'),base='http://127.0.0.1:33279/api/'
 const upload=quality=>fetch(base+'upload',{method:'POST',headers:{'X-247':'1','X-Prepare':quality},body})
 assert.equal((await upload('invalid')).status,400)
 assert.equal((await upload('720')).status,202)
 let state
 for(let i=0;i<200;i++){
  state=await (await fetch(base+'state')).json()
  if(!state.importing)break
  await pause(100)
 }
 assert.match(state.videos[0]?.profile||'',/^1280\/720\//,JSON.stringify(state.events))
 assert.ok(state.videos[0].size<body.length)
 assert.deepEqual(fs.readFileSync(dir+'/original.mp4'),body)
})

test('SRT caller publishes decodable MPEG-TS to a local listener',{timeout:24000},async t=>{
 if(!execFileSync('ffmpeg',['-hide_banner','-protocols'],{encoding:'utf8'}).split(/\s+/).includes('srt'))return t.skip('FFmpeg has no libsrt')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-srt-'))
 const port='srt://127.0.0.1:33278'
 const {supervise}=await import('../src/supervisor.js')
 const listener=spawn('ffmpeg',['-v','error','-i',port+'?mode=listener','-map','0:v','-map','0:a','-t','1','-f','framecrc','pipe:1'])
 let job,records=''
 listener.stdout.on('data',c=>records+=c)
 const stopped=Promise.withResolvers()
 t.after(async()=>{
  listener.kill('SIGKILL')
  if(job){job.stop();await stopped.promise}
  fs.rmSync(dir,{recursive:true,force:true})
 })
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=320x180:r=30','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','3','-c:v','libx264','-c:a','aac',dir+'/sample.mp4'])
 fs.writeFileSync(dir+'/queue.txt','file sample.mp4\n')
 job=supervise({name:'local',url:port+'?mode=caller&latency=200000'},dir,null,()=>{},stopped.resolve)
 const [code]=await once(listener,'close',{signal:AbortSignal.timeout(15000)})
 assert.equal(code,0)
 for(const stream of ['0,','1,'])assert.ok(records.split('\n').filter(x=>x.startsWith(stream)).length>15)
})

import {cadence} from '../src/supervisor.js'
import {unwrap} from '../src/relay.js'
test('Long-run rate warning, recovery and 49-day timestamp wrap',()=>{
 const sample=cadence(60)
 sample(0,1)
 assert.equal(sample(10000,501).degraded,false)
 assert.equal(sample(20000,1001).degraded,false)
 assert.equal(sample(30000,1501).degraded,true)
 assert.equal(sample(40000,2101).degraded,true)
 assert.equal(sample(50000,2701).degraded,false)
 const wrap=2**32
 assert.equal(unwrap(3,wrap-16),wrap+3)
 assert.equal(unwrap(wrap-1,wrap+3),wrap-1)
 assert.equal(unwrap(100,3*wrap+99),3*wrap+100)
})

test('Browser entry points parse and Mission Control targets exist',()=>{
 for(const file of ['public/app.js','public/playlist.js','public/dashboard.js','public/workflow.js']){
  execFileSync(process.execPath,['--check',file])
 }
 const html=fs.readFileSync('public/dashboard.html','utf8')
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1])
 assert.equal(new Set(ids).size,ids.length)
 for(const link of html.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(link[1]),link[1])
 for(const edge of ['media','live','queue','air','mix']){
  for(const end of ['In','Out'])assert.ok(ids.includes(edge+end))
 }
})

test('Scanned ranges open with their own recording title and respect the current playback lock',()=>{
 const js=fs.readFileSync('public/dashboard.js','utf8')
 const fields={'#clipPlayer':{showModal(){}},'#clipPlayer video':{},'#clipTitle':{textContent:'Earlier preview'}}
 let trim
 const data={videos:[],jobs:[],tools:true}
 const preview=vm.runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n'+js.slice(js.indexOf('function previewClip('),js.indexOf('function videoRow('))+'\n;previewClip',
  {data,uploading:false,$:id=>fields[id],setupTrim:(...args)=>{trim=args}})
 const range={start:2,end:10},video={id:'second',duration:20,name:'Next recording'}
 preview(video,range)
 assert.equal(fields['#clipTitle'].textContent,video.name)
 assert.equal(fields['#clipPlayer video'].src,'/video/second')
 assert.deepEqual(trim,['second',20,false,range])
 data.jobs.push({status:'running'})
 preview(video,range)
 assert.equal(trim[2],true)
})

test('extended publisher outage stays recoverable and Stop cancels the slow retry',{timeout:20000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'247-retry-'))
 const {supervise}=await import('../src/supervisor.js')
 const log=[]
 let removed=false
 // No queue, so FFmpeg exits before opening a socket. Accelerate only the
 // retry delays with the same per-output action exposed to the dashboard.
 const job=supervise({name:'offline',url:'rtmp://127.0.0.1:33284/live/test'},dir,null,m=>log.push(m),()=>{removed=true})
 t.after(()=>{job.stop();fs.rmSync(dir,{recursive:true,force:true})})
 for(let attempt=1;attempt<=16;attempt++){
  for(let i=0;i<200&&job.status!=='retrying';i++)await pause(10)
  assert.equal(job.status,'retrying')
  assert.equal(job.failures,attempt)
  if(attempt<16)job.retry()
 }
 assert.ok(job.nextRetry-Date.now()>295000)
 assert.equal(log.filter(x=>x.startsWith('Extended outage')).length,1)
 job.stop()
 assert.ok(removed)
 assert.throws(()=>job.retry())
})

import {incidents,deliver} from '../src/studio.mjs'
test('incident notifications are paired, deduplicated and contain no operator data',async()=>{
 const events=[],observe=incidents((key,resolved)=>events.push([key,resolved]))
 const source={name:'secret',url:'rtmp://private/key',status:'retrying'}
 observe([source]);observe([source])
 observe([{status:'running',updated:5000}],{live:'stalled'},5100)
 observe([{status:'running',updated:6000}],{live:'healthy'},6100)
 assert.deepEqual(events,[['Output 1',false],['Live input',false],['Output 1',true],['Live input',true]])
 const send=async(url,options)=>{
  assert.equal(url.protocol,'https:')
  assert.equal(options.redirect,'error')
  assert.deepEqual(JSON.parse(options.body),{content:'Output 1'})
  return new Response(null,{status:204})
 }
 await deliver('https://example.invalid/mock',events[0][0],send)
 await assert.rejects(deliver('http://example.invalid','no',send),/HTTPS/)
 await assert.rejects(deliver('https://example.invalid','no',async()=>new Response(null,{status:500})),/failed/)
})

import {outbox} from '../src/studio.mjs'
test('Webhook backoff survives restart and preserves incident order',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'alerts-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const url='https://example.invalid/private',seen=[]
 let now=0
 const create=endpoint=>outbox(dir,endpoint,()=>{},async(u,c)=>{
  seen.push(c)
  if(seen.length===1)await deliver(u,c,async()=>new Response(null,{status:429,headers:{'Retry-After':'12'}}))
 },()=>now)
 const first=create(url)
 first.push('issue');first.push('recovery')
 await pause(10)
 assert.equal(create(url+'2').count,0)
 assert.ok(!fs.readFileSync(dir+'/alerts.json','utf8').includes(url))
 const restored=create(url)
 now=11999;await restored.tick()
 assert.deepEqual(seen,['issue'])
 now++;await Promise.all([restored.tick(),restored.tick()])
 await restored.tick()
 assert.deepEqual(seen,['issue','issue','recovery'])
 assert.equal(create(url).count,0)
})

test('Always on cleans up after a forced exit and restores the old queue until the scheduled time', {timeout:30000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'planned-'))
 const env={...process.env,DATA_DIR:dir,PORT:'33685',SITE_ONLY:'0',BIND:'127.0.0.1',ALERT_WEBHOOK_URL:''}
 let child
 async function start(){
  child=spawn(process.execPath,['--import','./tests/support/media.mjs','server.js'],{env,stdio:['ignore','pipe','inherit']})
  await once(child.stdout,'data')
 }
 async function close(){if(child?.exitCode===null&&child.kill())await once(child,'exit')}
 t.after(async()=>{await close();fs.rmSync(dir,{recursive:true,force:true})})
 async function api(route='state',body){
  const r=await fetch('http://127.0.0.1:33685/api/'+route,body?{method:'POST',headers:{'X-247':'1'},body:Buffer.isBuffer(body)?body:JSON.stringify(body)}:{})
  const data=await r.json();assert.ok(r.ok,JSON.stringify(data));return data
 }
 async function waitFor(fn){
  for(let i=0;i<150;i++){const s=await api();if(fn(s))return s;await pause(80)}
  assert.fail('Expected relay state')
 }
 await start()
 const clip=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=320x180:r=30','-f','lavfi','-i','sine','-t','2','-c:v','libx264','-g','30','-pix_fmt','yuv420p','-c:a','aac','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'])
 await api('upload',clip)
 await api('workflow',{action:'arm',recipe:{...(await import('../src/workflow.mjs')).defaults,continuous:true}})
 const s=await waitFor(s=>s.relay?.backup==='ready')
 const id=s.videos[0].id
 await api('repeat',{id})
 const at=Date.now()+6000
 await api('queue',{review:(await api()).review,when:'time',at})
 await assert.rejects(api('repeat',{id}),/Cancel/)
 const leftovers=fs.readdirSync(dir).filter(name=>/^(?:next-|reader-).*\.txt$/.test(name))
 assert.ok(leftovers.some(name=>name.startsWith('next-')))
 if(process.platform==='win32')assert.ok(leftovers.some(name=>name.startsWith('reader-')))
 child.kill('SIGKILL')
 await once(child,'exit')
 assert.ok(leftovers.every(name=>fs.existsSync(path.join(dir,name))))
 await start()
 const restored=await api()
 assert.equal(restored.relay.pending.at,at)
 assert.equal(restored.relay.pending.persistent,true)
 assert.equal(restored.audience.upNext.length,0)
 const length=()=>fs.readFileSync(dir+'/queue.txt','utf8').trim().split('\n').length
 assert.equal(length(),1)
 const applied=await waitFor(s=>s.relay?.update==='applied'&&s.audience.nowPlaying)
 assert.equal(applied.audience.upNext.length,1)
 assert.ok(Date.now()>=at)
 assert.equal(length(),2)
 await waitFor(()=>leftovers.every(name=>!fs.existsSync(path.join(dir,name))))
 if(process.platform==='win32')assert.ok(fs.readdirSync(dir).some(name=>name.startsWith('next-reader-')))
 await api('repeat',{id})
 fs.writeFileSync(dir+'/delay','')
 const ready=await waitFor(s=>s.relay?.clip?.remainingMs>1000)
 await api('queue',{review:ready.review,when:'end'})
 const deferred=await waitFor(s=>s.relay?.pending?.deferred)
 assert.equal(length(),2)
 assert.equal(deferred.jobs[0].started,ready.jobs[0].started)
 const switched=await waitFor(s=>s.relay?.update==='applied')
 assert.equal(switched.jobs[0].started,ready.jobs[0].started)
 assert.equal(length(),3)
 await api('repeat',{id})
 await api('queue',{review:(await api()).review,when:'time',at:Date.now()+60000})
 await api('stop',{})
 await close();await start()
 assert.equal((await api()).jobs.length,0)
 assert.ok(!JSON.parse(fs.readFileSync(dir+'/state.json')).switchPlan)
})

import {dueReceiver,recordCheck} from '../src/supervisor.js'
test('Receiver failures stay open until clean media, with fair bounded rechecks',()=>{
 const events=[],watch=incidents((slot,resolved)=>events.push([slot,resolved]))
 const j={autoCheck:true,monitor:true,status:'running',updated:100,issues:[]}
 const other={...j,probeDue:1}
 for(const [ok,expected] of [[false,15000],[false,60000],[false,300000],[true,300000]]){
  const before=performance.now()
  recordCheck(j,ok)
  assert.ok(j.probeDue>=before+expected&&j.probeDue<=performance.now()+expected)
  assert.equal(dueReceiver([j],j.probeDue-1),undefined)
  assert.equal(dueReceiver([j,other],j.probeDue),other)
  assert.equal(dueReceiver([j,{...other,probe:true}],j.probeDue),undefined)
  assert.equal(dueReceiver([j],j.probeDue),j)
  watch([j],null,101)
  watch([{...j,delivery:'checking'}],null,102)
 }
 assert.deepEqual(events,[['Output 1',false],['Output 1',true]])
 j.awaitingReceiver=true
 watch([j],null,103)
 j.issues=['silence']
 recordCheck(j,true)
 watch([j],null,104)
 assert.equal(events.length,3)
 j.issues=[]
 recordCheck(j,true)
 watch([j],null,105)
 assert.equal(events.length,4)
})

test('Signal branding and private playback instructions stay consistent',()=>{
 const read=file=>fs.readFileSync(file,'utf8')
 const home=read('public/index.html')
 const mark=read('public/mark.svg').match(/<g .*<\/g>/)[0]
 const wordmark=home.match(/<svg [^>]+aria-label="247ctrl">(.*?)<\/svg>/)[1]
 assert.ok(wordmark.includes(mark))
 for(const file of ['public/dashboard.html','public/docs.html','deploy/index.html','public/signal.svg']){
  assert.ok(read(file).includes(wordmark),file)
 }
 assert.equal(JSON.parse(read('public/manifest.webmanifest')).short_name,'247ctrl')
 for(const file of ['public/index.html','public/app.js','public/channel-mode.js','public/launch.js','public/docs.html','src/pseo.mjs','docs/guide.md','README.md','bin/desktop.mjs','desktop/app/main.cjs']){
  const text=read(file)
  assert.match(text,/Play sample video/,file)
  const guide=['public/docs.html','docs/guide.md','README.md'].includes(file)
  const oldLabel=/\(v0\.11\.0 calls it (?:\*\*Try private demo\*\*|<strong>Try private demo<\/strong>)\)/
  if(guide)assert.match(text,oldLabel,file)
  assert.doesNotMatch(guide?text.replace(oldLabel,''):text,/private\s+demo/i,file)
  assert.doesNotMatch(text,/zero (?:stream )?keys[.,]|No stream key needed|Can I try everything privately/,file)
 }
})

test('Dashboard fallback counts time already spent waiting for an active refresh',()=>{
 const delay=vm.runInNewContext(fs.readFileSync('public/state.js','utf8')+'\n;statePollDelay')
 assert.equal(delay(true,0),1500)
 assert.equal(delay(true,515),985)
 assert.equal(delay(true,1900),350)
 assert.equal(delay(false,515),15000)
})
