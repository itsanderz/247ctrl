import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import {createHash} from 'node:crypto'
import {runInNewContext} from 'node:vm'
import {createArchive,keepRanges} from '../src/archive.mjs'

test('private review during playout preserves originals and approves only the prepared version',{timeout:60000},async t=>{
 const dir=fs.mkdtempSync(join(tmpdir().includes('#')?process.cwd():tmpdir(),'.247-inbox-'))
 const root=join(dir,'source')
 fs.mkdirSync(root)
 let app
 t.after(async()=>{
  if(app?.exitCode===null&&app.kill())await once(app,'exit')
  await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:150})
 })
 const portProbe=createServer().listen(0,'127.0.0.1')
 await once(portProbe,'listening')
 const port=portProbe.address().port
 await new Promise(resolve=>portProbe.close(resolve))
 const start=async()=>{
  app=spawn(process.execPath,['server.js'],{env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,PORT:String(port),BIND:'127.0.0.1',DATA_DIR:dir,MEDIA_LIBRARY_DIRS:root},stdio:['ignore','pipe','inherit']})
  await once(app.stdout,'data')
 }
 await start()
 async function api(path,payload,headers={}){
  const response=await fetch('http://127.0.0.1:'+port+'/api/'+path,payload?{method:'POST',headers:{'X-247':'1',...headers},body:Buffer.isBuffer(payload)?payload:JSON.stringify(payload)}:{})
  const data=await response.json()
  if(!response.ok)throw Error(data.error)
  return data
 }
 const source=join(root,'Source.mp4')
 execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=320x180:r=30:d=18','-f','lavfi','-i','anullsrc=r=48000:cl=stereo:d=18','-c:v','libx264','-g','30','-threads','2','-preset','ultrafast','-c:a','aac',source])
 const bytes=fs.readFileSync(source)
 const {conform}=await import('../src/conform.mjs')
 const base=join(root,'Base.mp4')
 await conform(source,base)
 await api('upload',fs.readFileSync(base),{'X-Name':'Existing'})
 const other=join(root,'Next.mp4')
 execFileSync('ffmpeg',['-v','error','-i',base,'-t','7','-c','copy',other])
 await api('upload',fs.readFileSync(other),{'X-Name':'Scheduled'})
 await api('start',{test:true})
 await delay(900)
 const original=(await api('state')).jobs[0].started
 const {id}=await api('transfer',{action:'begin',name:'Private original',size:bytes.length,preset:'review'})
 await assert.rejects(api('transfer',{action:'begin',name:'Private original',size:bytes.length,preset:'original'}))
 await api('chunk',bytes,{'X-Id':id,'X-Offset':'0','X-Hash':createHash('sha256').update(bytes).digest('hex')})
 await api('transfer',{action:'finish',id})
 const act=(action,fields={})=>api('archive',{id,action,...fields})
 const read=async()=> (await api('archive')).inbox.find(x=>x.id===id)
 assert.equal((await read()).source,'Upload')
 await act('scan',{seconds:2})
 assert.ok((await read()).suggestions.length)
 const keeps=[{start:1,end:3},{start:5,end:7},{start:9,end:11}]
 await act('prepare',{keeps,name:'Edited',game:'Travel'})
 const edit=(await read()).edit
 assert.ok(Math.abs(edit.duration-6)<.15)
 assert.deepEqual(edit.keeps,keeps)
 for(const path of ['state','public/guide','manifest']){
  const data=JSON.stringify(await api(path))
  assert.ok(!data.includes('Private original')&&!data.includes('Edited')&&!data.includes(edit.token))
 }
 await assert.rejects(act('approve',{token:edit.token}))
 await assert.rejects(act('approve',{authorized:true,token:'stale'}))
 assert.equal((await api('state')).videos.length,2)
 const approval={authorized:true,token:edit.token}
 await act('approve',approval)
 await assert.rejects(act('approve',approval))
 const s=await api('state')
 assert.equal(s.jobs[0].started,original)
 assert.equal(s.jobs[0].retries,0)
 assert.deepEqual(s.videos.map(x=>x.name),['Existing','Scheduled','Edited'])
 assert.equal(s.videos[2].game,'Travel')
 assert.equal(s.audience.nowPlaying.name,'Existing')
 assert.deepEqual(fs.readFileSync(join(dir,id+'.mp4')),bytes)
 const p=await api('program')
 assert.equal(p.offer,s.videos[2].id)
 await api('program',{action:'offer',id:p.offer,review:p.review})
 assert.deepEqual((await api('public/guide')).poll.options.map(x=>x.name),['Scheduled','Edited'])
 await api('public/vote',{choice:2})
 for(let n=0;n<85;n++){
  const now=await api('state')
  if(now.audience.nowPlaying?.name==='Edited')break
  await delay(250)
 }
 const after=await api('state')
 assert.equal(after.audience.nowPlaying.name,'Edited',JSON.stringify(after.events))
 assert.equal(after.jobs[0].started,original)
 assert.equal(after.jobs[0].retries,0)
 assert.equal(after.videos[0].name,'Edited')
 await api('stop',{})
 await act('batch',{root:0,files:['Source.mp4']})
 await assert.rejects(act('batch',{root:0,files:['../'+id+'.mp4']}))
 app.kill();await once(app,'exit')
 await start()
 assert.equal((await api('archive')).inbox.length,2)
 assert.equal((await api('state')).videos.length,3)
 assert.ok((await read()).approved)
 const cmd=async(action,data)=>api('program',{review:(await api('program')).review,action,...data})
 const ids=after.videos.map(v=>v.id)
 for(const [i,name] of ['Day','Night','Weekends'].entries())await cmd('save',{ids:ids.slice(i),name})
 const shows=(await api('program')).programs
 await cmd('load',{id:shows[1].id})
 assert.equal((await api('state')).videos.length,2)
 assert.equal((await api('program')).clips.length,3)
 await cmd('load',{id:shows[0].id})
 await api('output',{name:'A',url:'rtmp://127.0.0.1:12345/demo/a'})
 await api('output',{name:'B',url:'rtmp://127.0.0.1:12345/demo/b'})
 const send=async(action,data)=>api('desk',{action,review:(await api('desk')).review,...data})
 const desk=await api('desk')
 assert.ok(!JSON.stringify(desk).includes('rtmp://'))
 await send('output',{id:desk.outputs[1].id,rate:2500})
 await assert.rejects(api('start',{test:true}),/Prepare missing/)
 assert.equal((await send('prepare',{rate:2500})).created,3)
 assert.equal((await send('prepare',{rate:2500})).reused,3)
 await api('start',{test:true})
 // Like supervisor.js, use output timestamps on stream-copy builds of
 // FFmpeg that omit frame counts. Require progress from both publishers.
 async function waitForPublishers(previous){
  const deadline=performance.now()+8000
  for(;;){
   const state=await api('state')
   assert.equal(state.jobs.length,2)
   for(const [i,job] of state.jobs.entries()){
    assert.equal(job.retries,0)
    if(previous)assert.equal(job.started,previous.jobs[i].started)
   }
   if(state.queueEditable&&state.jobs.every(({status,frame,outputUs},i)=>{
    const before=previous?.jobs[i]
    return status==='running'&&(frame>0?frame>(before?.frame??0):outputUs>(before?.outputUs??0))
   }))return state
   assert.ok(performance.now()<deadline,JSON.stringify({
    queueEditable:state.queueEditable,
    publishers:state.jobs.map(({status,frame,outputUs,retries})=>({status,frame,outputUs,retries}))
   }))
   await delay(100)
  }
 }
 const multi=await waitForPublishers()
 const poll=await api('audience/poll',{auto:true})
 await api('public/vote',{choice:2})
 await api('audience/apply',{})
 for(let n=0;n<55&&(await api('state')).videos[0].id!==poll.poll.options[1].id;n++)await delay(200)
 const voted=await api('state')
 assert.equal(voted.videos[0].id,poll.poll.options[1].id)
 assert.equal(voted.audience.nowPlaying.id,voted.videos[0].id)
 const readVersions=()=>fs.readFileSync(join(dir,'quality-2500','queue.txt'),'utf8')
 const beforeEdit=readVersions()
 await api('move',{id:voted.videos[1].id,front:true})
 await api('queue',{review:(await api('state')).review,when:'now'})
 for(let n=0;n<45&&(await api('state')).relay.pending;n++)await delay(200)
 const edited=await api('state')
 assert.equal(edited.audience.nowPlaying.id,voted.videos[1].id)
 assert.notEqual(readVersions(),beforeEdit)
 assert.ok(edited.jobs.every((j,i)=>j.started===multi.jobs[i].started&&!j.retries))
 await waitForPublishers(edited)
 await api('stop',{})
 // Stop initiates shutdown. Let both publishers release their recordings
 // before the cleanup hook terminates the server and removes this library.
 for(let n=0;n<80&&(await api('state')).jobs.length;n++)await delay(100)
 assert.equal((await api('state')).jobs.length,0)
})

