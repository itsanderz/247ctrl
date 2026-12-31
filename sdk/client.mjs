// 247ctrl Zero-Dependency JavaScript / TypeScript SDK (Node.js 22+, Bun, Deno, Browser)
// Works with localhost, Zero-Trust Paired Remote Bearer tokens, or HTTPS Basic Auth.
// Usage:
//   import { createClient } from './sdk/client.mjs'
//   const api = createClient({ baseUrl: 'http://127.0.0.1:3247' })
//   console.log(await api.health())

export function createClient({baseUrl='http://127.0.0.1:3247',bearerToken='',basicAuth='',fetchImpl=globalThis.fetch}={}){
 const root=String(baseUrl).replace(/\/$/,'')

 function authHeaders(){
  if(bearerToken)return {Authorization:'Bearer '+bearerToken}
  if(basicAuth){
   const bytes=new TextEncoder().encode(basicAuth)
   return {Authorization:'Basic '+btoa(String.fromCharCode(...bytes))}
  }
  return {}
 }

 async function getJson(path){
  const r=await fetchImpl(root+path,{headers:{...authHeaders()}})
  const d=await r.json()
  if(!r.ok)throw Error(d.error||'GET '+path+' failed ('+r.status+')')
  return d
 }

 async function getText(path){
  const r=await fetchImpl(root+path,{headers:{...authHeaders()}})
  const t=await r.text()
  if(!r.ok)throw Error('GET '+path+' failed ('+r.status+')')
  return t
 }

 async function postJson(path,body={}){
  const r=await fetchImpl(root+path,{
   method:'POST',
   headers:{'X-247':'1','Content-Type':'application/json',...authHeaders()},
   body:JSON.stringify(body)
  })
  const d=await r.json()
  if(!r.ok)throw Error(d.error||'POST '+path+' failed ('+r.status+')')
  return d
 }

 return {
  // Health, Diagnostics & Crash Bundles (Zero Secrets)
  health:()=>getJson('/api/health'),
  diagnostics:()=>getJson('/api/diagnostics'),
  receiverChecks:()=>getJson('/api/receivers'),
  crashReport:()=>getJson('/api/crash-report'),
  state:()=>getJson('/api/state'),
  openapi:()=>getJson('/openapi.json'),
  providers:()=>getJson('/api/providers'),

  // Public TV Guide, EPG & Captions
  guide:()=>getJson('/api/public/guide'),
  epg:()=>getJson('/api/public/epg'),
  epgXml:()=>getText('/epg.xml'),
  captions:videoId=>getJson('/api/public/captions/'+encodeURIComponent(videoId)),
  captionsVtt:videoId=>getText('/captions/'+encodeURIComponent(videoId)+'.vtt'),

  // Playout & Destinations
  startTest:review=>postJson('/api/start',{test:true,...(review?{review}:{})}),
  startLive:review=>postJson('/api/start',{review}),
  stop:()=>postJson('/api/stop',{}),
  verifyReceiver:id=>postJson('/api/verify',{id}),
  retryOutput:id=>postJson('/api/retry',{id}),
  archive:command=>command?postJson('/api/archive',command):getJson('/api/archive'),
  program:command=>command?postJson('/api/program',command):getJson('/api/program'),
  desk:command=>command?postJson('/api/desk',command):getJson('/api/desk'),
  chat:command=>command?postJson('/api/chat',command):getJson('/api/chat'),
  youtube:command=>postJson('/api/youtube',command),
  workflow:()=>getJson('/api/workflow'),
  previewWorkflow:recipe=>postJson('/api/workflow',{action:'preview',recipe}),
  saveWorkflow:recipe=>postJson('/api/workflow',{action:'save',recipe}),
  armWorkflow:(recipe,{review='',outputs=[],confirm=false,authorized=false,disclosed=false}={})=>
   postJson('/api/workflow',{action:'arm',recipe,review,outputs,confirm,authorized,disclosed}),
  pauseWorkflow:()=>postJson('/api/workflow',{action:'pause'}),
  connectPreset:(platform,streamKey,name)=>postJson('/api/output/preset',{platform,streamKey,...(name?{name}:{})}),
  generateBumper:(opts={})=>postJson('/api/stinger',opts),
  browseTwitchVods:login=>getJson('/api/twitch/vods?login='+encodeURIComponent(login)),
  importTwitchVod:(url,authorized,airDate)=>postJson('/api/twitch',{url,authorized,airDate}),
  setAirDate:(id,airDate)=>postJson('/api/air-date',{id,airDate}),
  analyzeClip:(id,{noiseDb,minDuration}={})=>postJson('/api/analyze',{id,noiseDb,minDuration}),
  previewTrim:(id,start,end)=>postJson('/api/trim',{action:'preview',id,start,end}),
  saveTrim:(id,start,end,token)=>postJson('/api/trim',{action:'save',id,start,end,token}),
  softRemoveClip:id=>postJson('/api/remove',{id,soft:true}),
  restoreClip:id=>postJson('/api/restore',{id}),

  // Channel Settings, Geo Affiliates & Multi-Platform Chat
  updateSettings:settings=>postJson('/api/settings',settings),
  exportManifest:()=>getJson('/api/manifest'),
  importManifest:manifest=>postJson('/api/manifest',manifest),

  // Live Shopping, Affiliate Compliance & Spatial Hotspots
  previewAffiliate:payload=>postJson('/api/affiliate/preview',payload),
  trackHotspot:payload=>postJson('/api/hotspots/track',payload),
  addCue:cue=>postJson('/api/cues',cue),
  pinCue:(cueId,seconds=120)=>postJson('/api/cues/pin',{cueId,seconds}),
  clearPinnedCue:()=>postJson('/api/cues/pin',{clear:true}),
  deleteCue:(videoId,cueId)=>postJson('/api/cues/delete',{videoId,cueId}),
  restoreCue:(videoId,cue)=>postJson('/api/cues/restore',{videoId,cue}),

  // Sponsor Rotator & Brand Deal CSV
  addSponsorSlot:slot=>postJson('/api/sponsors/slot',slot),
  configureRotator:cfg=>postJson('/api/sponsors/config',cfg),
  triggerSponsor:(slotId=null,seconds=null)=>postJson('/api/sponsors/trigger',{...(slotId?{slotId}:{}),...(seconds?{seconds}:{})}),
  clearSponsor:()=>postJson('/api/sponsors/clear',{}),
  deleteSponsorSlot:id=>postJson('/api/sponsors/delete',{id}),
  restoreSponsorSlot:slot=>postJson('/api/sponsors/restore',{slot}),
  brandReportCsv:()=>getText('/api/sponsors/report.csv'),

  // Closed Captions (.vtt / .srt)
  async uploadCaptions(videoId,vttOrSrtText){
   const r=await fetchImpl(root+'/api/captions',{
    method:'POST',
    headers:{'X-247':'1','X-Video-Id':videoId,'Content-Type':'text/plain',...authHeaders()},
    body:String(vttOrSrtText||'')
   })
   const d=await r.json()
   if(!r.ok)throw Error(d.error||'Caption upload failed')
   return d
  },

  // Audience Interactivity & Pairing
  startPoll:(options=null,question)=>postJson('/api/audience/poll',options?{options,question}:{auto:true}),
  applyPoll:(when='end')=>postJson('/api/audience/apply',{when}),
  closePoll:()=>postJson('/api/audience/close',{}),
  vote:choice=>postJson('/api/public/vote',{choice}),
  rate:(stars,videoId)=>postJson('/api/public/rate',{stars,...(videoId?{videoId}:{})}),
  react:kind=>postJson('/api/public/react',{kind}),
  createPairInvite:(topology='auto')=>postJson('/api/remote/pair',{topology}),
  submitFeedback:({kind='Feedback',message,email=''})=>postJson('/api/feedback',{kind,message,email})
 }
}
