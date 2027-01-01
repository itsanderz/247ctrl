import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setImmediate as flush} from 'node:timers/promises'
import {createServices,serviceEnvironment,tikTokReader} from '../src/channel-services.mjs'
import {createEvents} from '../src/youtube-events.mjs'
import {createChatVoter} from '../src/platforms.mjs'
import {replaceReaders} from '../src/relay.js'
import {renditions} from '../src/renditions.mjs'
import {identity} from '../src/reliability.mjs'
import {withPlaybackPriority} from '../src/archive-search.mjs'

class WS{
 static latest
 constructor(url){WS.latest=this;this.url=url;this.listeners={};this.sent=[]}
 addEventListener(name,fn){this.listeners[name]=fn}
 emit(name,data){this.listeners[name]?.({data})}
 close(){this.emit('close')}
 send(message){this.sent.push(message)}
}

test('TikFinity local comments and commands ignore gifts, malformed frames and replayed events',()=>{
 const messages=[],commands=[],statuses=[]
 const listener=tikTokReader({WebSocketImpl:WS,receive:x=>messages.push(x),command:x=>commands.push(x),status:x=>statuses.push(x)})
 const ws=WS.latest
 assert.equal(ws.url,'ws://127.0.0.1:21213/')
 ws.emit('open')
 ws.emit('message','{')
 const push=(event,data)=>ws.emit('message',JSON.stringify({event,data}))
 const vote={msgId:'1',user:{uniqueId:'viewer'},comment:'!vote 2'}
 push('gift',vote);push('chat',vote);push('chat',vote)
 push('chat',{uniqueId:'other',comment:'Hello'})
 assert.equal(messages.length,2)
 assert.deepEqual(commands,[{type:'vote',user:'tiktok:viewer',choice:2}])
 listener.stop()
 push('chat',{uniqueId:'late',comment:'!vote 1'})
 assert.equal(messages.length,2)
 assert.deepEqual(statuses,['connecting','connected','off'])
})

test('Twitch tagged IRC retains the reply parent, room and command',()=>{
 const messages=[],votes=[]
 const reader=createChatVoter('example',{WebSocketImpl:WS,onMessage:x=>messages.push(x),onVote:x=>votes.push(x)})
 const id=randomUUID()
 WS.latest.emit('open')
 WS.latest.emit('message','@id='+id+';room-id=123 :viewer!example PRIVMSG #example :!vote 1\r\n')
 assert.deepEqual(messages,[{room:'123',remoteId:id,user:'viewer',text:'!vote 1'}])
 assert.equal(votes[0].choice,1)
 reader.stop()
})

test('replies use server-held identities, native threads and explicit one-room confirmation',async()=>{
 const config={TWITCH_CHAT_TOKEN:'twitch',TWITCH_CHAT_USER_ID:'12',KICK_CHAT_TOKEN:'kick',KICK_BROADCASTER_ID:'34',
  KICK_REPLY_CHANNEL:'channel',YOUTUBE_ACCESS_TOKEN:'google',TIKTOK_REPLY_ACTION:randomUUID()}
 const calls=[]
 const services=createServices({credentials:{clientId:'app'},config,request:async(url,options)=>{
  assert.equal(options.redirect,'error')
  calls.push({url,body:JSON.parse(options.body),auth:options.headers.Authorization})
  if(url.startsWith('http:'))return new Response(null,{status:204})
  return Response.json(url.includes('twitch')?{data:[{is_sent:true}]}:url.includes('kick')?{data:{is_sent:true}}:{id:'sent'})
 }})
 const messages=['twitch','kick','youtube','tiktok'].map((platform,id)=>({platform,id,user:'person',text:'private context',remoteId:randomUUID(),room:['123','channel','chat-id',null][id]}))
 const chat=()=>({reading:true,messages})
 const make=id=>({action:'reply',id,platform:messages[id].platform,text:'hello',confirm:true,requestId:randomUUID()})
 await assert.rejects(services.reply({...make(0),confirm:false},chat))
 await assert.rejects(services.reply({...make(2),platform:'kick'},chat))
 assert.equal(calls.length,0)
 for(const m of messages){
  const payload=make(m.id)
  const result=await services.reply(payload,chat)
  assert.equal(result.status,m.id===3?'Queued in Streamer.bot. Verify delivery in TikTok.':'Sent')
  await services.reply(payload,chat)
 }
 assert.equal(calls.length,4)
 assert.equal(calls[0].body.reply_parent_message_id,messages[0].remoteId)
 assert.equal(calls[1].body.reply_to_message_id,messages[1].remoteId)
 assert.equal(calls[2].body.snippet.textMessageDetails.messageText,'@person hello')
 assert.equal(calls[3].body.action.id,config.TIKTOK_REPLY_ACTION)
 assert.equal(calls[3].auth,undefined)
 await services.reply({...make(0),target:2,platform:'youtube'},chat)
 assert.equal(calls[4].body.snippet.textMessageDetails.messageText,'hello')
 assert.ok(!JSON.stringify(calls).includes('private context'))
 const stale=make(0)
 messages.shift()
 await assert.rejects(services.reply(stale,chat))
})