test('selection intervals require chronological, bounded, finite keeps',()=>{
 for(const ranges of [[],[{start:-1,end:3}],[{start:1,end:2},{start:1.5,end:3}],[{start:1,end:Infinity}],[{start:1,end:7}]]){
  assert.throws(()=>keepRanges(ranges,5))
 }
})

test('review edits preserve playback, hold drafts per recording and guard section boundaries',async()=>{
 const source=fs.readFileSync(new URL('../public/archive.js',import.meta.url),'utf8')
 // Exercise the actual editor with only the element operations it needs.
 const controls=new Map(),inputs=new Map(),drafts=new Map()
 const el=tag=>({
  tag,children:[],append(...nodes){this.children.push(...nodes)},
  replaceChildren(...nodes){this.children=nodes},
  get lastElementChild(){return this.children.at(-1)},
  querySelector(key){return this.children.find(node=>node.tag===key)},
  play(){this.paused=false},pause(){this.paused=true},focus(){},
  set src(value){this.loads=(this.loads||0)+1;this.currentTime=0}
 })
 const box=(...nodes)=>{const row=el('div');row.append(...nodes);return row}
 const editor=runInNewContext(source.slice(source.indexOf(' function editor('),source.indexOf(' function playlists('))+'\neditor',{
  drafts,el,box,panel:box,sub:()=>el('p'),media:id=>id,duration:String,
  input:value=>({...el('input'),value}),field:(key,node)=>{inputs.set(key,node);return node},
  button:(name,click)=>{const btn={click};controls.set(name,btn);return btn},
  check:()=>({}),checked:()=>false
 })
 const recording={id:'a',name:'Original',duration:10}
 const view=editor(recording),player=view.querySelector('video')
 assert.equal(controls.get('Add section').disabled,true)
 player.currentTime=4
 inputs.get('Replay title').value='New title'
 view.oninput()
 assert.equal(player.currentTime,4)
 inputs.get('To (s)').valueAsNumber=5
 inputs.get('To (s)').oninput()
 view.oninput()
 assert.equal(controls.get('Add section').disabled,false)
 await controls.get('Play').click()
 player.currentTime=5
 player.ontimeupdate()
 assert.equal(player.paused,true)
 controls.get('Add section').click()
 assert.equal(controls.get('Add section').disabled,true)
 assert.equal(keepRanges(drafts.get('a').keeps,10).length,2)
 editor({...recording,id:'b'})
 assert.equal(inputs.get('Replay title').value,'Original')
 const restored=editor(recording)
 assert.equal(inputs.get('Replay title').value,'New title')
 inputs.get('From (s)').valueAsNumber=4
 inputs.get('From (s)').oninput()
 restored.oninput()
 assert.equal(controls.get('Prepare replay').disabled,true)
})

