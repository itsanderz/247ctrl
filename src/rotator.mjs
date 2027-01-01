import {randomUUID} from 'node:crypto'
import {analyzeAffiliateCue} from './affiliate.mjs'
import {attachQr} from './cues.mjs'
import {validateHotspot} from './hotspots.mjs'

// Sponsor / Affiliate Ad-Break & Lower-Third Rotator + Brand Deal CSV Report.
// Cycles rotating sponsor slates or affiliate gear carousels on /watch & /watch?overlay=1
// every N minutes (or on-demand), tracks local impressions + /go/rot-<id> clicks + CTR,
// and exports formula-safe RFC-4180 CSV brand performance reports.

export function defaultRotatorState(){
 return {
  enabled:false,
  intervalMinutes:10,
  durationSec:30,
  slots:[]
 }
}

export function validateSponsorSlot(input,settings={}){
 const title=String(input?.title||'').trim().slice(0,80)
 if(!title)throw Error('Enter a sponsor slate or featured gear title.')
 const brand=String(input?.brand||'').trim().slice(0,60)
 const note=String(input?.note||'').trim().slice(0,160)
 const price=String(input?.price||'').trim().slice(0,24)
 const code=String(input?.code||'').trim().slice(0,32)
 const cta=String(input?.cta||'View offer').trim().slice(0,32)
 const url=String(input?.url||'').trim().slice(0,240)
 if(url&&!/^https:\/\/[^\s]+$/i.test(url))throw Error('Sponsor or affiliate URL must start with https://')
 const hotspot=validateHotspot(input?.hotspot)
 const isAffiliate=Boolean(input?.isAffiliate||brand||input?.affiliate?.isAffiliate)
 const affiliate=url||isAffiliate?analyzeAffiliateCue({...input,title,note,cta,url,isAffiliate},settings):null
 const clicksByRegion={}
 if(input?.clicksByRegion&&typeof input.clicksByRegion==='object'){
  for(const [k,v] of Object.entries(input.clicksByRegion)){
   const n=Math.max(0,Number(v)||0)
   if(n>0)clicksByRegion[String(k).toUpperCase().slice(0,6)]=n
  }
 }
 return {
  id:input?.id||randomUUID(),
  type:'product',
  isSponsorSlot:true,
  brand,
  title,
  note,
  price,
  code,
  cta,
  url,
  impressions:Math.max(0,Number(input?.impressions||0)||0),
  clicks:Math.max(0,Number(input?.clicks||0)||0),
  clicksByRegion,
  ...(affiliate?{affiliate}:{}),
  ...(hotspot?{hotspot}:{})
 }
}

// Sanitize CSV cells against spreadsheet formula injection (=, +, -, @, tab/CR) and RFC-4180 escape.
function csvCell(val){
 let s=String(val??'')
 if(/^[=+\-@\t\r]/.test(s))s="'"+s
 if(/[",\n\r]/.test(s))return '"'+s.replace(/"/g,'""')+'"'
 return s
}

export function exportBrandReportCsv(slots=[],settings={}){
 const header=['Slot ID','Brand','Title','Network','Disclosure','Impressions','Clicks','CTR %','Top Regions','Resolved URL']
 const rows=[header.map(csvCell).join(',')]
 for(const slot of slots){
  const aff=slot.url||slot.affiliate?.isAffiliate?analyzeAffiliateCue(slot,settings):slot.affiliate||null
  const imp=Math.max(0,Number(slot.impressions)||0)
  const clk=Math.max(0,Number(slot.clicks)||0)
  const ctr=imp>0?((clk/imp)*100).toFixed(2)+'%':'0.00%'
  const regions=Object.entries(slot.clicksByRegion||{})
   .sort((a,b)=>b[1]-a[1])
   .slice(0,4)
   .map(([r,c])=>`${r}:${c}`)
   .join(' ')
  rows.push([
   slot.id,
   slot.brand||'Affiliate Gear',
   slot.title,
   aff?.networkLabel||'Direct',
   aff?.disclosureBadge||'None',
   imp,
   clk,
   ctr,
   regions||'—',
   aff?.resolvedUrl||slot.url||''
  ].map(csvCell).join(','))
 }
 return rows.join('\r\n')+'\r\n'
}

export function createSponsorRotator({getRotator,getSettings,getShortBase,updateSlot,onError,onChange}){
 let activeSlotId=null
 let activeUntil=0
 let cursor=0
 let tickTimer=null
 let generation=0

 function currentActive(){
  if(!activeSlotId)return null
  if(Date.now()>activeUntil){
   activeSlotId=null
   activeUntil=0
   return null
  }
  const rot=getRotator()
  const slot=(rot?.slots||[]).find(s=>s.id===activeSlotId)
  if(!slot){activeSlotId=null;activeUntil=0;return null}
  const settings=getSettings()||{}
  const base=getShortBase?.()||''
  const wrapped={
   ...slot,
   id:'rot-'+slot.id,
   slotId:slot.id,
   rotatorSlot:true,
   title:slot.brand?`${slot.brand} · ${slot.title}`:slot.title
  }
  return attachQr(wrapped,settings,{shortBase:base})
 }

 async function trigger(slotId=null,overrideSec=null){
  const rot=getRotator()
  const slots=rot?.slots||[]
  if(!slots.length)throw Error('Add at least one sponsor or affiliate gear slot first.')
  const chosen=slotId?slots.find(s=>s.id===slotId):slots[cursor%slots.length]
  if(!chosen)throw Error('Sponsor slot not found.')
  if(!slotId)cursor=(cursor+1)%slots.length
  const start=++generation
  await updateSlot(chosen,s=>({...s,impressions:(Number(s.impressions)||0)+1}))
  // A clear, stop or later trigger must win over a delayed flush.
  if(start!==generation)return currentActive()
  const dur=Math.min(180,Math.max(10,Number(overrideSec||rot.durationSec||30)))
  activeSlotId=chosen.id
  activeUntil=Date.now()+dur*1000
  onChange?.()
  return currentActive()
 }

 function clear(){
  generation++
  activeSlotId=null
  activeUntil=0
  onChange?.()
 }

 async function recordClick(slot,region='US'){
  const reg=String(region||'US').toUpperCase().slice(0,6)
  return updateSlot(slot,s=>({...s,clicks:(Number(s.clicks)||0)+1,
   clicksByRegion:{...s.clicksByRegion,[reg]:(Number(s.clicksByRegion?.[reg])||0)+1}}))
 }

 function schedule(){
  clearInterval(tickTimer)
  tickTimer=null
  const rot=getRotator()
  if(!rot?.enabled||!(rot.slots||[]).length)return
  const ms=Math.min(60,Math.max(1,Number(rot.intervalMinutes)||10))*60000
  tickTimer=setInterval(()=>{
   const r=getRotator()
   if(!r?.enabled||!(r.slots||[]).length)return
   void trigger().catch(()=>onError?.())
  },ms)
  tickTimer.unref?.()
 }

 // Auto-expire watcher to clear the lower-third cleanly when duration ends
 const expireTimer=setInterval(()=>{
  if(activeSlotId&&Date.now()>activeUntil){
   activeSlotId=null;activeUntil=0;onChange?.()
  }
 },1000)
 expireTimer.unref?.()

 schedule()

 return {
  currentActive,
  trigger,
  clear,
  recordClick,
  schedule,
  stop(){
   generation++
   clearInterval(tickTimer)
   clearInterval(expireTimer)
  }
 }
}
