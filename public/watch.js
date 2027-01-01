const $=id=>document.getElementById(id)
const params=new URLSearchParams(location.search)
const isOverlay=params.get('overlay')==='1'
if(isOverlay)document.body.classList.add('overlay')

// Twitch & YouTube OBS Safe-Zone + 4K Scaling Presets (?overlay=1&safe=twitch|youtube|both&scale=1.25&cc=1)
const safeParam=(params.get('safe')||'').toLowerCase()
if(safeParam==='twitch')document.body.classList.add('safe-twitch')
else if(safeParam==='youtube')document.body.classList.add('safe-youtube')
else if(safeParam==='both'||safeParam==='1')document.body.classList.add('safe-both')

const scaleParam=Number(params.get('scale')||1)
if(Number.isFinite(scaleParam)&&scaleParam>=0.75&&scaleParam<=1.75){
 document.documentElement.style.setProperty('--ov-scale',String(scaleParam))
}

const timeFormat=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'})
const dateFormat=new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'})
const fmtTime=ms=>timeFormat.format(ms)
const fmtDur=s=>s<60?Math.max(1,Math.round(s))+'s':s>=3600?Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m':Math.round(s/60)+'m'
const fmtSec=s=>{
 const t=Math.max(0,Math.floor(Number(s||0)))
 const m=Math.floor(t/60),sec=t%60
 return String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0')
}
const ico=(name,size=13)=>window.Ico?window.Ico.el(name,size):document.createTextNode('')

// Hydrate star rating buttons with custom SVG stars
document.querySelectorAll('[data-rate]').forEach(btn=>{
 btn.append(ico('starFill',12))
})

let activeHotspot=null,hotspotStartedAt=0,currentCue=null,selectedRegion=localStorage.getItem('247_store_region')||''
let ccEnabled=isOverlay?(params.get('cc')==='1'):(localStorage.getItem('247_cc')!=='0')
let loadedCaptionVid='',loadedCaptionRevision='',captionCues=[],captionElapsedBase=0,captionSyncedAt=0
let captionIndex=0,captionTime=0,paintedCaption,captionRequest=0

function updateCcToggle(){
 const btn=$('ccToggle')
 if(!btn)return
 btn.setAttribute('aria-pressed',String(ccEnabled))
 btn.replaceChildren(ico('cc',14),document.createTextNode(ccEnabled?'CC On':'CC Off'))
}
$('ccToggle')?.addEventListener('click',()=>{
 ccEnabled=!ccEnabled
 localStorage.setItem('247_cc',ccEnabled?'1':'0')
 updateCcToggle()
 paintCaption()
})

function paintCaption(){
 const bar=$('ccLiveBar')
 if(!bar)return
 if(!ccEnabled||!captionCues.length){bar.hidden=true;return}
 const estElapsed=captionElapsedBase+Math.max(0,(performance.now()-captionSyncedAt)/1000)
 // Cues are sorted. Advance once per line and rewind on a loop or seek.
 if(estElapsed<captionTime)captionIndex=0
 captionTime=estElapsed
 while(captionCues[captionIndex]?.endSec<estElapsed)captionIndex++
 const active=captionCues[captionIndex]
 if(!active||active.startSec>estElapsed){bar.hidden=true;return}
 bar.hidden=false
 if(active===paintedCaption)return
 paintedCaption=active
 bar.replaceChildren()
 const tag=document.createElement('small')
 tag.append(ico('cc',11),document.createTextNode('CC'))
 bar.append(tag,document.createTextNode(active.text))
}