test('watch drains new discoveries only, tracks missing results and keeps failed imports manual',async()=>{
 const state={videos:[{twitchId:'saved'}]}
 const pulled=[]
 let page=['old']
 const archive=createArchive({state,save(){},diskFree:()=>30e9,note(){},
  fetchVods:async()=>({user:{login:'channel'},videos:page.map(id=>({id,title:id,createdAt:new Date(Date.now()+500).toISOString()}))}),
  ingest:async id=>{pulled.push(id);return {added:id!=='gone'}}})
 await assert.rejects(archive.action({action:'watch',login:'channel'}))
 await archive.action({action:'watch',login:'channel',authorized:true})
 await delay(10)
 page=['new','gone','saved','another']
 state.archiveWatch.due=0
 await archive.tick()
 assert.deepEqual(pulled,['another','gone','new'])
 assert.equal(archive.view().discovered.find(x=>x.id==='old').present,false)
 assert.equal(archive.view().discovered.find(x=>x.id==='gone').status,'Retry manually')
 state.archiveWatch.due=0
 await archive.tick()
 assert.equal(pulled.length,3)
})

import {createProgram} from '../src/program.mjs'
import {createAudience} from '../src/audience.mjs'
test('votes respect repeat protection, game groups, ties, stale positions and session stop',()=>{
 const videos=['A','B','C','D','E'].map((id,i)=>({id,name:id,duration:120,game:i===2?'B':id}))
 videos[1].lastAiredAt=Date.now()
 const state={videos},r={current:videos[0],running:true,editable:true,review:'a',position:1,occurrence:1,remaining:90000}
 const audience=createAudience({getState:()=>({videos,playout:videos,clipPosition:r.position})})
 const requested=[]
 const program=createProgram({state,save(){},runtime:()=>r,audience,note(){},switchAtEnd:list=>requested.push(list[0].id)})
 const open=()=>program.open({auto:true,games:true,since:Date.now()-60000})
 assert.deepEqual(open().options.map(v=>v.id),['C','D'])
 assert.equal(program.finish().winner,null)
 open();audience.vote(1,'a');audience.vote(2,'b')
 assert.equal(program.finish().winner,null)
 open();audience.vote(1,'a');r.occurrence++
 assert.throws(()=>program.finish(),/Playback changed/)
 program.command({action:'automation',review:r.review,seconds:10,games:true,cooldown:1,vote:true})
 program.tick()
 audience.vote(2,'a')
 program.tick(Date.now()+11000)
 assert.deepEqual(requested,['D'])
 program.clear()
 assert.equal(program.view().policy,null)
})