test('OAuth refresh is shared, credentials are removed and platform rejection is not a success',async()=>{
 const env={YOUTUBE_CLIENT_ID:'user',YOUTUBE_CLIENT_SECRET:'secret',YOUTUBE_REFRESH_TOKEN:'refresh',KICK_BROADCASTER_ID:'123',KICK_CHAT_TOKEN:'test',KICK_REPLY_CHANNEL:'here'}
 const config=serviceEnvironment(env)
 assert.deepEqual(env,{})
 let count=0
 const services=createServices({config,credentials:{},request:async(url,opts)=>{
  if(url.includes('oauth2')){count++;return Response.json({access_token:'refreshed',expires_in:3600})}
  if(url.includes('kick'))return Response.json({data:{is_sent:false}})
  assert.equal(opts.headers.Authorization,'Bearer refreshed')
  return Response.json({items:[]})
 }})
 await Promise.all([services.google('liveBroadcasts',{}),services.google('liveStreams',{})])
 assert.equal(count,1)
 const chat=()=>({reading:true,messages:[{platform:'kick',user:'viewer',id:1,room:'here'}]})
 await assert.rejects(services.reply({id:1,platform:'kick',requestId:randomUUID(),text:'hello',confirm:true},chat),/did not confirm/)
})

function fixture(){
 let now=Date.UTC(2030,1,1)
 const calls=[],runtime={testing:false,jobs:[]},state={outputs:[{id:'output',url:'rtmps://a.rtmp.youtube.com/live2/test-key'}]}
 const remote={active:false,match:true}
 const services=createServices({config:{YOUTUBE_ACCESS_TOKEN:'test'},credentials:{},request:async(url,opts)=>{
  const u=new URL(url),path=u.pathname.split('/').at(-1),params=u.searchParams,body=opts.body&&JSON.parse(opts.body)
  calls.push({path,method:opts.method,body})
  assert.equal(u.hostname,'youtube.googleapis.com')
  if(path==='liveStreams')return Response.json({items:[{id:'stream',cdn:{ingestionInfo:{streamName:remote.match?'test-key':'other'}},status:{streamStatus:remote.active?'active':'inactive'}}]})
  if(path==='liveBroadcasts'&&opts.method==='POST'){
   remote.event={...body,id:'abcdefghijk',status:{...body.status,lifeCycleStatus:'created'}}
   if(remote.lost)throw Error('lost response')
  }
  if(path==='bind'){
   if(remote.failBind)return new Response(null,{status:403})
   remote.event.contentDetails.boundStreamId=params.get('streamId')
   remote.event.status.lifeCycleStatus='ready'
  }
  if(path==='transition')remote.event.status.lifeCycleStatus=params.get('broadcastStatus')
  if(opts.method==='PUT')Object.assign(remote.event.snippet,body.snippet)
  if(opts.method==='GET')return Response.json({items:[remote.event]})
  if(opts.method==='DELETE')return new Response(null,{status:204})
  return Response.json(remote.event)
 }})
 const manager=createEvents({state,services,save(){},note(){},runtime:()=>runtime,clock:()=>now})
 const plan={start:new Date(now+60000).toISOString(),end:new Date(now+300000).toISOString(),privacy:'private',title:'Replay',kids:false,repeat:1}
 const current=()=>manager.view('output').event
 const act=(action,data)=>manager.command({id:'output',revision:current()?.revision,confirm:true,action,...data})
 const tick=async ms=>{now+=ms;manager.tick();await flush();await flush()}
 return {act,current,tick,plan,remote,runtime,state,calls,clock:()=>now}
}