function renderTranscript(chapters=[]){
 const card=$('txCard'),list=$('txList'),chapBox=$('txChapters'),searchWrap=$('txSearchWrap'),vttLink=$('txVttLink')
 const hasChapters=chapters.length>0,hasCaps=captionCues.length>0
 if(!hasChapters&&!hasCaps){card.hidden=true;return}
 card.hidden=false
 if(hasChapters){
  chapBox.hidden=false;chapBox.replaceChildren()
  for(const ch of chapters){
   const pill=document.createElement('span');pill.className='txChap'
   pill.append(ico('pin',11),document.createTextNode(fmtSec(ch.atSec)+' · '+ch.title))
   chapBox.append(pill)
  }
 }else chapBox.hidden=true

 searchWrap.hidden=!hasCaps
 if(hasCaps&&loadedCaptionVid){
  vttLink.hidden=false;vttLink.href='/captions/'+encodeURIComponent(loadedCaptionVid)+'.vtt'
 }else vttLink.hidden=true

 const q=($('txSearch')?.value||'').trim().toLowerCase()
 list.replaceChildren()
 const filtered=q?captionCues.filter(c=>c.text.toLowerCase().includes(q)):captionCues
 for(const c of filtered.slice(0,80)){
  const row=document.createElement('div');row.className='txRow'
  const ts=document.createElement('span');ts.className='txTime';ts.textContent=fmtSec(c.startSec)
  const txt=document.createElement('span');txt.textContent=c.text
  row.append(ts,txt)
  list.append(row)
 }
 if(hasCaps&&!filtered.length){
  const p=document.createElement('p');p.className='tvSub';p.textContent='No caption lines match “'+q+'”.'
  list.append(p)
 }
}
$('txSearch')?.addEventListener('input',()=>renderTranscript(latestChapters))
let latestChapters=[]

function clearCaptions(){
 captionIndex=0;captionCues=[];paintedCaption=null
 $('ccLiveBar').hidden=true
 $('ccLiveBar').replaceChildren()
 $('txList').replaceChildren()
}

async function ensureCaptions(nowPlaying){
 const vid=nowPlaying?.id||''
 const revision=nowPlaying?.captionRevision||''
 const hasCaps=Boolean(nowPlaying?.hasCaptions)
 $('ccToggle').hidden=!hasCaps
 if(!vid||!hasCaps){
  captionRequest++
  loadedCaptionVid=loadedCaptionRevision=''
  clearCaptions()
  renderTranscript(latestChapters);return
 }
 updateCcToggle()
 if(loadedCaptionVid===vid&&loadedCaptionRevision===revision){paintCaption();return}
 const request=++captionRequest
 loadedCaptionVid=vid;loadedCaptionRevision=revision
 clearCaptions()
 try{
  const r=await fetch('/api/public/captions/'+encodeURIComponent(vid))
  if(!r.ok)throw Error()
  const d=await r.json()
  if(request!==captionRequest)return
  captionCues=d.cues||[]
  paintCaption()
  renderTranscript(latestChapters)
 }catch{if(request===captionRequest)loadedCaptionVid=''}
}

function sampleHotspot(hs,relSec){
 const kf=hs?.keyframes
 if(!kf?.length)return null
 if(kf.length===1||relSec<=kf[0].t)return kf[0]
 const last=kf[kf.length-1]
 if(relSec>=last.t)return last
 for(let i=0;i<kf.length-1;i++){
  const a=kf[i],b=kf[i+1]
  if(relSec>=a.t&&relSec<=b.t){
   const p=(b.t-a.t)>0?(relSec-a.t)/(b.t-a.t):0
   const lerp=(u,v)=>u+(v-u)*p
   let polygon=a.polygon
   if(a.polygon&&b.polygon&&a.polygon.length===b.polygon.length){
    polygon=a.polygon.map(([ax,ay],j)=>[lerp(ax,b.polygon[j][0]),lerp(ay,b.polygon[j][1])])
   }
   return {x:lerp(a.x,b.x),y:lerp(a.y,b.y),w:lerp(a.w,b.w),h:lerp(a.h,b.h),polygon}
  }
 }
 return kf[0]
}
function paintHotspot(){
 const stage=$('spatialStage')
 if(!stage||!activeHotspot?.hotspot?.keyframes?.length){if(stage)stage.hidden=true;return}
 stage.hidden=false
 const kf=activeHotspot.hotspot.keyframes
 const maxT=kf[kf.length-1].t||1
 const rel=((performance.now()-hotspotStartedAt)/1000)%(maxT+0.01)
 const pt=sampleHotspot(activeHotspot.hotspot,rel)
 if(!pt)return
 const tr=$('spatialTracker')
 tr.replaceChildren(
  ico(activeHotspot.hotspot.tracker==='sam3.1'?'spark':'target',13),
  document.createTextNode(activeHotspot.hotspot.tracker==='sam3.1'?'SAM 3.1 TRACKED':'SPATIAL HOTSPOT')
 )
 $('hotTitle').textContent=activeHotspot.title
 $('hotPrice').textContent=activeHotspot.price||''
 $('hotAdPill').hidden=!activeHotspot.affiliate?.isAffiliate
 const b=$('hotBeacon')
 b.style.left=(pt.x*100).toFixed(2)+'%'
 b.style.top=(pt.y*100).toFixed(2)+'%'
 const svg=$('spatialSvg')
 if(pt.polygon?.length>=3){
  const pts=pt.polygon.map(([x,y])=>(x*100).toFixed(2)+','+(y*100).toFixed(2)).join(' ')
  svg.innerHTML=`<polygon points="${pts}"/>`
 }else{
  const x1=(pt.x-pt.w/2)*100,y1=(pt.y-pt.h/2)*100
  svg.innerHTML=`<polygon points="${x1},${y1} ${x1+pt.w*100},${y1} ${x1+pt.w*100},${y1+pt.h*100} ${x1},${y1+pt.h*100}"/>`
 }
}
$('hotBeacon')?.addEventListener('click',()=>$('dropCard')?.scrollIntoView({behavior:'smooth',block:'center'}))
setInterval(()=>{paintHotspot();paintCaption()},200)

