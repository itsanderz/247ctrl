import {parseChatCommand} from './platforms.mjs'

const ensure=(ok,message)=>{if(!ok)throw Error(message)}
const numeric=value=>/^\d+$/.test(value)
const uuid=value=>/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)
const opts=()=>({redirect:'error',signal:AbortSignal.timeout(12000)})
const bearer=token=>({Authorization:'Bearer '+token,'Content-Type':'application/json'})

export function serviceEnvironment(env){
 const config={}
 for(const name of ['TWITCH_CHAT_USER_ID','TWITCH_CHAT_TOKEN','KICK_CHAT_TOKEN','KICK_BROADCASTER_ID','KICK_REPLY_CHANNEL',
  'YOUTUBE_ACCESS_TOKEN','YOUTUBE_REFRESH_TOKEN','YOUTUBE_CLIENT_ID','YOUTUBE_CLIENT_SECRET','TIKTOK_REPLY_ACTION']){
  config[name]=env[name]
  delete env[name]
 }
 return config
}

// Only the host can supply credentials or choose the bridge action. HTTP
// callers can select a recent message, never a URL or arbitrary channel ID.
export function createServices({config:c,credentials,request=fetch,clock=Date.now}){
 const oauth=!!(c.YOUTUBE_CLIENT_ID&&c.YOUTUBE_CLIENT_SECRET&&c.YOUTUBE_REFRESH_TOKEN)
 let token=c.YOUTUBE_ACCESS_TOKEN,expires=token?Infinity:0,refresh
 async function call(url,options){
  try{return await request(url,{...options,...opts()})}
  catch{throw Error('Connection interrupted. Check the platform before retrying.')}
 }
 async function auth(){
  if(token&&expires>clock())return token
  ensure(oauth,'Configure YouTube OAuth on this host.')
  refresh??=(async()=>{
   const res=await call('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
    grant_type:'refresh_token',refresh_token:c.YOUTUBE_REFRESH_TOKEN,client_id:c.YOUTUBE_CLIENT_ID,client_secret:c.YOUTUBE_CLIENT_SECRET
   })})
   const grant=res.ok&&await res.json()
   ensure(grant?.access_token,'YouTube authorization failed. Check the refresh token.')
   expires=clock()+Math.max(1,Number(grant.expires_in||3600)-90)*1000
   return token=grant.access_token
  })().finally(()=>{refresh=null})
  return refresh
 }
 async function google(resource,params,method='GET',payload,guard=()=>true){
  const access=await auth()
  ensure(guard(),'The reviewed action is no longer current.')
  const res=await call('https://youtube.googleapis.com/youtube/v3/'+resource+'?'+new URLSearchParams(params),
   {method,headers:bearer(access),body:payload&&JSON.stringify(payload)})
  if(res.status===401&&oauth)expires=0
  ensure(res.ok,'YouTube rejected the request ('+res.status+'). Check account permissions and event status.')
  return res.status===204?{}:res.json()
 }
 const twitchToken=c.TWITCH_CHAT_TOKEN||credentials.accessToken
 const sender=c.TWITCH_CHAT_USER_ID||credentials.broadcasterId
 const youtube=!!(token||oauth)
 function available(m){
  switch(m.platform){
   case 'twitch':return !!(credentials.clientId&&twitchToken&&numeric(sender)&&numeric(m.room))
   case 'kick':return !!(c.KICK_CHAT_TOKEN&&numeric(c.KICK_BROADCASTER_ID)&&m.room&&m.room===c.KICK_REPLY_CHANNEL)
   case 'youtube':return !!(youtube&&m.room)
   case 'tiktok':return uuid(c.TIKTOK_REPLY_ACTION)
   default:return false
  }
 }
 const receipts=new Map()
 let sending=false
 async function reply(d,chat){
  ensure(d.confirm===true&&uuid(d.requestId),'Review and confirm the chat message.')
  if(receipts.has(d.requestId))return receipts.get(d.requestId)
  ensure(!sending,'Wait for your current reply.')
  const lookup=id=>chat().messages.find(x=>x.id===id)
  const source=lookup(d.id),target=lookup(d.target??d.id)
  ensure(chat().reading&&source&&target&&target.platform===d.platform&&available(target),'Chat changed or the destination is unavailable. Select a recent message.')
  const same=source.platform===target.platform
  ensure(!same||target.id===source.id,'Select the original message to reply in this chat.')
  const text=String(d.text||'').trim()
  ensure(text&&!/[\u0000-\u001f]/.test(text),'Write a single line of chat.')
  const native=same&&uuid(source.remoteId)&&['twitch','kick'].includes(target.platform)
  const message=same&&!native?'@'+String(source.display||source.user).replace(/^@/,'')+' '+text:text
  const limit={youtube:200,tiktok:150,twitch:500,kick:500}[target.platform]
  ensure([...message].length<=limit,'Keep the reply including the mention within '+limit+' characters.')
  const valid=()=>chat().reading&&lookup(source.id)?.platform===source.platform&&lookup(target.id)?.room===target.room
  const result={platform:target.platform,status:'Unconfirmed'}
  receipts.set(d.requestId,result)
  if(receipts.size>300)receipts.delete(receipts.keys().next().value)
  sending=true
  try{
   const post=(url,headers,data)=>call(url,{method:'POST',headers,body:JSON.stringify(data)})
   if(target.platform==='twitch'){
    const res=await post('https://api.twitch.tv/helix/chat/messages',{...bearer(twitchToken),'Client-Id':credentials.clientId},
     {broadcaster_id:target.room,sender_id:sender,message,...(native?{reply_parent_message_id:source.remoteId}:{})})
    ensure(res.ok&&(await res.json()).data?.[0]?.is_sent===true,'Twitch did not confirm sending. Check permissions or moderation.')
   }else if(target.platform==='kick'){
    const res=await post('https://api.kick.com/public/v1/chat',bearer(c.KICK_CHAT_TOKEN),
     {type:'user',broadcaster_user_id:Number(c.KICK_BROADCASTER_ID),content:message,...(native?{reply_to_message_id:source.remoteId}:{})})
    ensure(res.ok&&(await res.json()).data?.is_sent===true,'Kick did not confirm sending. Check the channel and chat permissions.')
   }else if(target.platform==='youtube'){
    const data=await google('liveChat/messages',{part:'snippet'},'POST',
     {snippet:{liveChatId:target.room,type:'textMessageEvent',textMessageDetails:{messageText:message}}},valid)
    ensure(data.id,'YouTube did not confirm sending.')
   }else{
    const res=await post('http://127.0.0.1:7474/DoAction',{'Content-Type':'application/json'},
     {action:{id:c.TIKTOK_REPLY_ACTION},args:{message}})
    ensure(res.status===204,'Streamer.bot did not accept the action.')
    result.status='Queued in Streamer.bot. Verify delivery in TikTok.'
    return result
   }
   result.status='Sent'
   return result
  }finally{sending=false}
 }
 return {google,youtube,available,reply}
}

