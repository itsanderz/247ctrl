// Zero-dependency Affiliate Commerce, Geo-Aware Amazon OneLink & FTC Compliance Engine.
// - Auto-detects Amazon Associates, Shopify, LTK, Impact, Epic Creator, and custom affiliate links.
// - Auto-injects saved Amazon Associate tag (?tag=...), regional OneLink tags (US/UK/DE/CA/JP/FR/IT/ES/AU),
//   and optional UTM parameters.
// - Lints callout text against common Amazon Associates TOS traps (e.g. "support the stream").
// - Generates clear, proximate FTC-compliant disclosures (#ad · Paid Link) and statutory footers.

export const AMAZON_STOREFRONTS={
 US:'www.amazon.com',
 UK:'www.amazon.co.uk',
 DE:'www.amazon.de',
 CA:'www.amazon.ca',
 JP:'www.amazon.co.jp',
 FR:'www.amazon.fr',
 IT:'www.amazon.it',
 ES:'www.amazon.es',
 AU:'www.amazon.com.au'
}

const AMAZON_HOSTS=/(^|\.)amazon\.(com|co\.uk|de|ca|co\.jp|fr|it|es|com\.au|in|nl|se|pl|com\.br|com\.mx|sg|ae|sa)$/i
const AMAZON_SHORT=/(^|\.)(amzn\.to|a\.co|amzn\.eu|amzn\.asia)$/i
const LTK_HOSTS=/(^|\.)(shopltk\.com|liketk\.it|rstyle\.me)$/i
const IMPACT_HOSTS=/(^|\.)(sjv\.io|pxf\.io|evyy\.net|7eer\.net|impact\.com)$/i
const SHOPIFY_HOSTS=/(^|\.)myshopify\.com$/i
const EPIC_HOSTS=/(^|\.)store\.epicgames\.com$/i

const AFFILIATE_PARAMS=['tag','ref','aff','aff_id','affiliate','affiliate_id','partner','via','sca_ref','irclickid','epic_creator_id','creator','subid']

const NETWORK_LABELS={
 amazon:'Amazon Associates',
 shopify:'Shopify Affiliate',
 ltk:'LTK',
 impact:'Impact',
 epic:'Epic Creator',
 custom:'Affiliate',
 direct:'Direct'
}

const RISKY_AMAZON_PHRASES=[
 /\bsupport\s+(?:the\s+|my\s+)?(?:stream|channel|show|creator)\b/i,
 /\bno\s+extra\s+cost\b/i,
 /\bhelp\s+(?:support|fund)\b/i,
 /\btip\s+me\s+by\b/i,
 /\bdonate\s+(?:by|through|via)\b/i,
 /\bfree\s+way\s+to\s+support\b/i
]

export function cleanAmazonTag(raw){
 const tag=String(raw||'').trim().slice(0,40)
 if(!tag)return ''
 if(!/^[a-zA-Z0-9._-]{2,40}$/.test(tag))throw Error('Amazon Associate tag may only contain letters, numbers, hyphens, underscores, or periods.')
 return tag
}

export function cleanUtmSource(raw){
 return String(raw||'').trim().toLowerCase().replace(/[^a-z0-9._-]/g,'').slice(0,32)
}

export function normalizeRegion(raw){
 const r=String(raw||'').trim().toUpperCase()
 if(r==='GB')return 'UK'
 return Object.hasOwn(AMAZON_STOREFRONTS,r)?r:''
}

// Accepts either an object {UK:'tag-21', DE:'tag-21'} or compact string "UK=tag-21, DE=tag-21".
export function cleanGeoTags(raw){
 const out={}
 if(!raw)return out
 if(typeof raw==='string'){
  for(const part of raw.split(/[,;\n]+/)){
   const trimmed=part.trim()
   if(!trimmed)continue
   const [k,v]=trimmed.split(/[:=]/).map(s=>s.trim())
   const reg=normalizeRegion(k)
   if(!reg)throw Error('Unsupported Amazon region code: '+k+'. Use US, UK, DE, CA, JP, FR, IT, ES, or AU.')
   const tag=cleanAmazonTag(v)
   if(tag)out[reg]=tag
  }
  return out
 }
 if(typeof raw==='object'&&!Array.isArray(raw)){
  for(const [k,v] of Object.entries(raw)){
   if(!v)continue
   const reg=normalizeRegion(k)
   if(!reg)throw Error('Unsupported Amazon region code: '+k+'.')
   const tag=cleanAmazonTag(v)
   if(tag)out[reg]=tag
  }
 }
 return out
}