function syncDropHref(){
 const link=$('dropLink')
 if(!currentCue){link.hidden=true;return}
 const aff=currentCue.affiliate
 let targetHref=currentCue.shortPath||aff?.resolvedUrl||currentCue.url||''
 if(targetHref&&currentCue.shortPath&&selectedRegion){
  targetHref=currentCue.shortPath+'?region='+encodeURIComponent(selectedRegion)
 }
 link.hidden=!targetHref
 if(targetHref){
  link.href=targetHref
  const regSuffix=selectedRegion&&aff?.network==='amazon'?' ('+selectedRegion+')':''
  link.textContent=(currentCue.cta||(aff?.network==='amazon'?'View on Amazon':'Open'))+regSuffix+' →'
 }
}

$('dropRegion')?.addEventListener('change',e=>{
 selectedRegion=e.target.value
 if(selectedRegion)localStorage.setItem('247_store_region',selectedRegion)
 else localStorage.removeItem('247_store_region')
 syncDropHref()
})

function renderDrop(cue){
 currentCue=cue||null
 const card=$('dropCard')
 activeHotspot=cue?.hotspot?cue:null
 if(activeHotspot)hotspotStartedAt=performance.now()
 paintHotspot()
 if(!cue){card.hidden=true;return}
 card.hidden=false
 const tagEl=$('dropTag')
 const isSponsor=Boolean(cue.rotatorSlot||cue.isSponsorSlot)
 const tagIcon=isSponsor?'megaphone':cue.type==='product'?'bag':cue.type==='chapter'?'pin':'message'
 const tagLabel=isSponsor?(cue.brand?'SPONSOR · '+cue.brand.toUpperCase():'FEATURED GEAR'):cue.type==='product'?'LIVE SHOPPING DROP':cue.type==='chapter'?'CHAPTER':'COMMUNITY CALLOUT'
 tagEl.replaceChildren(ico(tagIcon,12),document.createTextNode(tagLabel))

 const aff=cue.affiliate
 const affBadge=$('dropAffBadge')
 affBadge.hidden=!aff?.isAffiliate
 if(aff?.isAffiliate){
  affBadge.replaceChildren(ico('tag',11),document.createTextNode(aff.disclosureBadge||'#ad · Paid Link'))
 }

 $('dropTitle').textContent=cue.title
 $('dropNote').textContent=cue.note||''
 $('dropPrice').textContent=cue.price||''
 $('dropCode').hidden=!cue.code
 $('dropCode').textContent=cue.code?'CODE: '+cue.code:''

 const regWrap=$('regionWrap'),regSel=$('dropRegion')
 const regs=aff?.availableRegions||[]
 if(aff?.network==='amazon'&&regs.length>1&&cue.shortPath){
  regWrap.hidden=false
  const key=regs.join(',')
  if(regSel.dataset.key!==key){
   regSel.dataset.key=key
   regSel.replaceChildren()
   const autoOpt=document.createElement('option');autoOpt.value='';autoOpt.textContent='Auto'
   regSel.append(autoOpt)
   for(const r of regs){
    const o=document.createElement('option');o.value=r;o.textContent=r
    regSel.append(o)
   }
  }
  regSel.value=regs.includes(selectedRegion)?selectedRegion:''
 }else regWrap.hidden=true

 syncDropHref()

 const disc=$('dropDiscLine')
 disc.hidden=!aff?.statutoryNotice
 if(aff?.statutoryNotice)disc.textContent=aff.statutoryNotice

 const qrBox=$('dropQr')
 qrBox.hidden=!cue.qr
 $('dropQrSvg').innerHTML=cue.qr||''
 $('dropQrLabel').textContent=aff?.isAffiliate?'SCAN · PAID LINK':'SCAN TO OPEN'
}

