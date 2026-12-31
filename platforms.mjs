// Native Twitch, YouTube & Kick broadcast helpers, zero-key ingest presets,
// Co-Op collective roster checking, and unified cross-platform chat listeners
// (Twitch IRC + Kick Pusher WebSocket + YouTube Live Chat API).

export const INGEST_PRESETS={
 twitch:{
  name:'Twitch',
  baseUrl:'rtmps://live.twitch.tv/app/',
  help:'Find your Primary Stream Key in Twitch Creator Dashboard → Settings → Stream.'
 },
 youtube:{
  name:'YouTube Live',
  baseUrl:'rtmps://a.rtmp.youtube.com/live2/',
  help:'Find your Stream Key in YouTube Studio → Go Live → Stream Settings.'
 },
 kick:{
  name:'Kick',
  baseUrl:'rtmps://fa723fc1b171.global-contribute.live-video.net/app/',
  help:'Find your Stream Key in Kick Creator Dashboard → Settings → Stream Key.'
 }
}

export function buildPresetUrl(platform,streamKey){
 const p=INGEST_PRESETS[platform]
 if(!p)throw Error('Unknown platform preset.')
 const key=String(streamKey||'').trim()
 if(!key||/\s/.test(key)||key.length<6||key.length>200)throw Error('Enter a valid stream key without spaces.')
 if(/^(rtmps?|srt):\/\//i.test(key))return key
 return p.baseUrl+key
}

async function twitchAppToken(clientId,clientSecret,request=fetch){
 const r=await request('https://id.twitch.tv/oauth2/token',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
  body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,grant_type:'client_credentials'})
 })
 if(!r.ok)throw Error('Twitch rejected app credentials.')
 const data=await r.json()
 return data.access_token
}

// Store a calendar date. Never infer the original air date from upload time or file mtime.
export function validAirDate(value){
 if(typeof value!=='string'||!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value))return false
 const ms=Date.parse(value+'T00:00:00Z')
 return ms<=Date.now()&&new Date(ms).toISOString().slice(0,10)===value
}
export function twitchAirDate(v){
 const stamp=v?.created_at
 if(typeof stamp!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(stamp)||!Number.isFinite(Date.parse(stamp)))return ''
 const date=stamp.slice(0,10)
 return validAirDate(date)?date:''
}