export function formatGeoTags(geoTags={}){
 return Object.entries(geoTags||{}).filter(([k,v])=>Object.hasOwn(AMAZON_STOREFRONTS,k)&&v).map(([k,v])=>`${k}=${v}`).join(', ')
}

export function extractAmazonAsin(rawUrl){
 if(!rawUrl)return ''
 let u
 try{u=new URL(rawUrl)}catch{return ''}
 if(!AMAZON_HOSTS.test(u.hostname.toLowerCase()))return ''
 const m=/\/(?:dp|gp\/product|gp\/aw\/d|product)\/([A-Z0-9]{10})(?:[/?#]|$)/i.exec(u.pathname)
 return m?m[1].toUpperCase():''
}

export function detectViewerRegion(headers={},explicitRegion=''){
 const forced=normalizeRegion(explicitRegion)
 if(forced)return forced
 const h={}
 for(const [k,v] of Object.entries(headers||{}))h[k.toLowerCase()]=String(v||'')
 for(const key of ['cf-ipcountry','x-vercel-ip-country','cloudfront-viewer-country','x-country-code']){
  const reg=normalizeRegion(h[key])
  if(reg)return reg
 }
 const al=h['accept-language']||''
 const tokens=al.split(',').map(s=>s.split(';')[0].trim())
 for(const tok of tokens){
  const parts=tok.split(/[-_]/)
  if(parts.length>=2){
   const reg=normalizeRegion(parts[1])
   if(reg)return reg
  }
  const lang=parts[0].toLowerCase()
  if(lang==='ja')return 'JP'
  if(lang==='de')return 'DE'
  if(lang==='fr')return 'FR'
  if(lang==='it')return 'IT'
  if(lang==='es')return 'ES'
 }
 return 'US'
}

export function detectAffiliateNetwork(rawUrl,explicitAffiliate=false){
 if(!rawUrl)return {network:'direct',isAffiliate:Boolean(explicitAffiliate)}
 let u
 try{u=new URL(rawUrl)}catch{return {network:'direct',isAffiliate:Boolean(explicitAffiliate)}}
 const host=u.hostname.toLowerCase()
 if(AMAZON_HOSTS.test(host)||AMAZON_SHORT.test(host))return {network:'amazon',isAffiliate:true,shortener:AMAZON_SHORT.test(host)}
 if(LTK_HOSTS.test(host))return {network:'ltk',isAffiliate:true,shortener:true}
 if(IMPACT_HOSTS.test(host))return {network:'impact',isAffiliate:true,shortener:true}
 if(EPIC_HOSTS.test(host)&&(u.searchParams.has('epic_creator_id')||u.searchParams.has('creator')||explicitAffiliate))return {network:'epic',isAffiliate:true,shortener:false}
 if(SHOPIFY_HOSTS.test(host)){
  const hasAff=u.searchParams.has('sca_ref')||u.searchParams.has('ref')||explicitAffiliate
  return {network:hasAff?'shopify':'direct',isAffiliate:hasAff,shortener:false}
 }
 const hasAffiliateParam=AFFILIATE_PARAMS.some(p=>u.searchParams.has(p))||u.searchParams.get('utm_medium')==='affiliate'
 if(hasAffiliateParam||explicitAffiliate)return {network:'custom',isAffiliate:true,shortener:false}
 return {network:'direct',isAffiliate:false,shortener:false}
}

export function resolveAffiliateUrl(rawUrl,settings={}){
 if(!rawUrl)return {resolvedUrl:'',tagInjected:false,utmInjected:false}
 let u
 try{u=new URL(rawUrl)}catch{return {resolvedUrl:rawUrl,tagInjected:false,utmInjected:false}}
 if(u.protocol!=='https:')return {resolvedUrl:rawUrl,tagInjected:false,utmInjected:false}
 const host=u.hostname.toLowerCase()
 let tagInjected=false
 let utmInjected=false
 const tag=settings?.amazonTag?String(settings.amazonTag).trim():''
 if(AMAZON_HOSTS.test(host)&&tag&&!u.searchParams.has('tag')){
  u.searchParams.set('tag',tag)
  tagInjected=true
 }
 const utmSource=settings?.utmSource?cleanUtmSource(settings.utmSource):''
 if(utmSource&&!AMAZON_HOSTS.test(host)&&!AMAZON_SHORT.test(host)&&!LTK_HOSTS.test(host)&&!IMPACT_HOSTS.test(host)&&!u.searchParams.has('utm_source')){
  u.searchParams.set('utm_source',utmSource)
  if(!u.searchParams.has('utm_medium'))u.searchParams.set('utm_medium','247ctrl')
  utmInjected=true
 }
 return {resolvedUrl:u.toString(),tagInjected,utmInjected}
}

// Geo-aware Amazon OneLink destination resolver: routes international viewers to
// their local Amazon storefront with the matching regional Associate tag when configured.
export function resolveGeoDestination(rawUrl,settings={},viewerRegion='US'){
 const region=normalizeRegion(viewerRegion)||'US'
 const base=resolveAffiliateUrl(rawUrl,settings)
 const asin=extractAmazonAsin(rawUrl)
 if(!asin)return {resolvedUrl:base.resolvedUrl||rawUrl,region,localized:false,asin:''}
 const geoTags=settings?.amazonGeoTags||{}
 const regionTag=geoTags[region]||(region==='US'?settings?.amazonTag:'')
 if(regionTag&&AMAZON_STOREFRONTS[region]){
  const u=new URL(`https://${AMAZON_STOREFRONTS[region]}/dp/${asin}`)
  u.searchParams.set('tag',regionTag)
  return {resolvedUrl:u.toString(),region,localized:region!=='US'||Boolean(geoTags[region]),asin}
 }
 return {resolvedUrl:base.resolvedUrl||rawUrl,region,localized:false,asin}
}

export function lintCompliance({title='',note='',cta='',network='direct',isAffiliate=false}){
 const warnings=[]
 const combined=[title,note,cta].filter(Boolean).join(' ')
 if(network==='amazon'){
  for(const rx of RISKY_AMAZON_PHRASES){
   if(rx.test(combined)){
    warnings.push('Amazon Associates TOS prohibits asking viewers to click to "support the stream" or "at no extra cost". Use neutral wording like "Check price on Amazon".')
    break
   }
  }
 }
 if(isAffiliate&&/\b(100%|guaranteed|best price|lowest price)\b/i.test(combined)&&network==='amazon'){
  warnings.push('Amazon prohibits static price claims or guarantees; prices on Amazon change frequently.')
 }
 return {compliant:warnings.length===0,warnings}
}

export function buildChatSnippet({title,network,isAffiliate,watchUrl}){
 const prefix=isAffiliate?'#ad ':''
 const suffix=network==='amazon'?' (Paid link · As an Amazon Associate I earn from qualifying purchases)':(isAffiliate?' (Affiliate link)':'')
 const dest=watchUrl||'/watch'
 return `${prefix}${title||'Featured item'} — view details & link on the channel guide: ${dest}${suffix}`
}

export function analyzeAffiliateCue(input={},settings={}){
 const url=String(input?.url||'').trim()
 const explicit=Boolean(input?.isAffiliate||input?.affiliate?.isAffiliate)
 const {resolvedUrl,tagInjected,utmInjected}=resolveAffiliateUrl(url,settings)
 const detected=detectAffiliateNetwork(resolvedUrl||url,explicit)
 const network=detected.network
 const isAffiliate=Boolean(detected.isAffiliate)
 const asin=network==='amazon'?extractAmazonAsin(url):''
 const availableRegions=asin
  ?[...new Set([...(settings?.amazonTag?['US']:[]),...Object.keys(settings?.amazonGeoTags||{})])].filter(r=>Object.hasOwn(AMAZON_STOREFRONTS,r))
  :[]
 const customBadge=String(input?.disclosureLabel||input?.affiliate?.disclosureBadge||'').trim().slice(0,32)
 const disclosureBadge=isAffiliate?(customBadge||(network==='amazon'?'#ad · Paid Link':'#ad · Affiliate')):''
 const statutoryNotice=network==='amazon'
  ?'As an Amazon Associate I earn from qualifying purchases.'
  :(isAffiliate?'Paid affiliate link. This channel may earn a commission on qualifying purchases.':'')
 const lint=lintCompliance({title:input?.title,note:input?.note,cta:input?.cta,network,isAffiliate})
 return {
  network,
  networkLabel:NETWORK_LABELS[network]||'Direct',
  isAffiliate,
  tagInjected,
  utmInjected,
  asin,
  availableRegions,
  resolvedUrl:resolvedUrl||url,
  disclosureBadge,
  statutoryNotice,
  warnings:lint.warnings,
  compliant:lint.compliant
 }
}