function setStatusBadge(shape,label,cls=''){
 const badge=$('tvStatus')
 badge.className='tvBadge'+(cls?' '+cls:'')
 badge.replaceChildren(ico(shape,10),document.createTextNode(label))
}

function renderReplay(g){
 const replay=!!g.nowPlaying&&!g.liveSource
 const date=replay&&g.nowPlaying.airDate
 const link=$('creatorLink'),time=$('airDate')
 $('rerunBadge').hidden=!replay
 time.hidden=!date
 time.dateTime=date||''
 time.textContent=date?'Originally aired '+dateFormat.format(Date.parse(date+'T00:00:00Z')):''
 link.hidden=!g.mainChannelUrl||g.encoreLive
 if(!link.hidden){
  const url=new URL(g.mainChannelUrl)
  link.href=url.href
  link.textContent=isOverlay?'Live shows at '+url.host+url.pathname.replace(/\/$/,'')+url.search:'Visit the creator’s channel ↗'
 }else link.removeAttribute('href')
 $('tvReplay').hidden=!replay&&link.hidden
}

let nextShow
function countdown(){
 if(!nextShow)return
 const left=Math.max(0,Math.ceil((nextShow.end-performance.now())/1000))
 const minutes=Math.floor(left/60),seconds=String(left%60).padStart(2,'0')
 const eta=minutes+':'+seconds
 $('tvNext').textContent=!left?'Checking playback…':nextShow.name?'Up next in '+eta+' · '+nextShow.name:'Loop restarts in '+eta
}
setInterval(countdown,1000)