// Best effort only. A pasted VOD can be downloaded without Twitch credentials.
export async function fetchTwitchAirDate(id,clientId,clientSecret,request=fetch){
 if(!/^[1-9]\d{0,19}$/.test(id)||!clientId||!clientSecret)return ''
 const token=await twitchAppToken(clientId,clientSecret,request)
 const response=await request('https://api.twitch.tv/helix/videos?id='+id,{
  headers:{'Client-Id':clientId,Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(12000)
 })
 if(!response.ok)return ''
 const [v]=(await response.json()).data||[]
 return v?.id===id&&v.type==='archive'&&v.viewable==='public'?twitchAirDate(v):''
}

// Both callers request type=archive. Older responses can omit type, but an
// explicit highlight or upload must never be treated as a channel archive.
export function publicArchive(v,userId){
 return v?.user_id===userId&&v.viewable==='public'&&(v.type===undefined||v.type==='archive')&&
  typeof v.id==='string'&&/^[1-9]\d{0,19}$/.test(v.id)
}

// Visual VOD Picker: browse a broadcaster's recent public Twitch VODs with metadata.
export async function fetchTwitchVods(login,clientId,clientSecret,request=fetch){
 const clean=String(login||'').trim().toLowerCase().replace(/^@/,'')
 if(!/^[a-z0-9_]{1,25}$/.test(clean))throw Error('Enter a valid Twitch login.')
 if(!clientId||!clientSecret)throw Error('Configure TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET on the server to browse VODs.')
 const token=await twitchAppToken(clientId,clientSecret,request)
 const headers={'Client-Id':clientId,Authorization:'Bearer '+token}
 const uRes=await request('https://api.twitch.tv/helix/users?login='+encodeURIComponent(clean),{headers,redirect:'error',signal:AbortSignal.timeout(12000)})
 if(!uRes.ok)throw Error('Could not look up Twitch user.')
 const [user]=(await uRes.json()).data||[]
 if(!user||!/^\d+$/.test(user.id))throw Error('Twitch channel not found.')
 const vRes=await request('https://api.twitch.tv/helix/videos?user_id='+user.id+'&type=archive&first=20',{headers,redirect:'error',signal:AbortSignal.timeout(12000)})
 if(!vRes.ok)throw Error('Could not load Twitch archives.')
 const videos=(await vRes.json()).data||[]
 return {
  user:{id:user.id,login:user.login,displayName:user.display_name},
  videos:videos.filter(v=>publicArchive(v,user.id)).slice(0,20).map(v=>({
   id:v.id,title:v.title,duration:v.duration,createdAt:v.created_at,airDate:twitchAirDate(v),url:'https://www.twitch.tv/videos/'+v.id,viewCount:v.view_count
  }))
 }
}

// Co-Op Collective Roster check: returns the first creator in a roster currently live.
export async function checkCoopRoster(logins,clientId,clientSecret,request=fetch){
 const clean=[...new Set((logins||[]).map(x=>String(x||'').trim().toLowerCase().replace(/^@/,'')).filter(x=>/^[a-z0-9_]{1,25}$/.test(x)))].slice(0,20)
 if(!clean.length)return {liveCreator:null,checked:0}
 if(!clientId||!clientSecret)throw Error('Configure Twitch app credentials to monitor a Co-Op roster.')
 const token=await twitchAppToken(clientId,clientSecret,request)
 const qs=clean.map(l=>'user_login='+encodeURIComponent(l)).join('&')
 const r=await request('https://api.twitch.tv/helix/streams?'+qs,{
  headers:{'Client-Id':clientId,Authorization:'Bearer '+token},
  redirect:'error',signal:AbortSignal.timeout(12000)
 })
 if(!r.ok)throw Error('Twitch roster check failed.')
 const streams=(await r.json()).data||[]
 const first=streams[0]||null
 return {
  liveCreator:first?{login:first.user_login,displayName:first.user_name,title:first.title,game:first.game_name}:null,
  checked:clean.length
 }
}

// Native Twitch Broadcast Automation (requires broadcaster OAuth token).
export async function syncTwitchMetadata({broadcasterId,accessToken,clientId,title,gameId,rerunPrefix=true},request=fetch){
 const finalTitle=(rerunPrefix&&!/^\[rerun\]/i.test(title)?'[Rerun] ':'')+String(title||'Replay').slice(0,130)
 const body={title:finalTitle,...(gameId?{game_id:String(gameId)}:{})}
 const r=await request('https://api.twitch.tv/helix/channels?broadcaster_id='+encodeURIComponent(broadcasterId),{
  method:'PATCH',redirect:'error',signal:AbortSignal.timeout(12000),
  headers:{'Client-Id':clientId,Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},
  body:JSON.stringify(body)
 })
 if(!r.ok)throw Error('Twitch rejected channel title update ('+r.status+').')
 return {title:finalTitle}
}

export async function startTwitchRaid({fromBroadcasterId,toBroadcasterId,accessToken,clientId},request=fetch){
 const r=await request('https://api.twitch.tv/helix/raids?from_broadcaster_id='+encodeURIComponent(fromBroadcasterId)+'&to_broadcaster_id='+encodeURIComponent(toBroadcasterId),{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
  headers:{'Client-Id':clientId,Authorization:'Bearer '+accessToken}
 })
 if(!r.ok)throw Error('Twitch raid request failed ('+r.status+').')
 return {ok:true}
}

// YouTube 12-hour archive lifecycle guard (from research: YouTube may not archive >12h streams).
export function youtubeLifecycleStatus(startedAt,now=Date.now()){
 if(!startedAt)return {hours:0,warning:false,message:''}
 const hours=(now-startedAt)/3600000
 if(hours>=11.5)return {hours:+hours.toFixed(2),warning:true,message:'Approaching YouTube’s 12-hour archive limit. Rotate or restart the broadcast if you want YouTube to keep a VOD.'}
 return {hours:+hours.toFixed(2),warning:false,message:''}
}

// Shared platform-agnostic chat command parser (!vote 1/2, !rate 1-5, !fire/!hype/!love/!laugh/!gg).
export function parseChatCommand(text,user='viewer'){
 const cleanText=String(text||'').trim()
 const cleanUser=String(user||'viewer').trim().toLowerCase().slice(0,64)||'viewer'
 const v=/^!vote\s+([12])\b/i.exec(cleanText)
 if(v)return {type:'vote',user:cleanUser,choice:Number(v[1])}
 const r=/^!rate\s+([1-5])(?:\/5)?\b/i.exec(cleanText)
 if(r)return {type:'rate',user:cleanUser,stars:Number(r[1])}
 const rx=/^!(fire|hype|love|laugh|gg)\b/i.exec(cleanText)
 if(rx){
  const k=rx[1].toLowerCase()==='gg'?'hype':rx[1].toLowerCase()
  return {type:'react',user:cleanUser,kind:k}
 }
 return null
}

// Zero-OAuth Anonymous Twitch IRC parser.
export function parseTwitchChatCommand(raw){
 const m=/^:([a-z0-9_]+)![^ ]+ PRIVMSG #[a-z0-9_]+ :(.+)$/i.exec(String(raw||'').trim())
 if(!m)return null
 return parseChatCommand(m[2],m[1])
}

export function parseTwitchVoteLine(raw){
 const cmd=parseTwitchChatCommand(raw)
 return cmd?.type==='vote'?{user:cmd.user,choice:cmd.choice}:null
}

// Parse Kick Pusher WebSocket ChatMessageEvent payload.
export function parseKickChatMessage(rawFrame,onMessage){
 let frame
 try{frame=typeof rawFrame==='string'?JSON.parse(rawFrame):rawFrame}catch{return null}
 if(!frame||frame.event!=='App\\Events\\ChatMessageEvent')return null
 let payload=frame.data
 if(typeof payload==='string'){
  try{payload=JSON.parse(payload)}catch{return null}
 }
 const user=payload?.sender?.slug||payload?.sender?.username||'kick_viewer'
 if(payload?.content)onMessage?.({user,text:payload.content,remoteId:payload.id})
 return parseChatCommand(payload?.content||'',user)
}

// Parse YouTube Live Chat API item into a unified command.
export function parseYouTubeChatItem(item,onMessage){
 const text=item?.snippet?.displayMessage||item?.snippet?.textMessageDetails?.messageText||''
 const user=item?.authorDetails?.channelId||item?.authorDetails?.displayName||'yt_viewer'
 if(text)onMessage?.({user,text,display:item?.authorDetails?.displayName,remoteId:item.id})
 return parseChatCommand(text,user)
}

export function createChatVoter(channel,{onVote,onRate,onReact,onMessage,onStatus,WebSocketImpl=globalThis.WebSocket}={}){
 const clean=String(channel||'').trim().toLowerCase().replace(/^@/,'')
 if(!/^[a-z0-9_]{1,25}$/.test(clean))throw Error('Enter a valid Twitch channel login for chat voting.')
 if(typeof WebSocketImpl!=='function')throw Error('WebSocket runtime unavailable.')
 let ws=null,stopped=false,retryTimer=null,tries=0

 function connect(){
  if(stopped)return
  onStatus?.('connecting')
  ws=new WebSocketImpl('wss://irc-ws.chat.twitch.tv:443')
  ws.addEventListener('open',()=>{
   tries=0
   const nick='justinfan'+Math.floor(10000+Math.random()*89999)
   ws.send('PASS SCHMOOPIIE\r\n')
   ws.send('NICK '+nick+'\r\n')
   ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands\r\n')
   ws.send('JOIN #'+clean+'\r\n')
   onStatus?.('connected')
  })
  ws.addEventListener('message',ev=>{
   const lines=String(ev.data||'').split('\r\n')
   for(const line of lines){
    if(line.startsWith('PING')){try{ws.send('PONG :tmi.twitch.tv\r\n')}catch{};continue}
    if(stopped)return
    const prefix=line.startsWith('@')?line.indexOf(' '):-1
    const tags=new URLSearchParams(line.slice(1,prefix).replaceAll(';','&'))
    const raw=line.slice(prefix+1)
    const m=/^:([a-z0-9_]+)![^ ]+ PRIVMSG #([a-z0-9_]+) :(.+)$/i.exec(raw)
    if(!m||m[2].toLowerCase()!==clean)continue
    onMessage?.({user:m[1],text:m[3],room:prefix>0?tags.get('room-id'):null,remoteId:prefix>0?tags.get('id'):null})
    const cmd=parseTwitchChatCommand(raw)
    if(!cmd)continue
    if(cmd.type==='vote')onVote?.({user:cmd.user,choice:cmd.choice})
    else if(cmd.type==='rate')onRate?.({user:cmd.user,stars:cmd.stars})
    else if(cmd.type==='react')onReact?.({user:cmd.user,kind:cmd.kind})
   }
  })
  ws.addEventListener('close',()=>{
   if(stopped)return
   onStatus?.('reconnecting')
   const delay=Math.min(30000,2000*(2**Math.min(4,tries++)))
   retryTimer=setTimeout(connect,delay)
  })
  ws.addEventListener('error',()=>{try{ws.close()}catch{}})
 }

 connect()
 return {
  channel:clean,
  stop(){
   stopped=true
   clearTimeout(retryTimer)
   try{ws?.close()}catch{}
   onStatus?.('stopped')
  }
 }
}

// Zero-OAuth Kick Pusher WebSocket Chat Listener (accepts numeric chatroom ID or channel slug).
export function createKickChatVoter(channelOrId,{onVote,onRate,onReact,onMessage,onStatus,WebSocketImpl=globalThis.WebSocket,request=fetch}={}){
 const clean=String(channelOrId||'').trim().toLowerCase().replace(/^@/,'')
 if(!/^[a-z0-9_-]{1,36}$/.test(clean))throw Error('Enter a valid Kick channel slug or numeric chatroom ID.')
 if(typeof WebSocketImpl!=='function')throw Error('WebSocket runtime unavailable.')
 let ws=null,stopped=false,retryTimer=null,tries=0,chatroomId=/^\d+$/.test(clean)?clean:''

 async function resolveChatroom(){
  if(chatroomId)return chatroomId
  const r=await request('https://kick.com/api/v2/channels/'+encodeURIComponent(clean),{
   headers:{Accept:'application/json','User-Agent':'247ctrl/0.9'},
   redirect:'error',signal:AbortSignal.timeout(10000)
  })
  if(!r.ok)throw Error('Kick channel lookup failed ('+r.status+').')
  const d=await r.json()
  const id=d?.chatroom?.id
  if(!id)throw Error('Kick chatroom ID not found.')
  chatroomId=String(id)
  return chatroomId
 }

 async function connect(){
  if(stopped)return
  onStatus?.('connecting')
  try{
   const id=await resolveChatroom()
   if(stopped)return
   ws=new WebSocketImpl('wss://ws-us2.pusher.com/app/32cbd69e4b950bf97679?protocol=7&client=js&version=8.4.0&flash=false')
   ws.addEventListener('open',()=>{
    tries=0
    ws.send(JSON.stringify({event:'pusher:subscribe',data:{auth:'',channel:`chatrooms.${id}.v2`}}))
    onStatus?.('connected')
   })
   ws.addEventListener('message',ev=>{
    const raw=String(ev.data||'')
    try{
     const parsed=JSON.parse(raw)
     if(parsed.event==='pusher:ping'){ws.send(JSON.stringify({event:'pusher:pong',data:{}}));return}
     if(stopped)return
     const cmd=parseKickChatMessage(parsed,msg=>onMessage?.({...msg,room:clean}))
     if(!cmd)return
     if(cmd.type==='vote')onVote?.({user:cmd.user,choice:cmd.choice})
     else if(cmd.type==='rate')onRate?.({user:cmd.user,stars:cmd.stars})
     else if(cmd.type==='react')onReact?.({user:cmd.user,kind:cmd.kind})
    }catch{}
   })
   ws.addEventListener('close',()=>{
    if(stopped)return
    onStatus?.('reconnecting')
    const delay=Math.min(30000,2000*(2**Math.min(4,tries++)))
    retryTimer=setTimeout(connect,delay)
   })
   ws.addEventListener('error',()=>{try{ws.close()}catch{}})
  }catch{
   if(stopped)return
   onStatus?.('reconnecting')
   const delay=Math.min(30000,3000*(2**Math.min(4,tries++)))
   retryTimer=setTimeout(connect,delay)
  }
 }

 void connect()
 return {
  channel:clean,
  stop(){
   stopped=true
   clearTimeout(retryTimer)
   try{ws?.close()}catch{}
   onStatus?.('stopped')
  }
 }
}

// YouTube Live Chat API Listener (accepts either a liveChatId or 11-char YouTube Video ID).
export function createYouTubeChatVoter(videoOrChatId,{apiKey='',google,onVote,onRate,onReact,onMessage,onStatus,request=fetch,pollIntervalMs=5000}={}){
 const clean=String(videoOrChatId||'').trim()
 if(!/^[a-zA-Z0-9._-]{8,140}$/.test(clean))throw Error('Enter a valid YouTube Video ID or Live Chat ID.')
 if(!apiKey&&!google){
  onStatus?.('needs-api-key')
  return {channel:clean,stop(){onStatus?.('stopped')}}
 }
 let stopped=false,timer=null,pageToken='',liveChatId=clean.length===11?'':clean
 const seen=new Set()

 async function read(path,params){
  if(google)return google(path,params)
  const u='https://www.googleapis.com/youtube/v3/'+path+'?'+new URLSearchParams({...params,key:apiKey})
  const r=await request(u,{redirect:'error',signal:AbortSignal.timeout(10000)})
  if(!r.ok)throw Error('YouTube chat lookup failed.')
  return r.json()
 }
 async function resolveChatId(){
  if(liveChatId)return liveChatId
  const d=await read('videos',{part:'liveStreamingDetails',id:clean})
  const cid=d?.items?.[0]?.liveStreamingDetails?.activeLiveChatId
  if(!cid)throw Error('No active YouTube live chat found for that video.')
  liveChatId=cid
  return liveChatId
 }

 async function poll(){
  if(stopped)return
  let nextDelay=pollIntervalMs
  try{
   const cid=await resolveChatId()
   if(stopped)return
   const d=await read('liveChat/messages',{liveChatId:cid,part:'snippet,authorDetails',...(pageToken?{pageToken}:{})})
   if(stopped)return
   onStatus?.('connected')
   pageToken=d.nextPageToken||pageToken
   nextDelay=Math.max(1500,Math.min(30000,Number(d.pollingIntervalMillis)||pollIntervalMs))
   for(const item of d.items||[]){
    const id=item.id
    if(id&&seen.has(id))continue
    if(id){seen.add(id);if(seen.size>500)seen.delete(seen.values().next().value)}
    if(stopped)return
    const cmd=parseYouTubeChatItem(item,msg=>onMessage?.({...msg,room:cid}))
    if(!cmd)continue
    if(cmd.type==='vote')onVote?.({user:cmd.user,choice:cmd.choice})
    else if(cmd.type==='rate')onRate?.({user:cmd.user,stars:cmd.stars})
    else if(cmd.type==='react')onReact?.({user:cmd.user,kind:cmd.kind})
   }
  }catch{
   if(!stopped)onStatus?.('reconnecting')
   nextDelay=Math.min(30000,pollIntervalMs*2)
  }
  if(!stopped)timer=setTimeout(poll,nextDelay)
 }

 onStatus?.('connecting')
 void poll()
 return {
  channel:clean,
  stop(){
   stopped=true
   clearTimeout(timer)
   onStatus?.('stopped')
  }
 }
}

// Unified Cross-Platform Chat Hub: runs Twitch + Kick + YouTube simultaneously into one room.
export function createChatHub({twitchChannel='',kickChannel='',youtubeChatId='',youtubeApiKey='',google,onVote,onRate,onReact,onMessage,onStatus,WebSocketImpl=globalThis.WebSocket,request=fetch}={}){
 const status={twitch:'',kick:'',youtube:''}
 const listeners=[]
 const emitStatus=()=>onStatus?.({...status})

 const bind=(platform,fn)=>{
  try{
   const inst=fn({
    onMessage:msg=>onMessage?.({...msg,platform}),
    onVote:({user,choice})=>onVote?.({platform,user:`${platform}:${user}`,choice}),
    onRate:({user,stars})=>onRate?.({platform,user:`${platform}:${user}`,stars}),
    onReact:({kind})=>onReact?.({platform,kind}),
    onStatus:st=>{status[platform]=st;emitStatus()}
   })
   listeners.push(inst)
  }catch{
   status[platform]='unavailable'
   emitStatus()
  }
 }

 if(twitchChannel)bind('twitch',cb=>createChatVoter(twitchChannel,{...cb,WebSocketImpl}))
 if(kickChannel)bind('kick',cb=>createKickChatVoter(kickChannel,{...cb,WebSocketImpl,request}))
 if(youtubeChatId)bind('youtube',cb=>createYouTubeChatVoter(youtubeChatId,{...cb,apiKey:youtubeApiKey,google,request}))

 return {
  key:JSON.stringify([twitchChannel,kickChannel,youtubeChatId,Boolean(youtubeApiKey)]),
  status:()=>({...status}),
  activeCount:()=>listeners.length,
  stop(){
   for(const l of listeners)try{l.stop()}catch{}
   status.twitch='';status.kick='';status.youtube=''
  }
 }
}