export function tikTokReader({receive,command,status,WebSocketImpl=globalThis.WebSocket}){
 let ws,timer,closed=false,attempts=0
 const seen=new Set()
 function retry(){
  if(closed)return
  status('reconnecting')
  timer=setTimeout(connect,Math.min(30000,1000*2**Math.min(attempts++,5)))
  timer.unref?.()
 }
 function connect(){
  if(closed)return
  status('connecting')
  try{ws=new WebSocketImpl('ws://127.0.0.1:21213/')}catch{return retry()}
  const current=ws
  ws.addEventListener('open',()=>{if(!closed){attempts=0;status('connected')}})
  ws.addEventListener('message',e=>{
   if(closed||current!==ws||typeof e.data!=='string'||e.data.length>262144)return
   let packet
   try{packet=JSON.parse(e.data)}catch{return}
   if(packet?.event!=='chat')return
   const d=packet.data,user=d?.uniqueId||d?.user?.uniqueId,text=d?.comment
   if(typeof user!=='string'||!user||typeof text!=='string'||!text)return
   const id=d.msgId||d.common?.msgId
   if(id&&seen.has(String(id)))return
   if(id)seen.add(String(id))
   if(seen.size>500)seen.delete(seen.values().next().value)
   receive({platform:'tiktok',user,text})
   const cmd=parseChatCommand(text,'tiktok:'+user)
   if(cmd)command(cmd)
  })
  ws.addEventListener('error',()=>{try{current.close()}catch{}})
  ws.addEventListener('close',()=>{if(current===ws)retry()})
 }
 connect()
 return {stop(){closed=true;clearTimeout(timer);ws?.close();status('off')}}
}
