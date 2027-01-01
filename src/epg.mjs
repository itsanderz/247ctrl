// Electronic Program Guide (EPG) engine + industry-standard XMLTV export (/epg.xml).
// Turns playlists into structured TV programming blocks (Morning, Prime Time, Shopping,
// Top-Rated Fan Favorites) with 24-hour local-timezone timelines.
import {validAirDate} from './platforms.mjs'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'

const maxSlots=80
// Draft projections move with wall time even if the playlist is untouched.
// Keep this separate from the minutes remaining in the current recording.
export function guideTransition(last,g,scheduleChanged,clockTick,time=Date.now()){
 const now=g.nowPlaying
 const current={mode:g.mode,live:g.liveSource,id:now?.id,elapsed:now?.elapsedSec,
  cue:g.activeCue?.id,minutes:Math.ceil((now?.remainingMs||0)/60000),
  encore:g.encoreLive,minute:Math.floor(time/60000)}
 const changed=scheduleChanged||!last||last.mode!==current.mode||last.live!==current.live||
  last.id!==current.id||last.elapsed>current.elapsed||last.minute!==current.minute
 const emit=changed||!clockTick||current.cue!==last.cue||current.minutes!==last.minutes||current.encore!==last.encore
 return {current,changed,emit}
}
let ranker
// The draft guide never reads beyond the first 80 positions when starting
// at the beginning. Stream scores in batches, keeping clip objects in JS.
function ratedPrefix(videos,ratings){
 if(!ranker){
  const bytes=readFileSync(new URL('../bin/rank.wasm',import.meta.url))
  ranker=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
 }
 const {memory,input,capacity,reset,push,finish,output}=ranker
 const batch=capacity(),scores=new Float64Array(memory.buffer,input(),2*batch)
 reset(maxSlots)
 for(let base=0;base<videos.length;base+=batch){
  const count=Math.min(batch,videos.length-base)
  for(let i=0;i<count;i++){
   const r=ratings[videos[base+i].id]
   scores[2*i]=r?.avg||0
   scores[2*i+1]=r?.count||0
  }
  push(base,count)
 }
 if(finish()!==maxSlots)throw Error('Unexpected guide ranking size')
 return Array.from(new Uint32Array(memory.buffer,output(),maxSlots),i=>videos[i])
}

export const DEFAULT_BLOCKS=[
 {id:'morning',name:'Morning Warmup',startHour:6,endHour:12,rule:'playlist',accent:'#7cd4ff'},
 {id:'showcase',name:'Midday Showcase & Drops',startHour:12,endHour:18,rule:'shoppable',accent:'#ffbd7a'},
 {id:'primetime',name:'Prime Time Fan Favorites',startHour:18,endHour:24,rule:'top-rated',accent:'#b398ff'},
 {id:'latenight',name:'After Hours Archive',startHour:0,endHour:6,rule:'recent',accent:'#53d6a2'}
]

export function validateBlocks(blocks){
 if(!Array.isArray(blocks)||!blocks.length||blocks.length>12)throw Error('Define between 1 and 12 EPG program blocks.')
 const validRules=new Set(['playlist','recent','top-rated','shoppable','shuffle'])
 return blocks.map((b,i)=>{
  const startHour=Number(b.startHour),endHour=Number(b.endHour)
  if(!Number.isInteger(startHour)||!Number.isInteger(endHour)||startHour<0||startHour>23||endHour<1||endHour>24||endHour<=startHour){
   throw Error('Each EPG block needs integer hours between 0 and 24 with end > start.')
  }
  const rule=validRules.has(b.rule)?b.rule:'playlist'
  const accent=/^#[0-9a-f]{6}$/i.test(String(b.accent||''))?b.accent:'#b398ff'
  return {
   id:String(b.id||'block-'+(i+1)).replace(/[^a-z0-9_-]/gi,'').slice(0,24)||('block-'+(i+1)),
   name:String(b.name||'Block '+(i+1)).trim().slice(0,48)||('Block '+(i+1)),
   startHour,endHour,rule,accent
  }
 }).sort((a,b)=>a.startHour-b.startHour)
}

function orderForRule(videos,rule,ratings={},cuesByVideo={},startIdx=0,expanded=false){
 if(rule==='recent')return videos.slice().reverse()
 if(rule==='top-rated'){
  if(!expanded&&!startIdx&&videos.length>=1024)return ratedPrefix(videos,ratings)
  return videos.map(video=>({video,rating:ratings[video.id]}))
   .sort((a,b)=>(b.rating?.avg||0)-(a.rating?.avg||0)||(b.rating?.count||0)-(a.rating?.count||0))
   .map(row=>row.video)
 }
 if(rule==='shoppable'){
  const withDrops=videos.filter(v=>cuesByVideo[v.id]?.some(c=>c.type==='product'))
  return withDrops.length?withDrops:videos
 }
 return videos
}

function blockForHour(blocks,hour){
 return blocks.find(b=>hour>=b.startHour&&hour<b.endHour)||blocks[0]
}

