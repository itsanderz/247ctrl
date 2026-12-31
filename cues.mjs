import {randomUUID} from 'node:crypto'
import {qrSvg} from './qr.mjs'
import {validateHotspot} from './hotspots.mjs'
import {analyzeAffiliateCue} from './affiliate.mjs'

// Post-editing timeline cues for recorded reruns:
// - Live Shopping / Merch / Affiliate Product Drops (Amazon Associates, Shopify, LTK, Impact + auto QR & FTC disclosures)
// - Chapters & Hype Moments
// - Community Callouts / Sponsor Slates
// Zero video re-encoding required: cues trigger synchronously over SSE onto /watch and /watch?overlay=1.

export function validateCue(input,settings={}){
 const type=String(input?.type||'product')
 if(!['product','chapter','callout'].includes(type))throw Error('Cue type must be product, chapter, or callout.')
 const atSec=Number(input?.atSec??0)
 const durationSec=Math.min(300,Math.max(5,Number(input?.durationSec??45)))
 if(!Number.isFinite(atSec)||atSec<0||atSec>360000)throw Error('Enter a valid timestamp in seconds.')
 const title=String(input?.title||'').trim().slice(0,80)
 if(!title)throw Error('Enter a cue title or product name.')
 const price=String(input?.price||'').trim().slice(0,24)
 const code=String(input?.code||'').trim().slice(0,32)
 const note=String(input?.note||'').trim().slice(0,160)
 const cta=String(input?.cta||(type==='product'?'Shop now':'Learn more')).trim().slice(0,32)
 const url=String(input?.url||'').trim().slice(0,240)
 if(url&&!/^https:\/\/[^\s]+$/i.test(url))throw Error('Product or callout URL must start with https://')
 const hotspot=validateHotspot(input?.hotspot)
 const affiliate=url||input?.isAffiliate?analyzeAffiliateCue({...input,title,note,cta,url},settings):null
 return {
  id:input?.id||randomUUID(),
  type,atSec:+atSec.toFixed(1),durationSec:Math.round(durationSec),
  title,price,code,note,cta,url,
  clicks:Math.max(0,Number(input?.clicks||0)||0),
  ...(affiliate?{affiliate}:{}),
  ...(hotspot?{hotspot}:{})
 }
}

// Public cue artwork only. Keep a single SVG across repeated viewer polls.
let lastQrUrl='',lastQr=''
export function attachQr(cue,settings={},opts={}){
 if(!cue)return null
 const affiliate=cue.url||cue.affiliate?.isAffiliate?analyzeAffiliateCue(cue,settings):cue.affiliate||null
 const targetUrl=affiliate?.resolvedUrl||cue.url||''
 const qrUrl=opts.shortBase&&cue.id&&targetUrl?`${opts.shortBase.replace(/\/$/,'')}/go/${encodeURIComponent(cue.id)}`:targetUrl
 let qr=''
 if(qrUrl){
  if(qrUrl===lastQrUrl)qr=lastQr
  else try{
   qr=qrSvg(qrUrl,{fg:'#100e1b',bg:'#ffffff',quiet:2,pixel:4})
   lastQrUrl=qrUrl;lastQr=qr
  }catch{}
 }
 return {
  ...cue,
  ...(affiliate?{affiliate}:{}),
  shortPath:cue.id&&targetUrl?`/go/${encodeURIComponent(cue.id)}`:'',
  qr
 }
}

export function activeCueAt(cues=[],elapsedSec=0,settings={},opts={}){
 for(const c of cues){
  if(elapsedSec>=c.atSec&&elapsedSec<c.atSec+c.durationSec)return attachQr(c,settings,opts)
 }
 return null
}
