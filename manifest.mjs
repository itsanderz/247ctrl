// Portable secret-free Broadcast-as-Code manifest (channel.247.json).
// Enables zero-lock-in migration between laptop, self-hosted VPS, and Cloud,
// plus Federated Co-Op Network rosters, cross-platform chat handles, and geo affiliate tags.
// Never exports stream keys or OAuth tokens.

import {cleanAmazonTag,cleanUtmSource,cleanGeoTags} from './affiliate.mjs'

export function exportManifest(state){
 return {
  schema:'247ctrl.channel.v1',
  exportedAt:new Date().toISOString(),
  channel:{
   name:state.settings?.channelName||'247ctrl Channel',
   mainChannelUrl:state.settings?.mainChannelUrl||'',
   disclosure:state.settings?.disclosure||'[Rerun] Recorded earlier',
   bumpersEnabled:Boolean(state.settings?.bumpersEnabled),
   chatVotingChannel:state.settings?.chatVotingChannel||'',
   kickChatChannel:state.settings?.kickChatChannel||'',
   youtubeLiveChatId:state.settings?.youtubeLiveChatId||'',
   coopRoster:Array.isArray(state.settings?.coopRoster)?state.settings.coopRoster:[],
   amazonTag:state.settings?.amazonTag||'',
   amazonGeoTags:state.settings?.amazonGeoTags||{},
   utmSource:state.settings?.utmSource||''
  },
  playlist:(state.videos||[]).map(v=>({
   name:v.name,
   duration:v.duration,
   size:v.size,
   profile:v.profile,
   digest:v.digest||null,
   ...(v.twitchId?{twitchId:v.twitchId}:{})
  })),
  destinations:(state.outputs||[]).map(o=>({
   name:o.name,
   autoCheck:Boolean(o.autoCheck),
   hasMonitor:Boolean(o.monitor)
  })),
  workflow:state.pilot?.recipe||null,
  shield:{
   configured:Boolean(state.live),
   qualityPolicy:Array.isArray(state.qualityPolicy)?state.qualityPolicy:[]
  }
 }
}

export function validateManifest(raw){
 if(!raw||typeof raw!=='object'||raw.schema!=='247ctrl.channel.v1')throw Error('Expected a 247ctrl.channel.v1 manifest.')
 const ch=raw.channel||{}
 const name=String(ch.name||ch.channelName||'247ctrl Channel').trim().slice(0,60)||'247ctrl Channel'
 const mainChannelUrl=String(ch.mainChannelUrl||'').trim().slice(0,160)
 if(mainChannelUrl&&!/^https:\/\/[a-z0-9.-]+/i.test(mainChannelUrl))throw Error('Main channel URL must start with https://')
 const disclosure=String(ch.disclosure||'[Rerun] Recorded earlier').trim().slice(0,140)
 const chatVotingChannel=String(ch.chatVotingChannel||'').trim().toLowerCase().replace(/^@/,'')
 if(chatVotingChannel&&!/^[a-z0-9_]{1,25}$/.test(chatVotingChannel))throw Error('Invalid Twitch chat channel login.')
 const kickChatChannel=String(ch.kickChatChannel||'').trim().toLowerCase().replace(/^@/,'')
 if(kickChatChannel&&!/^[a-z0-9_-]{1,36}$/.test(kickChatChannel))throw Error('Invalid Kick chat channel slug or chatroom ID.')
 const youtubeLiveChatId=String(ch.youtubeLiveChatId||'').trim().slice(0,140)
 if(youtubeLiveChatId&&!/^[a-zA-Z0-9._-]{8,140}$/.test(youtubeLiveChatId))throw Error('Enter a valid YouTube Video ID or Live Chat ID.')
 const coopRoster=Array.isArray(ch.coopRoster)
  ?[...new Set(ch.coopRoster.map(x=>String(x||'').trim().toLowerCase().replace(/^@/,'')).filter(x=>/^[a-z0-9_]{1,25}$/.test(x)))].slice(0,20)
  :[]
 const amazonTag=cleanAmazonTag(ch.amazonTag)
 const amazonGeoTags=cleanGeoTags(ch.amazonGeoTags)
 const utmSource=cleanUtmSource(ch.utmSource)
 return {
  settings:{
   channelName:name,
   mainChannelUrl,
   disclosure,
   bumpersEnabled:Boolean(ch.bumpersEnabled),
   chatVotingChannel,
   kickChatChannel,
   youtubeLiveChatId,
   coopRoster,
   amazonTag,
   amazonGeoTags,
   utmSource
  },
  playlist:Array.isArray(raw.playlist)?raw.playlist:[],
  workflow:raw.workflow||null
 }
}