import {createDesk} from '../src/operations.mjs'
import {parseKickChatMessage,parseYouTubeChatItem} from '../src/platforms.mjs'
test('title sync only for a confirmed sender after opt-in, separate recovery evidence and private chat',async t=>{
 const dir=fs.mkdtempSync(join(tmpdir(),'desk-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const calls=[]
 const state={outputs:[{id:'id',url:'rtmps://live.twitch.tv/app/example'}]}
 const desk=createDesk({dir,state,save(){},credentials:{clientId:'app',broadcasterId:'42',accessToken:'secret'},
  request:async(url,o)=>{calls.push(JSON.parse(o.body));return {ok:true}}})
 const job={outputId:'id',status:'running',updated:10000},args={jobs:[job],clip:{id:'c',gameId:'2',name:'Show'},began:10000}
 desk.tick(args,10000)
 desk.command({action:'output',id:'id',rate:0,sync:true})
 desk.tick({...args,testing:true},10000)
 desk.tick({...args,live:true},10000)
 desk.tick({...args,began:11000},11000)
 assert.equal(calls.length,0)
 desk.tick(args,11000)
 await delay(1)
 desk.tick(args,11001)
 assert.deepEqual(calls,[{title:'[Rerun] Show',game_id:'2'}])
 job.status='waiting';desk.tick(args,12000)
 job.status='running';job.updated=16000;desk.tick(args,16000)
 desk.sample(job,true,19000)
 const history=desk.view().history
 assert.equal(history[0].afterMs,3000)
 assert.equal(history[1].outageMs,4000)
 assert.ok(!JSON.stringify(desk.view()).includes('secret'))
 desk.command({action:'listen',enabled:true})
 parseKickChatMessage({event:'App\\Events\\ChatMessageEvent',data:{sender:{slug:'a'},content:'Hello'}},msg=>desk.receive({...msg,platform:'kick'}))
 parseYouTubeChatItem({snippet:{displayMessage:'Two'},authorDetails:{channelId:'a'}},msg=>desk.receive({...msg,platform:'youtube'}))
 assert.equal(desk.chat().messages.length,2)
 desk.command({action:'mute',id:1})
 assert.equal(desk.chat().messages[0].platform,'youtube')
 desk.command({action:'listen',enabled:false})
 assert.equal(desk.chat().messages.length,0)
 for(let i=0;desk.pending&&i<500;i++)await delay(10)
 assert.ok(!desk.pending&&desk.view().saved)
 assert.ok(!fs.readFileSync(join(dir,'delivery-history.json'),'utf8').includes('Hello'))
})

import {observer} from '../watch-channel.mjs'
test('independent observer detects a silent host, rejects unrelated traffic and reports recovery',async t=>{
 let now=0
 const status=[],token='x'.repeat(32)
 const {server,check}=observer(token,async e=>status.push(e.status),()=>now)
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 t.after(()=>server.close())
 const send=secret=>fetch('http://127.0.0.1:'+server.address().port+'/heartbeat',{method:'POST',headers:{Authorization:'Bearer '+secret},body:JSON.stringify({outputs:2,sending:2})})
 assert.equal((await send(token)).status,204)
 now=151000
 assert.equal((await send('wrong')).status,403)
 await check();await check()
 await send(token)
 assert.deepEqual(status,['sending','missing','sending'])
})

import {verify} from '../src/supervisor.js'
test('a healthy but unrelated receiver picture is flagged separately from audio and video progress',async t=>{
 const dir=fs.mkdtempSync(join(tmpdir(),'sample-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}))
 for(const color of ['black','white'])execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c='+color+':s=160x90:r=25:d=8','-f','lavfi','-i','sine=d=8','-c:v','libx264','-threads','2','-c:a','aac',join(dir,color+'.mp4')])
 const job={monitor:join(dir,'white.mp4'),status:'running',history:[],issues:[]}
 verify(job,()=>{},{path:join(dir,'black.mp4'),start:0,current:()=>true,report:()=>{}})
 for(let i=0;i<75&&job.picture!=='different';i++)await delay(100)
 assert.equal(job.delivery,'confirmed')
 assert.equal(job.picture,'different')
})

import {createRelay} from '../src/relay.js'
import {supervise} from '../src/supervisor.js'
import {probeAny} from '../src/conform.mjs'
import {renditions} from '../src/renditions.mjs'

test('two qualities stay on the same episode after one loopback receiver reconnects',{timeout:38000},async t=>{
 const dir=fs.mkdtempSync(join(tmpdir(),'versions-'))
 const children=[],readers=[],jobs=[]
 t.after(async()=>{
  for(const j of jobs)j.stop()
  for(const r of readers)r.stop()
  await Promise.all(children.map(async c=>{if(c.exitCode===null&&c.signalCode===null&&c.kill())await once(c,'exit')}))
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:8,retryDelay:250})
 })
 const digestFile=path=>createHash('sha256').update(fs.readFileSync(path)).digest('hex')
 const state={videos:[]}
 for(const id of ['dark','light']){
  const path=join(dir,id+'.mp4')
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=s=640x360:r=30:d=4','-f','lavfi','-i','sine=d=4','-vf','eq=brightness='+(id==='dark'?'-0.4':'0.4'),'-c:v','libx264','-threads','2','-preset','ultrafast','-crf','13','-g','30','-c:a','aac',path])
  const info=await probeAny(path)
  state.videos.push({id,profile:info.profile,digest:digestFile(path),frames:+info.v.nb_frames,duration:info.duration})
 }
 const versions=renditions({dir,state,digestFile,save(){}})
 await versions.prepare(2500)
 const folder=versions.queues(state.videos,[{rate:2500}]).get(2500)
 for(const v of state.videos){
  const copy=state.variants['2500-'+v.digest]
  assert.ok(copy.size<fs.statSync(join(dir,v.id+'.mp4')).size)
 }
 fs.writeFileSync(join(dir,'queue.txt'),state.videos.map(v=>"file '"+v.id+".mp4'").join('\n')+'\n')
 const urls=[]
 for(const i of [0,1]){
  const listener=createServer().listen(0,'127.0.0.1')
  await once(listener,'listening')
  urls.push('rtmp://127.0.0.1:'+listener.address().port+'/local/test')
  await new Promise(resolve=>listener.close(resolve))
 }
 const samples=[[],[]]
 function sink(i){
  const receiver=spawn('ffmpeg',['-nostdin','-v','error','-listen','1','-timeout','25','-analyzeduration','200000','-i',urls[i],'-threads','1','-vf','scale=2:2,format=gray','-fps_mode','passthrough','-f','rawvideo','pipe:1'],{stdio:['ignore','pipe','ignore']})
  receiver.stdout.on('data',b=>{
   const last=samples[i].at(-1),light=b.at(-1)>128
   if(!last||last.light!==light)samples[i].push({light,at:Date.now()})
  })
  children.push(receiver)
  return receiver
 }
 const waitFor=async predicate=>{
  for(let i=0;i<145;i++){if(predicate())return;await delay(100)}
  assert.fail('Missing receiver transition '+JSON.stringify(samples))
 }
 sink(0)
 const other=sink(1)
 await delay(450)
 for(const [i,path] of [dir,folder].entries()){
  const reader=createRelay(path,null,()=>{},[],30,state.videos)
  readers.push(reader)
  jobs.push(supervise({name:'loopback',url:urls[i]},path,reader,()=>{},()=>{},()=>{},30))
 }
 await waitFor(()=>samples.every(list=>list.length))
 other.kill()
 await once(other,'exit')
 samples[1]=[]
 sink(1)
 await waitFor(()=>jobs[1].retries>0&&samples[1].length>=2)
 const transition=samples[1].at(-1)
 await waitFor(()=>samples[0].some(s=>s.light===transition.light&&Math.abs(s.at-transition.at)<1800))
 assert.equal(jobs[0].retries,0)
})

test('a scheduled UTC block supersedes voting once, commits only after handoff and ignores conflicting times',()=>{
 const videos=['A','B','C'].map(id=>({id,name:id,duration:600,profile:'matched'}))
 const state={videos},r={current:videos[0],running:true,editable:true,review:'a',position:1,occurrence:1,remaining:120000}
 const audience=createAudience({getState:()=>({videos,playout:videos,clipPosition:1})})
 let requests=[]
 const program=createProgram({state,save(){},reset(){},runtime:()=>r,audience,note(){},switchAtEnd:list=>requests.push(list)})
 const then=new Date(Date.now()+120000)
 then.setUTCSeconds(0,0)
 const block={action:'save',name:'Night',ids:['C','B'],time:then.toISOString().slice(11,16),days:[then.getUTCDay()],review:'a'}
 program.command(block)
 assert.throws(()=>program.command({...block,name:'Duplicate'}),/already starts/)
 program.command({action:'automation',review:'a',blocks:true,vote:true,seconds:60,cooldown:0})
 program.tick()
 assert.equal(audience.active,true)
 program.tick(then.getTime())
 assert.equal(audience.active,false)
 assert.equal(state.videos[0].id,'A')
 assert.equal(requests.length,1)
 program.commit(requests[0])
 assert.deepEqual(state.videos.map(v=>v.id),['C','B'])
 assert.equal(state.shelf[0].id,'A')
 program.tick(then.getTime()+1000)
 assert.equal(requests.length,1)
})