test('YouTube matches a reusable destination, starts only with both signals and schedules the next event after completion',async()=>{
 const {act,current,tick,plan,remote,runtime,state,calls,clock}=fixture()
 await assert.rejects(act('schedule',{...plan,confirm:false}))
 await act('schedule',plan)
 assert.equal(current().bound,true)
 assert.ok(!JSON.stringify(state.youtubeEvents).includes('test-key'))
 assert.equal(current().stream,undefined)
 assert.equal(remote.event.contentDetails.enableAutoStart,false)
 remote.active=true
 await tick(60000)
 assert.equal(remote.event.status.lifeCycleStatus,'ready')
 runtime.testing=true
 runtime.jobs=[{outputId:'output',updated:clock()+15000,status:'running'}]
 await tick(15000)
 runtime.testing=false
 remote.active=false
 await tick(0)
 assert.equal(remote.event.status.lifeCycleStatus,'ready')
 remote.active=true
 runtime.jobs[0].updated=clock()+15000
 await tick(15000)
 assert.equal(remote.event.status.lifeCycleStatus,'live')
 await tick(210000)
 assert.equal(remote.event.status.lifeCycleStatus,'complete')
 runtime.jobs=[]
 remote.active=false
 await tick(60000)
 assert.equal(calls.filter(x=>x.path==='liveBroadcasts'&&x.method==='POST').length,2)
 assert.equal(current().start,Date.parse(plan.start)+86400000)
})

test('YouTube rejects mismatches, retains incomplete actions, never duplicates lost inserts and allows explicit recovery',async()=>{
 const {act,current,plan,remote,calls,tick}=fixture()
 remote.match=false
 await assert.rejects(act('schedule',plan),/matching/)
 assert.equal(current(),null)
 remote.match=true;remote.lost=true
 await assert.rejects(act('schedule',plan),/interrupted/)
 await tick(10000)
 await assert.rejects(act('schedule',plan))
 assert.equal(calls.filter(x=>x.method==='POST').length,1)
 await act('detach')
 remote.lost=false;remote.failBind=true
 await assert.rejects(act('schedule',plan))
 assert.equal(current().video,'abcdefghijk')
 remote.failBind=false
 await act('bind')
 await act('update',{...plan,title:'Revised'})
 assert.equal(remote.event.snippet.title,'Revised')
 remote.event.snippet.title='External edit'
 await act('refresh')
 assert.equal(current().paused,true)
 await act('cancel')
 assert.equal(current(),null)
})