function render(g){
 if(!g)return
 $('tvName').textContent=g.channelName||'247ctrl Channel'
 document.title=(g.channelName||'247ctrl')+' · Live TV Guide'
 if(g.encoreLive)setStatusBadge('shapeCircle','HOST LIVE','live')
 else if(g.mode==='test')setStatusBadge('shapeSquare','REHEARSAL')
 else if(g.liveSource)setStatusBadge('shapeCircle','LIVE','live')
 else if(g.mode==='idle')setStatusBadge('shapeSquare','OFFLINE','')
 else if(!g.nowPlaying)setStatusBadge('shapeTriangle','CHECKING','warn')
 else setStatusBadge('shapeDiamond','REPLAY','')

 document.querySelector('.rateBar').hidden=!g.nowPlaying&&!g.liveSource
 document.querySelector('.stars').hidden=!g.nowPlaying
 const disclosure=(g.disclosure||'').replace(/^\[rerun\]\s*/i,'')
 $('tvDisclosure').textContent=g.liveSource?(g.mode==='test'?'LIVE INPUT TEST':'LIVE BROADCAST'):!g.nowPlaying?'CHANNEL GUIDE':disclosure||'RECORDED EARLIER'
 renderReplay(g)
 const plats=g.chatPlatforms?.length?' ('+g.chatPlatforms.join(' + ')+')':''
 $('chatCmdHint').textContent=g.chatVoting?'Chat'+plats+': !rate 1-5 · !vote 1/2 · !fire':''

 const banner=$('liveBanner')
 banner.hidden=!g.encoreLive
 if(g.mainChannelUrl){$('mainLink').href=g.mainChannelUrl;$('mainLink').hidden=false}
 else{$('mainLink').hidden=true;$('mainLink').removeAttribute('href')}

 renderDrop(g.activeCue)

 latestChapters=g.nowPlaying?.chapters||[]
 nextShow=g.nowPlaying?.remainingMs!=null&&g.mode!=='idle'?
  {end:performance.now()+g.nowPlaying.remainingMs,name:g.upNext?.[0]?.name}:null
 $('tvNext').hidden=!nextShow
 countdown()
 if(g.nowPlaying){
  captionElapsedBase=Number(g.nowPlaying.elapsedSec||0)
  captionSyncedAt=performance.now()
  $('tvNow').textContent=g.nowPlaying.name
  const label=g.mode==='idle'?'Queued first':g.mode==='test'?'Rehearsal':g.nowPlaying.estimated?'Estimated playback':'On air now'
  $('tvMeta').textContent=label+' · '+fmtDur(g.nowPlaying.duration)
  const rp=$('ratingPill')
  if(g.nowPlaying.rating){
   rp.hidden=false
   rp.replaceChildren(ico('starFill',13),document.createTextNode(g.nowPlaying.rating.avg.toFixed(1)+' ('+g.nowPlaying.rating.count+')'))
  }else rp.hidden=true
  void ensureCaptions(g.nowPlaying)
  renderTranscript(latestChapters)
 }else{
  $('tvNow').textContent=g.liveSource?'Live input':g.mode==='idle'?'No episodes scheduled yet':'Current clip unknown'
  $('tvMeta').textContent=g.liveSource?'':g.mode==='idle'?'Check back here for the next show.':'Waiting for playback progress.'
  $('ratingPill').hidden=true
  void ensureCaptions(null)
 }

 if(g.reactions){
  $('rxFire').textContent=g.reactions.fire||0
  $('rxHype').textContent=g.reactions.hype||0
  $('rxLove').textContent=g.reactions.love||0
  $('rxLaugh').textContent=g.reactions.laugh||0
 }

 const pollCard=$('pollCard')
 if(g.poll){
  pollCard.hidden=false
  $('pollQuestion').textContent=g.poll.question+' · '+g.poll.totalVotes+(g.poll.totalVotes===1?' vote':' votes')+(g.poll.closes?' · closes '+new Date(g.poll.closes).toLocaleTimeString():'')
  $('pollHint').hidden=!g.chatVoting
  const box=$('pollOptions');box.replaceChildren()
  for(const opt of g.poll.options){
   const btn=document.createElement('button')
   btn.className='tvOpt'
   btn.innerHTML='<i class="fill" style="width:'+opt.pct+'%"></i><strong>'+opt.slot+'. </strong><span>'+opt.pct+'% ('+opt.votes+')</span>'
   btn.querySelector('strong').append(document.createTextNode(opt.name))
   btn.onclick=()=>postPublic('/api/public/vote',{choice:opt.slot},'Vote recorded for option '+opt.slot+'!','pollStatus')
   box.append(btn)
  }
 }else pollCard.hidden=true

 const hall=$('hallCard'),hallList=$('hallList')
 if(g.topRated?.length){
  hall.hidden=false;hallList.replaceChildren()
  for(const [i,item] of g.topRated.entries()){
   const row=document.createElement('div')
   row.style.cssText='display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:#171620;border:1px solid #292738;font-size:14px'
   const left=document.createElement('span');left.textContent=(i+1)+'. '+item.name
   const right=document.createElement('strong');right.style.cssText='display:inline-flex;align-items:center;gap:5px;color:#ffda7b;font-family:Mono,monospace'
   right.append(ico('starFill',12),document.createTextNode(item.avg.toFixed(1)+' ('+item.count+')'))
   row.append(left,right);hallList.append(row)
  }
 }else hall.hidden=true

 const noticeBox=$('affNoticeBox')
 if(g.affiliateDisclosure){
  noticeBox.hidden=false
  noticeBox.replaceChildren(ico('tag',14),document.createTextNode(g.affiliateDisclosure))
 }else noticeBox.hidden=true
}