// Project a 24-hour continuous EPG schedule starting from current playback position.
export function buildEpg({
 channelName='247ctrl Channel',
 channelId,
 expanded=false,
 videos=[],
 blocks=DEFAULT_BLOCKS,
 ratings={},
 cuesByVideo={},
 committed=false,
 onAir=true,
 clipPosition=1,
 remainingMs=null,
 now=Date.now(),
 horizonHours=24
}={}){
 const activeBlocks=blocks?.length?blocks:DEFAULT_BLOCKS
 if(!videos.length){
  return {channelName,channelId,generatedAt:now,throughMs:now,truncated:false,blocks:activeBlocks,slots:[]}
 }
 const startIdx=Math.max(0,(clipPosition||1)-1)%videos.length
 const slots=[]
 // Ratings and cues are stable for this projection, but can change between polls.
 const orders=new Map()
 const endHorizon=now+horizonHours*3600000
 let cursor=now,elapsedMs=0
 let step=0

 // Polls keep the bounded ranked prefix. A requested day or XMLTV feed
 // also covers short-form channels, with a hard cap for tiny clips.
 const limit=expanded?4096:maxSlots
 while(cursor<endHorizon&&slots.length<limit){
  const hour=new Date(cursor).getHours()
  const block=blockForHour(activeBlocks,hour)
  let video
  if(step===0||committed){
   // Daypart rules are draft projections. They cannot reorder a running queue.
   video=videos[(startIdx+step)%videos.length]
  }else{
   if(!orders.has(block.rule))orders.set(block.rule,orderForRule(videos,block.rule,ratings,cuesByVideo,startIdx,expanded))
   const ordered=orders.get(block.rule)
   video=ordered[(startIdx+step)%ordered.length]
  }
  // Short station IDs and the tail of a clip take exactly the same time
  // in the draft and on air. Only a missing duration needs a placeholder.
  const duration=Number(video.duration)
  elapsedMs+=Math.max(1,step===0&&Number.isFinite(remainingMs)&&remainingMs>=0
   ?remainingMs:(duration>0&&Number.isFinite(duration)?duration:60)*1000)
  // Round the cumulative boundary. Per-clip rounding can move an XMLTV
  // programme into the preceding second, including the previous UTC day.
  const endMs=now+Math.round(elapsedMs)
  const r=ratings[video.id]
  const cues=cuesByVideo[video.id]||[]
  let productCount=0,chapterCount=0
  for(const cue of cues){
   if(cue.type==='product')productCount++
   else if(cue.type==='chapter')chapterCount++
  }
  slots.push({
   index:step,
   live:onAir&&step===0,
   videoId:video.id,
   title:video.name,
   ...(validAirDate(video.airDate)?{airDate:video.airDate}:{}),
   blockId:block.id,
   blockName:block.name,
   accent:block.accent,
   startMs:cursor,
   endMs,
   durationSec:Math.round((endMs-cursor)/1000),
   rating:r?{avg:r.avg,count:r.count}:null,
   productCount,
   chapterCount
  })
  cursor=endMs
  step++
 }
 const firstDuration=Number(videos[startIdx].duration)
 const firstStartMs=committed&&Number.isFinite(remainingMs)&&remainingMs>=0&&remainingMs<firstDuration*1000
  ?now-Math.round(firstDuration*1000-remainingMs):now
 return {channelName,channelId,generatedAt:now,firstStartMs,throughMs:cursor,truncated:cursor<endHorizon,blocks:activeBlocks,slots}
}

// XML 1.0 disallows most control characters, lone surrogates and U+FFFE/F.
const xmlEsc=s=>String(s||'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu,'\ufffd')
 .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function xmltvDate(ms){
 const d=new Date(ms)
 const p=n=>String(n).padStart(2,'0')
 return `${d.getUTCFullYear()}${p(d.getUTCMonth()+1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())} +0000`
}

// Industry-standard XMLTV export consumable by Plex, Jellyfin, Kodi, VLC & IPTV clients.
export function renderXmltv(epg){
 const id=/^[A-Za-z0-9_.-]{1,100}$/.test(epg.channelId||'')?epg.channelId:
  createHash('sha256').update(String(epg.channelName)).digest('hex').slice(0,20)+'.247ctrl.local'
 const lines=[
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<tv generator-info-name="247ctrl">',
  `  <channel id="${id}"><display-name>${xmlEsc(epg.channelName).trim()||'247ctrl Channel'}</display-name></channel>`
 ]
 for(const s of epg.slots){
  const start=xmltvDate(s.index===0&&epg.firstStartMs!=null?epg.firstStartMs:s.startMs),stop=xmltvDate(s.endMs)
  if(start===stop)continue // XMLTV has whole-second precision.
  const original=validAirDate(s.airDate)?s.airDate.replaceAll('-',''):''
  const descParts=[`Block: ${s.blockName}`]
  if(s.rating)descParts.push(`Community rating: ${s.rating.avg}/5 (${s.rating.count} ratings)`)
  if(s.productCount)descParts.push(`${s.productCount} featured shopping drop(s)`)
  lines.push(
   `  <programme start="${start}" stop="${stop}" channel="${id}">`,
   `    <title lang="en">${xmlEsc(s.title).trim()||'Untitled recording'}</title>`,
   `    <desc lang="en">${xmlEsc(descParts.join(' · '))}</desc>`,
   ...(original?[`    <date>${original}</date>`]:[]),
   `    <category lang="en">${xmlEsc(s.blockName)}</category>`,
   ...(original?['    <previously-shown/>']:[]),
   `  </programme>`
  )
 }
 lines.push('</tv>')
 return lines.join('\n')+'\n'
}