test('Delivery counts distinct, current versions and checks both files on every refresh',async t=>{
 const dir=fs.mkdtempSync(join(tmpdir(),'delivery-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const v={id:'a',digest:'source',size:1,duration:2}
 const state={videos:[v,v],shelf:[{id:'b',duration:3}]}
 const versions=renditions({dir,state})
 const path=join(dir,'a.mp4')
 fs.writeFileSync(path,'a')
 for(const rate of [2500,4500]){
  const root=join(dir,'quality-'+rate)
  fs.mkdirSync(root)
  fs.writeFileSync(join(root,'copy.mp4'),'copy')
  const item={id:'copy',size:4,original:identity(dir,v).key}
  item.stamp=identity(root,item).key
  state.variants[rate+'-source']=item
 }
 const sync=t.mock.method(fs,'lstatSync')
 assert.deepEqual(await versions.stats(),[2500,4500].map(rate=>({
  rate,total:2,prepared:1,bytes:4,estimate:5*(rate+160)*125
 })))
 assert.equal(sync.mock.callCount(),0)
 sync.mock.restore()
 const prepared=async()=> (await versions.stats()).map(row=>row.prepared)
 fs.unlinkSync(join(dir,'quality-2500','copy.mp4'))
 assert.deepEqual(await prepared(),[0,1])
 const copy=state.variants['4500-source']
 copy.size++
 assert.deepEqual(await prepared(),[0,0])
 copy.size--
 fs.renameSync(path,join(dir,'previous.mp4'))
 fs.writeFileSync(path,'b')
 assert.deepEqual(await prepared(),[0,0])
})

test('Delivery limits overlapping polls and pauses new lookups for every playback check',async t=>{
 const videos=Array.from({length:12},(_,i)=>({id:'v'+i,size:1,duration:1}))
 const state={videos},versions=renditions({dir:'local',state})
 const stamp='1/2/1/3/4'
 for(const v of videos)state.variants['2500-'+v.id]={id:'copy'+v.id,size:1,stamp,original:stamp}
 const initial=Promise.withResolvers(),started=Promise.withResolvers(),batch=Promise.withResolvers()
 let calls=0,active=0,peak=0
 t.mock.method(fs.promises,'lstat',async(path,options)=>{
  if(++calls===4)started.resolve()
  peak=Math.max(peak,++active)
  await batch.promise
  active--
  return {dev:1n,ino:2n,size:1n,mtimeNs:3n,ctimeNs:4n,isFile:()=>options.bigint}
 })
 const start=withPlaybackPriority(()=>initial.promise)
 const first=versions.stats()
 await flush()
 assert.equal(calls,0)
 initial.resolve()
 await start
 await started.promise
 assert.equal(calls,4)
 const others=Array.from({length:8},()=>versions.stats())
 const a=Promise.withResolvers(),b=Promise.withResolvers()
 const checkA=withPlaybackPriority(()=>a.promise),checkB=withPlaybackPriority(()=>b.promise)
 batch.resolve()
 await flush()
 assert.equal(active,0)
 assert.equal(calls,4)
 a.resolve()
 await checkA
 await flush()
 assert.equal(calls,4)
 b.resolve()
 await checkB
 for(const rows of await Promise.all([first,...others]))assert.equal(rows[0].prepared,videos.length)
 assert.equal(peak,4)
 assert.equal(calls,2*2*videos.length)
})

test('a quality failing its warm-up or file commit never adopts half the queue',()=>{
 for(const failure of ['cold','commit','cancel']){
  const changes=[],members=[]
  let finish,gate
  const entries=[1,2].map(i=>({reader:{replace(path,commit,done,{group}){
   gate=group
   const m={ready:()=>failure!=='cold'||i===1,adopt:()=>changes.push(i),cancel:()=>done(false,true)}
   members.push(m);group.join(m)
  }}}))
  replaceReaders(entries,()=>{if(failure==='commit')throw Error('disk')},(...args)=>{finish=args},{when:'end'})
  if(failure==='cancel')members[0].cancel()
  else gate.switch()
  assert.deepEqual(changes,[])
  assert.deepEqual(finish,[false,failure==='cancel'])
 }
})

test('a pending file pass keeps all qualities together and rechecks readiness before adoption',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 for(const mode of ['now','end','time','cancel','late sibling','rollback','timeout','fast cancel']){
  const log=[],members=[]
  let gate,signal,resolve,checks=0
  const scan=new Promise(done=>{resolve=done})
  const entries=[1,2].map(i=>({reader:{replace(path,commit,done,{group}){
   gate=group
   const member={
    ready:()=>true,held:()=>true,
    cancel(){done(false,true)},
    pause:()=>log.push('pause '+i),resume:()=>log.push('resume '+i),
    adopt:()=>log.push('adopt '+i),release:()=>log.push('release '+i)
   }
   group.join(member)
   members.push(member)
  }}}))
  const when=mode==='now'||mode==='time'?mode:'end'
  replaceReaders(entries,finalize=>{
   finalize()
   if(mode==='rollback')throw Error('write failed')
  },(ok,cancel)=>log.push(ok?'saved':cancel?'cancelled':'rejected'),
  {when,at:Date.now(),validate:s=>{checks++;signal=s;return scan}})
  gate.switch()
  gate.switch()
  if(mode==='fast cancel')members[0].cancel()
  await flush()
  assert.equal(checks,mode==='fast cancel'?0:1)
  const paused=when==='now'?[]:['pause 1','pause 2']
  if(mode!=='fast cancel')assert.deepEqual(log,paused)
  if(mode==='late sibling')members[1].ready=()=>false
  if(mode==='cancel')members[1].cancel()
  if(mode==='timeout')t.mock.timers.tick(1001)
  resolve(()=>log.push('commit'))
  await flush()
  gate.switch()
  if(['now','end','time'].includes(mode)){
   assert.deepEqual(log,[...paused,'commit','adopt 1','adopt 2','saved','release 1','release 2'])
  }else{
   if(signal)assert.equal(signal.aborted,true)
   assert.deepEqual(log,[...paused,...(mode==='rollback'?['commit']:[]),
    'resume 1','resume 2',mode.endsWith('cancel')?'cancelled':'rejected'])
  }
 }
})