function renderEpg(epg){
 const rail=$('epgRail')
 if(!rail)return
 $('epgCard').hidden=!epg?.slots?.length
 rail.replaceChildren()
 if(!epg?.slots?.length){
  const empty=document.createElement('p');empty.className='tvSub';empty.textContent='Add clips to preview the schedule.'
  rail.append(empty);return
 }
 const visible=epg.slots.slice(0,24)
 $('epgCoverage').textContent='Showing '+visible.length+' projected slots through '+new Date(visible.at(-1).endMs).toLocaleString(undefined,{weekday:'short',hour:'numeric',minute:'2-digit'})+'.'
 for(const s of visible){
  const el=document.createElement('div')
  el.className='epgSlot'+(s.live?' now':'')
  el.style.setProperty('--accent',s.accent||'#b398ff')
  const t=document.createElement('div');t.className='epgTime'
  t.innerHTML='<span>'+(s.live?'ON AIR':fmtTime(s.startMs))+'</span><span>'+fmtDur(s.durationSec)+'</span>'
  const title=document.createElement('strong');title.textContent=s.title
  const blk=document.createElement('span');blk.className='epgBlock';blk.textContent=s.blockName
  const badges=document.createElement('div');badges.className='epgBadges'
  if(s.rating){const b=document.createElement('span');b.append(ico('starFill',10),document.createTextNode(s.rating.avg.toFixed(1)));badges.append(b)}
  if(s.productCount){const b=document.createElement('span');b.append(ico('bag',10),document.createTextNode(s.productCount+' drop'+(s.productCount>1?'s':'')));badges.append(b)}
  el.append(t,title,blk,badges)
  rail.append(el)
 }
}

async function postPublic(url,body,okMsg,statusId){
 try{
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-247':'1'},body:JSON.stringify(body)})
  const data=await r.json()
  if(!r.ok)throw Error(data.error||'Request failed')
  if(statusId)$(statusId).textContent=okMsg
  if(!connected)await load()
 }catch(e){if(statusId)$(statusId).textContent=e.message}
}

document.querySelectorAll('[data-rate]').forEach(b=>{
 b.onclick=()=>postPublic('/api/public/rate',{stars:Number(b.dataset.rate)},'Thanks! Rated '+b.dataset.rate+'/5 live on screen.','rateStatus')
})
document.querySelectorAll('[data-react]').forEach(b=>{
 b.onclick=()=>postPublic('/api/public/react',{kind:b.dataset.react},'','')
})

let guideRequest=0,epgRequest=0,connected=false,epgReady=false
async function updateGuide(g){
 render(g)
 if(isOverlay||g.epgUnchanged&&epgReady)return
 const request=++epgRequest
 epgReady=true
 if(Array.isArray(g.rail?.slots)&&g.rail.slots.length<=24){
  try{renderEpg(g.rail);return}catch{/* fall back to the full guide */}
 }
 try{
  const r=await fetch('/api/public/epg')
  if(!r.ok)throw Error()
  const epg=await r.json()
  if(request===epgRequest)renderEpg(epg)
 }catch{if(request===epgRequest)epgReady=false}
}
async function load(){
 const request=++guideRequest
 try{
  const r=await fetch('/api/public/guide')
  if(!r.ok)return
  const g=await r.json()
  if(request===guideRequest)await updateGuide(g)
 }catch{}
}
try{
 const es=new EventSource('/api/public/events'+(isOverlay?'':'?rail=24'))
 const receive=e=>{connected=true;guideRequest++;updateGuide(JSON.parse(e.data)).catch(()=>{})}
 es.addEventListener('snapshot',receive)
 es.addEventListener('guide',receive)
 es.addEventListener('error',()=>{connected=false;setStatusBadge('shapeTriangle','RECONNECTING','warn');load()})
}catch{
 const poll=async()=>{await load();setTimeout(poll,5000)}
 poll()
}
