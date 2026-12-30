// Single-source-of-truth Hosting Provider & 1-Click Deploy Registry.
// To activate your hosting affiliate / referral links globally across /, /deploy,
// and the Launch Wizard, either paste your approved URLs into AFFILIATE_OVERRIDES below
// OR set the corresponding environment variables (AFFILIATE_RAILWAY_URL, etc.).
// Clear FTC disclosure ("Referral link") is rendered automatically whenever an affiliate URL is active.

export const SUPPORT_LINKS={
 coffee:'https://buymeacoffee.com/itsanderz',
 twitch:'https://www.twitch.tv/draebob',
 repo:'https://github.com/itsanderz/247ctrl'
}

// Paste your approved affiliate / referral URLs here once signed up (or use env vars):
const AFFILIATE_OVERRIDES={
 railway:'',       // Env: AFFILIATE_RAILWAY_URL       (15% recurring x 12 mo + $20 user credit)
 digitalocean:'',  // Env: AFFILIATE_DIGITALOCEAN_URL  (10% recurring x 12 mo + $200 user credit)
 hostinger:'',     // Env: AFFILIATE_HOSTINGER_URL     (up to 60% commission on KVM VPS)
 vultr:''          // Env: AFFILIATE_VULTR_URL         (up to $100 CPA bounty + user promo credit)
}

function safeHttps(raw){
 if(!raw)return ''
 try{
  const u=new URL(String(raw).trim())
  return u.protocol==='https:'&&!u.username&&!u.password?u.href:''
 }catch{return ''}
}

function pickUrl(id,envKey,fallbackUrl){
 const custom=safeHttps(process.env[envKey]||AFFILIATE_OVERRIDES[id])
 return {url:custom||fallbackUrl,isAffiliate:Boolean(custom)}
}

const REPO='https://github.com/itsanderz/247ctrl'
export const ONE_LINE_INSTALL='curl -fsSL https://raw.githubusercontent.com/itsanderz/247ctrl/main/install.sh | bash'

export function getHostingProviders(){
 const rw=pickUrl('railway','AFFILIATE_RAILWAY_URL',`https://railway.app/new/template?template=${encodeURIComponent(REPO)}`)
 const dO=pickUrl('digitalocean','AFFILIATE_DIGITALOCEAN_URL',`https://cloud.digitalocean.com/apps/new?repo=${encodeURIComponent(REPO+'/tree/main')}`)
 const hs=pickUrl('hostinger','AFFILIATE_HOSTINGER_URL','https://www.hostinger.com/vps-hosting')
 const vu=pickUrl('vultr','AFFILIATE_VULTR_URL','https://www.vultr.com/products/cloud-compute/')

 return [
  {
   id:'hetzner',
   name:'Hetzner Cloud',
   category:'vps',
   badge:'Guided Browser Setup',
   highlight:'~€4.50/mo · 20 TB traffic included',
   summary:'Zero-terminal guided installer right on this page. Best raw egress economics for 24/7 1080p60 channels.',
   deployType:'builtin',
   deployUrl:'#hetzner-installer',
   cta:'Use guided installer below',
   isAffiliate:false,
   disclosure:''
  },
  {
   id:'railway',
   name:'Railway',
   category:'paas',
   badge:'1-Click Template',
   highlight:'Instant deploy · Auto-TLS · $20 starter credit',
   summary:'Click once to spin up the official 247ctrl Docker container with persistent storage and automatic HTTPS.',
   deployType:'oneclick',
   deployUrl:rw.url,
   cta:'Deploy on Railway',
   isAffiliate:rw.isAffiliate,
   disclosure:rw.isAffiliate?'#ad · Partner referral link':''
  },
  {
   id:'digitalocean',
   name:'DigitalOcean',
   category:'paas',
   badge:'1-Click App Platform',
   highlight:'App Platform or Droplet · $200 trial credit',
   summary:'Launch directly from our .do/deploy.template.yaml spec or run the 1-line installer on an Ubuntu Droplet.',
   deployType:'oneclick',
   deployUrl:dO.url,
   cta:'Deploy to DigitalOcean',
   isAffiliate:dO.isAffiliate,
   disclosure:dO.isAffiliate?'#ad · Partner referral link':''
  },
  {
   id:'render',
   name:'Render',
   category:'paas',
   badge:'1-Click Blueprint',
   highlight:'render.yaml Blueprint · Persistent SSD',
   summary:'Zero-config Blueprint deployment straight from GitHub with automatic TLS and health checks.',
   deployType:'oneclick',
   deployUrl:`https://render.com/deploy?repo=${encodeURIComponent(REPO)}`,
   cta:'Deploy to Render',
   isAffiliate:false,
   disclosure:''
  },
  {
   id:'hostinger',
   name:'Hostinger KVM VPS',
   category:'vps',
   badge:'1-Line VPS Install',
   highlight:'NVMe KVM VPS · Generous bandwidth',
   summary:'Spin up an Ubuntu 24.04 KVM VPS and paste our single-line installer for full root ownership and 24/7 uptime.',
   deployType:'vps-script',
   deployUrl:hs.url,
   cta:'Get Hostinger VPS',
   installCmd:ONE_LINE_INSTALL,
   isAffiliate:hs.isAffiliate,
   disclosure:hs.isAffiliate?'#ad · Partner referral link':''
  },
  {
   id:'vultr',
   name:'Vultr Cloud Compute',
   category:'vps',
   badge:'1-Line VPS Install',
   highlight:'32 global regions · High-frequency NVMe',
   summary:'Deploy close to Twitch or YouTube ingest POPs in 32 regions, then run our 1-line installer with --lan or Tailscale.',
   deployType:'vps-script',
   deployUrl:vu.url,
   cta:'Get Vultr VPS',
   installCmd:ONE_LINE_INSTALL,
   isAffiliate:vu.isAffiliate,
   disclosure:vu.isAffiliate?'#ad · Partner referral link':''
  },
  {
   id:'coolify',
   name:'Coolify / Fly.io / Docker',
   category:'selfhost',
   badge:'Compose & TOML',
   highlight:'Bring your own server or edge host',
   summary:'Includes ready-to-paste deploy/coolify.yaml, deploy/fly.toml, and compose.yaml for any Linux machine.',
   deployType:'docs',
   deployUrl:'/docs#server-setup',
   cta:'View Docker & Coolify guide',
   installCmd:ONE_LINE_INSTALL,
   isAffiliate:false,
   disclosure:''
  }
 ]
}
