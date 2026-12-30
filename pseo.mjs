// Zero-dependency Programmatic SEO (pSEO) + AEO / GEO Content & Schema Engine for 247ctrl.
// Renders 5 Hub Directories + 26 High-Intent Spoke Pages + 3 Interactive Free Micro-Tools
// with rich JSON-LD (BreadcrumbList, FAQPage, SoftwareApplication, HowTo, WebApplication, TechArticle),
// real verified competitor facts, live hosting affiliate URLs from providers.mjs, and zero thin doorway copy.

import {getHostingProviders,ONE_LINE_INSTALL,SUPPORT_LINKS} from './providers.mjs'

const REPO='https://github.com/itsanderz/247ctrl'
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')

// 1. VERIFIED "VS / ALTERNATIVE TO" COMPARISONS (strictly published pricing & factual differences)
export const COMPARISONS=[
 {
  slug:'upstream',
  name:'Upstream.so',
  publishedPrice:'$30–$40 / mo (100–200 GB storage)',
  headline:'247ctrl vs Upstream.so — Free Open-Source Alternative',
  desc:'Compare 247ctrl (free AGPL-3.0 self-hosted) against Upstream.so ($30–$40/mo, 100–200 GB cap) for 24/7 Twitch and YouTube streaming.',
  whenOther:'Choose Upstream.so if you want zero server management and your library fits comfortably under 100–200 GB.',
  when247:'Choose 247ctrl if you want $0 software rent, 100 GB single-file uploads, Encore auto-pause when you go live, decoded Shield freeze/silence failover, Amazon affiliate QR drops, and full key ownership.',
  rows:[
   ['Software cost','$0 forever (AGPL-3.0)','$30/mo (1080p30) · $40/mo (1080p60)'],
   ['Storage cap','Your disk (up to 100 GB/file)','100 GB – 200 GB published tier'],
   ['Simultaneous outputs','Up to 5 (RTMP / RTMPS / SRT)','Multiple destinations included'],
   ['Encore live auto-yield','Built-in (pauses reruns when main Twitch goes live)','Manual / separate workflow'],
   ['Freeze & silence Shield','Decoded 8s freeze, silence & A/V drift failover','Backup feed'],
   ['Live Shopping & Amazon Affiliates','Built-in QR drops, Geo OneLink & FTC #ad linter','Not included'],
   ['Mobile Pocket Remote','Zero-trust QR PWA (iOS & Android)','Web dashboard'],
   ['Stream key ownership','Local AES-256-GCM vault (never leaves your host)','Hosted SaaS']
  ],
  faqs:[
   ['Can I migrate from Upstream.so to 247ctrl without re-encoding my videos?','Yes. Upload your existing H.264/AAC MP4s to 247ctrl and it stream-copies at near-zero CPU. Mismatched clips auto-conform once in the background.'],
   ['How much does self-hosting 247ctrl actually cost compared to Upstream.so?','247ctrl software is $0. A raw 20 TB VPS on Hetzner starts around €4.50/mo, saving $280–$400+/year while removing 100–200 GB storage caps.']
  ]
 },
 {
  slug:'gyre',
  name:'Gyre.pro',
  publishedPrice:'$49 / mo Start tier (35 GB storage, 1 stream)',
  headline:'247ctrl vs Gyre.pro — Free Open-Source Alternative',
  desc:'Compare 247ctrl against Gyre.pro ($49/mo Start tier with 35 GB storage limit) for 24/7 YouTube Live and Twitch channels.',
  whenOther:'Choose Gyre.pro if you prefer a managed SaaS web console and only need up to 35 GB of video storage.',
  when247:'Choose 247ctrl if you run a large VOD archive (100+ GB), stream to both Twitch and YouTube simultaneously, need Encore live handoff, or want zero monthly software lock-in.',
  rows:[
   ['Software cost','$0 forever (AGPL-3.0)','$49/mo (Start published tier)'],
   ['Storage limit','Your own SSD / VPS (100 GB per file)','35 GB on Start tier'],
   ['Destinations per engine','Up to 5 (Twitch, YouTube, Kick, SRT)','1 simultaneous program on Start'],
   ['Auto-Conform mixed videos','Built-in local FFmpeg auto-conform','Cloud conversion'],
   ['Live Queue edits (0 drops)','After clip / Now / Scheduled time','Managed schedule'],
   ['24h TV Guide & XMLTV EPG','Public /watch + /epg.xml + chat !vote / !rate','Not included'],
   ['AI / Agent SDK & MCP','OpenAPI 3.1, JS/Python SDKs, Read-Only MCP','Closed SaaS']
  ],
  faqs:[
   ['Does 247ctrl handle mixed resolutions like Gyre.pro?','Yes. Drop any MP4, MOV, MKV, or WebM into Channel Mode and Auto-Conform matches mismatched clips to Clip 1’s exact H.264/AAC profile automatically.'],
   ['Can I broadcast to YouTube Live 24/7 without paying $49/month?','Yes. Self-host 247ctrl on your computer for free or on a raw VPS/PaaS from /deploy for a fraction of $49/mo with full storage ownership.']
  ]
 },
 {
  slug:'vodpilot',
  name:'VODPilot',
  publishedPrice:'€100 / mo + VAT (1 TB storage)',
  headline:'247ctrl vs VODPilot — Free Open-Source Twitch Rerun Alternative',
  desc:'Compare 247ctrl (free AGPL-3.0) against VODPilot (€100/mo + VAT) for 24/7 Twitch VOD replay channels with Encore live handoff and chat voting.',
  whenOther:'Choose VODPilot if you want fully managed Twitch rerun hosting and are comfortable paying €100+/month.',
  when247:'Choose 247ctrl if you want to save €1,000+/year while keeping Twitch VOD imports, Encore auto-yield, zero-OAuth chat !vote & !rate, affiliate shopping QR drops, and full server ownership.',
  rows:[
   ['Software cost','$0 forever (AGPL-3.0)','€100/mo + VAT published'],
   ['Twitch VOD import','Direct public VOD import up to 100 GB','Managed VOD sync'],
   ['Pause when main goes live','Encore auto-yield (~30s Twitch check)','Managed handoff'],
   ['Chat viewer voting','Zero-OAuth Twitch + Kick + YouTube !vote 1/2','Included'],
   ['Multi-platform destinations','Up to 5 (Twitch, YouTube, Kick, SRT)','Twitch + up to 3 platforms'],
   ['Sponsor rotator & Brand CSV','Built-in impressions, clicks, CTR & CSV','Not included'],
   ['Encrypted local vault','AES-256-GCM on your own box','Third-party hosted']
  ],
  faqs:[
   ['Does 247ctrl pause my Twitch rerun channel when I go live like VODPilot?','Yes. Enable Encore in Autopilot with your main Twitch handle — 247ctrl checks Twitch ~every 30s and pauses replays automatically when you go live.'],
   ['Can viewers still vote for the next VOD in Twitch chat?','Yes. 247ctrl connects anonymously to Twitch IRC (zero OAuth or bot account required) and reads !vote 1, !vote 2, !rate 1-5, and !fire live.']
  ]
 },
 {
  slug:'nonstopvod',
  name:'NONSTOPVOD',
  publishedPrice:'€20 Lite (150 GB) · €40 Plus (400 GB) · €60 Creator (1 TB)',
  headline:'247ctrl vs NONSTOPVOD — Open-Source 24/7 Replay Alternative',
  desc:'Compare 247ctrl against NONSTOPVOD (€20–€60/mo tiered storage plans) for Twitch & YouTube 24/7 replay channels.',
  whenOther:'Choose NONSTOPVOD if you prefer turnkey managed Twitch archiving with tiered storage billing.',
  when247:'Choose 247ctrl if you want unlimited local disk scaling (no €8/250 GB surcharges), decoded live OBS Shield failover, Live Shopping QR drops, and full open-source ownership.',
  rows:[
   ['Software cost','$0 forever (AGPL-3.0)','€20 – €60/mo (+ €8 / 250 GB)'],
   ['Live OBS failover Shield','Decoded 8s freeze, silence & drift failover','Empty-queue fallback only'],
   ['Simultaneous destinations','Up to 5 included free','Extra destinations on Creator tier'],
   ['Portable channel manifest','Secret-free channel.247.json export','Vendor locked'],
   ['Closed Captions & OBS Safe Zones','WebVTT/SRT upload + Twitch/YouTube safe presets','Not included']
  ],
  faqs:[
   ['How is 247ctrl Shield different from a basic empty-queue fallback?','Shield monitors a live OBS/SRT feed for disconnects AND decoded 8-second frozen video, silence, or audio clock slip, switching seamlessly to your backup playlist and returning when live recovers.']
  ]
 },
 {
  slug:'streamloop',
  name:'Streamloop',
  publishedPrice:'$14 / mo (1080p30, 1 destination, 25 GB active queue)',
  headline:'247ctrl vs Streamloop — Unlimited Queue & 1080p60 Alternative',
  desc:'Compare 247ctrl against Streamloop ($14/mo, 1080p30, 25 GB active playlist cap) for full 1080p60 multistreaming without queue limits.',
  whenOther:'Choose Streamloop if you only need a single 1080p30 destination with under 25 GB in your active loop.',
  when247:'Choose 247ctrl if you stream at 1080p60, need more than 25 GB in your active queue, broadcast to both Twitch and YouTube at once, or want zero recurring SaaS fees.',
  rows:[
   ['Software cost','$0 forever (AGPL-3.0)','$14/mo published base tier'],
   ['Frame rate & resolution','Full 1080p60 / 4K stream copy','1080p30 on base tier'],
   ['Active queue allowance','Full disk (100 GB per file)','25 GB active playlist allowance'],
   ['Destinations','Up to 5 simultaneous outputs','1 destination on base tier'],
   ['Zero-drop live queue swaps','Swap clips while on air with 0 retries','Restart required on edits']
  ],
  faqs:[
   ['Does 247ctrl limit how many gigabytes can be in my active playlist?','No. Your active playlist can use your entire disk (up to 100 GB per individual file) with zero artificial active-queue caps.']
  ]
 },
 {
  slug:'livereacting',
  name:'LiveReacting',
  publishedPrice:'$33 / mo per 24/7 stream (billed annually)',
  headline:'247ctrl vs LiveReacting — Self-Hosted Interactive 24/7 Alternative',
  desc:'Compare 247ctrl against LiveReacting ($33/mo per stream billed annually) for interactive 24/7 broadcasts with live chat polls, ratings, and shopping drops.',
  whenOther:'Choose LiveReacting if you specifically need browser-based trivia/game studio templates hosted in the cloud.',
  when247:'Choose 247ctrl if you want interactive 24/7 reruns (live chat polls, 1–5 star ratings, spatial affiliate QR drops, 24h EPG, Pocket Remote) without paying $396/year per stream.',
  rows:[
   ['Annual cost per channel','$0 software (+ raw VPS if cloud)','$396/yr billed annually ($33/mo)'],
   ['Interactive audience layer','!vote 1/2, !rate 1-5, reactions, 24h EPG','Trivia / poll studio templates'],
   ['Affiliate & Sponsor commerce','Geo Amazon OneLink, FTC linter & Brand CSV','Manual graphics'],
   ['Self-hosted privacy','100% private localhost or own VPS','Cloud SaaS']
  ],
  faqs:[
   ['Can 247ctrl run interactive chat polls and live ratings on reruns?','Yes. Viewers on Twitch, Kick, YouTube, and /watch can vote with !vote 1/2, rate episodes !rate 1-5, and trigger reactions in real time with zero video re-encoding.']
  ]
 },
 {
  slug:'obs-24-7-pc',
  name:'Running OBS 24/7 on Your PC',
  publishedPrice:'~$15–$40 / mo electricity + GPU wear + sleep crashes',
  headline:'247ctrl vs Running OBS Studio 24/7 on Your PC',
  desc:'Why a dedicated zero-re-encode 247ctrl playout engine beats leaving OBS Studio open 24/7 on your gaming PC.',
  whenOther:'Keep OBS open when you are actively sitting at your desk producing a live camera/mic show — and send OBS into 247ctrl Shield for automatic failover protection.',
  when247:'Use 247ctrl for 24/7 replay channels so your gaming PC can sleep, your GPU stays at 0% load, Windows updates never kill your stream, and your phone controls the channel remotely.',
  rows:[
   ['CPU / GPU usage','~2–5% CPU (H.264/AAC stream copy, 0% GPU)','High GPU/CPU continuous encoding'],
   ['Laptop / PC can sleep?','Yes (on a $5 VPS or mini-PC)','No — PC must stay awake 24/7'],
   ['Live playlist edits','Zero-drop hot swap while on air','Media source reset / stutter'],
   ['Frozen feed protection','Decoded 8s freeze & silence Shield','Manual check required'],
   ['Multi-destination egress','Server fans out to up to 5 outputs','Home upload bottleneck']
  ],
  faqs:[
   ['Can I use OBS Studio AND 247ctrl together?','Yes! That is the best setup: use OBS for your live shows, point OBS into 247ctrl Shield for automatic backup protection, and let 247ctrl run your 24/7 replay channel while your PC sleeps.']
  ]
 }
]

// 2. SELF-HOSTING & AFFILIATE CLOUD PLAYBOOKS
export const SELF_HOST_GUIDES=[
 {
  slug:'hetzner',
  providerId:'hetzner',
  title:'Self-Host a 24/7 Twitch & YouTube Channel on Hetzner Cloud',
  desc:'Launch 247ctrl on Hetzner Cloud in ~4 minutes with our zero-terminal browser installer. Includes 20 TB monthly traffic math and HTTPS setup.',
  recommended:'CX23 or CX33 (2–4 vCPU, 4–8 GB RAM, 20 TB included EU traffic)',
  egressNote:'One 1080p60 stream at 6 Mbps uses ~2.0 TB/month. Hetzner’s 20 TB EU traffic allowance easily covers 2–5 simultaneous destinations with huge headroom.',
  steps:[
   'Open /deploy on 247ctrl and create a dedicated project + read/write API token in Hetzner Console.',
   'Pick Falkenstein, Nuremberg, or Helsinki and select CX23 or CX33 to preview exact monthly EUR pricing.',
   'Save the generated dashboard password, click Deploy to Hetzner, and revoke the temporary API token once HTTPS is ready.',
   'Open your private HTTPS Mission Control dashboard, upload or import VODs, and verify playback with Local Test before going live.'
  ]
 },
 {
  slug:'railway',
  providerId:'railway',
  title:'1-Click Deploy a 24/7 Stream Server on Railway',
  desc:'Deploy 247ctrl on Railway in one click using our official deploy/railway.json template with persistent storage and automatic TLS.',
  recommended:'Hobby / Pro container (1–2 vCPU, 1–2 GB RAM + persistent volume mounted at /data)',
  egressNote:'Best for fast zero-terminal setup, testing, or moderate-bitrate 720p/1080p30 channels. Monitor outbound egress on multi-destination 1080p60 runs.',
  steps:[
   'Click Deploy on Railway below to instantiate 247ctrl directly from GitHub with Dockerfile + deploy/railway.json.',
   'Attach a persistent volume mounted to /data so your encrypted vault, playlist, and EPG survive restarts.',
   'Set PUBLIC_ORIGIN and ADMIN_DIGEST (or use private networking / Tailscale) before adding Twitch or YouTube stream keys.',
   'Open /dashboard, run Try Private Demo, and connect Twitch & YouTube in Channel Mode.'
  ]
 },
 {
  slug:'digitalocean',
  providerId:'digitalocean',
  title:'Deploy 247ctrl on DigitalOcean (1-Click App Platform or Droplet)',
  desc:'Run a 24/7 Twitch and YouTube channel on DigitalOcean via 1-Click App Platform (.do/deploy.template.yaml) or an Ubuntu Droplet.',
  recommended:'Basic Droplet (2 GB RAM / 1–2 vCPU, 2–4 TB transfer) or App Platform Basic XS',
  egressNote:'A $12/mo Droplet includes 2 TB transfer (enough for one 6 Mbps 24/7 stream). For dual Twitch + YouTube 1080p60 (~4 TB/mo), size to 4 TB transfer or lower video bitrate to 3.5–4.5 Mbps.',
  steps:[
   'Click Deploy to DigitalOcean for 1-click App Platform deployment, OR spin up an Ubuntu 24.04 Droplet.',
   'On a Droplet, SSH in and run our auditable 1-line installer: curl -fsSL https://raw.githubusercontent.com/itsanderz/247ctrl/main/install.sh | bash',
   'Run node bin/247.mjs pair to scan your Pocket Remote QR over Tailscale or SSH tunnel.',
   'Add your Twitch VODs or MP4s, rehearse privately, and arm Always On or Encore.'
  ]
 },
 {
  slug:'hostinger',
  providerId:'hostinger',
  title:'Self-Host 247ctrl on Hostinger KVM VPS (1-Line Install)',
  desc:'Run an always-on 24/7 Twitch and YouTube broadcast engine on Hostinger KVM VPS with NVMe storage and generous monthly bandwidth.',
  recommended:'KVM 2 (2 vCPU, 8 GB RAM, 100 GB NVMe, 8 TB bandwidth)',
  egressNote:'8 TB monthly bandwidth comfortably powers 3–4 simultaneous 1080p60 outputs (Twitch + YouTube + Kick) with zero egress surprises.',
  steps:[
   'Provision a Hostinger KVM VPS with Ubuntu 24.04 LTS.',
   'Install Node 22 and FFmpeg, then run our 1-line installer with --lan or --tailscale.',
   'Keep port 3247 private behind an SSH tunnel or Tailscale MagicDNS while sharing /watch publicly via reverse proxy.',
   'Upload your MP4 library or import Twitch VODs and enable Encore live auto-yield.'
  ]
 },
 {
  slug:'vultr',
  providerId:'vultr',
  title:'Deploy 247ctrl on Vultr Cloud Compute (32 Global Regions)',
  desc:'Host 247ctrl close to Twitch and YouTube ingest POPs in 32 Vultr regions using our single-line Bash installer.',
  recommended:'Regular or High Frequency Cloud Compute (2 vCPU, 2–4 GB RAM, 3–4 TB bandwidth)',
  egressNote:'Pick a region geographically close to your primary Twitch/YouTube ingest server (e.g., Ashburn, Frankfurt, Tokyo, Sydney) to minimize RTMP packet loss.',
  steps:[
   'Launch an Ubuntu 24.04 Cloud Compute instance in the region closest to your Twitch/YouTube ingest.',
   'Run curl -fsSL https://raw.githubusercontent.com/itsanderz/247ctrl/main/install.sh | bash',
   'Verify FFmpeg, yt-dlp, and disk space with node bin/247.mjs doctor.',
   'Connect your Twitch & YouTube stream keys inside the encrypted local vault and run Local Test.'
  ]
 },
 {
  slug:'render',
  providerId:'render',
  title:'1-Click Deploy 247ctrl on Render via render.yaml Blueprint',
  desc:'Launch 247ctrl straight from GitHub on Render with our built-in render.yaml Blueprint, persistent SSD disk, and automatic HTTPS.',
  recommended:'Starter Docker Web Service + 25 GB Persistent Disk mounted at /data',
  egressNote:'Ideal for zero-ops testing, interactive /watch TV Guide hosting, and single-destination 720p/1080p30 channels.',
  steps:[
   'Click Deploy to Render below — Render automatically reads render.yaml from the repository.',
   'Confirm the 25 GB persistent disk at /data and environment variables (DATA_DIR=/data, RESUME_BROADCAST=1).',
   'Protect your public dashboard URL with PUBLIC_ORIGIN + ADMIN_DIGEST before storing stream keys.'
  ]
 },
 {
  slug:'coolify',
  providerId:'coolify',
  title:'Self-Host 247ctrl on Coolify (Docker Compose Template)',
  desc:'Add 247ctrl to your existing Coolify server in 60 seconds using deploy/coolify.yaml with automatic Traefik TLS and persistent volumes.',
  recommended:'Any Coolify host with 1+ vCPU, 1 GB RAM, and SSD storage for your MP4 library',
  egressNote:'Coolify lets you run 247ctrl alongside your other self-hosted apps on Hetzner, DigitalOcean, Vultr, or a home server with zero PaaS markup.',
  steps:[
   'In Coolify, create a new Docker Compose resource and paste deploy/coolify.yaml from the 247ctrl repo.',
   'Map a persistent volume to /data and configure your domain with Traefik HTTPS.',
   'Set ADMIN_DIGEST for private dashboard access and share /watch or /epg.xml with your audience.'
  ]
 },
 {
  slug:'docker',
  providerId:'coolify',
  title:'Self-Host 247ctrl with Docker Compose on Any Linux Server or Home PC',
  desc:'Run 247ctrl in one command with docker compose up -d --build --wait on Ubuntu, Debian, macOS, Windows Docker Desktop, or Unraid.',
  recommended:'Docker Engine + Docker Compose v2, 1 GB RAM, SSD volume for recordings',
  egressNote:'Running at home uses your ISP upload bandwidth (plan 6.5 Mbps upload per 1080p60 output). On a VPS, upload stays off your home network completely.',
  steps:[
   'Clone the repository or download the source tarball from /source.',
   'Run docker compose up -d --build --wait (includes Node 22, FFmpeg, ffprobe, and yt-dlp pre-installed).',
   'Open http://127.0.0.1:3247/dashboard and click Try Private Demo with zero stream keys.'
  ]
 }
]

// 3. CREATOR USE-CASE PLAYBOOKS
export const USE_CASES=[
 {
  slug:'lofi-music-24-7',
  tag:'YouTube & Twitch Radio',
  title:'Run a 24/7 Lo-Fi & Music Radio Stream on YouTube and Twitch',
  desc:'Build an always-on 24/7 music or study radio channel with zero-CPU stream copy, dynamic Up Next bumpers, live track ratings (!rate 1-5), and safe YouTube 12-hour archive alerts.',
  profile:'1080p30 H.264 (2.5–3.5 Mbps) + 192 kbps AAC stereo — uses only ~1.1 TB/month per platform.',
  epgTip:'Use 4 EPG blocks (Morning Focus, Afternoon Beats, Late Night Chill, Fan Favorites) so top-rated mixes auto-rotate into prime time.',
  monetization:'Pin rotating affiliate gear drops (headphones, DACs, desk mats) with /watch?overlay=1&safe=youtube and automatic FTC #ad disclosures.',
  steps:[
   'Export loop-friendly H.264 + AAC MP4 visual mixes (or let Auto-Conform normalize mismatched files automatically).',
   'Add a 4-second Zero-GPU "Up Next" bumper between mixes to announce track credits.',
   'Connect YouTube Live + Twitch via encrypted RTMPS presets and enable Always On in Autopilot.',
   'Add the YouTube Safe OBS overlay (/watch?overlay=1&safe=youtube) so viewers see live ratings & current mix without getting covered by YouTube’s seek bar.'
  ],
  faqs:[
   ['Will YouTube archive my 24/7 lo-fi stream?','YouTube typically stops archiving streams longer than 12 hours. Keep your original master MP4s on disk; 247ctrl alerts you at 11.5 hours if you want to rotate streams cleanly.']
  ]
 },
 {
  slug:'podcast-24-7-rerun',
  tag:'Podcast & Video Shows',
  title:'Turn Your Podcast Archive Into a 24/7 Live YouTube & Twitch TV Channel',
  desc:'Transform back-catalog podcast episodes into an interactive 24/7 broadcast network with chapters, closed captions (.srt/.vtt), searchable transcripts, and sponsor lower-thirds.',
  profile:'1080p30 H.264 (3.5–4.5 Mbps) + 160 kbps AAC stereo — crystal-clear speech with ~1.5 TB/mo egress.',
  epgTip:'Program Morning Warmup for classic episodes, Midday Showcase for sponsor episodes, and Prime Time for community top-rated interviews.',
  monetization:'Load your podcast sponsors into the Sponsor & Gear Rotator (every 15 min for 30s) and export formula-safe Brand Deal CSV reports (impressions, clicks, CTR, regions) for advertisers.',
  steps:[
   'Upload your full-length podcast MP4s (resumable up to 100 GB per file) or mount your archive folder read-only via MEDIA_LIBRARY_DIRS.',
   'Run Scan Dead Air to detect long silent pauses, and upload .srt/.vtt closed captions for live OBS CC and searchable /watch transcripts.',
   'Configure your Sponsor & Gear Rotator and publish your 24-hour TV Guide (/watch) and XMLTV feed (/epg.xml).'
  ],
  faqs:[
   ['Can I hand sponsors proof of impressions and clicks from reruns?','Yes. Every time a sponsor slate rotates onto /watch or your OBS overlay, 247ctrl tracks impressions and /go/rot-id clicks by region and exports a ready-to-send CSV report.']
  ]
 },
 {
  slug:'speedrun-vod-marathon',
  tag:'Gaming & Speedrunning',
  title:'24/7 Twitch & YouTube Speedrun / Gaming VOD Marathon Channel',
  desc:'Keep your gaming community together across timezones with Twitch VOD imports, Encore live auto-yield, and zero-OAuth Twitch/Kick/YouTube chat !vote 1/2.',
  profile:'1080p60 H.264 (6.0 Mbps) + 160 kbps AAC stereo — silky 60fps gameplay via 0% re-encode stream copy.',
  epgTip:'Let viewers vote in chat (!vote 1 / !vote 2) to pick the next PB run or tournament VOD with zero-drop boundary switching.',
  monetization:'Drop affiliate links for your controller, mic, capture card, or merch using Geo-Aware Amazon OneLink so US, UK, EU, and CA viewers land on their local store.',
  steps:[
   'Import your public Twitch VODs directly (up to 100 GB manually) or drop local OBS recordings.',
   'Enable Encore with your main Twitch handle so replays automatically pause whenever you go live — never splitting your audience.',
   'Enter your Twitch/Kick/YouTube chat handles in Channel Mode to activate unified !vote 1/2 and !rate 1-5.'
  ],
  faqs:[
   ['How do I stay compliant with Twitch’s rerun rules?','Use a clearly labeled [Rerun] title prefix, check Twitch’s Rerun checkbox, stream to a separate replay channel, and enable Encore so reruns pause whenever your main channel goes live.']
  ]
 },
 {
  slug:'irl-failover-shield',
  tag:'Live & IRL Protection',
  title:'IRL Backpack & Live Stream Failover Shield (Freeze & Silence Protection)',
  desc:'Protect live Twitch and YouTube broadcasts from cellular drops, 8-second frozen video frames, dead mic audio, and A/V clock drift with 1.0-second local failover.',
  profile:'Match your live OBS/IRL encoder (e.g. 1080p60 H.264, 2s keyframe interval, 48 kHz AAC) to your standby backup clip.',
  epgTip:'Keep a 2–5 minute "Be Right Back" highlight reel loaded as your Shield backup playlist so viewers never see a black screen or get disconnected.',
  monetization:'Pin a shoppable merch or sponsor QR card automatically during BRB failover moments using Pocket Remote from your phone.',
  steps:[
   'Run 247ctrl on a cloud VPS so your stream stays online even if your IRL backpack or home internet drops completely.',
   'Point OBS or your SRT/RTMP encoder to 247ctrl’s Live Input and configure your Twitch/YouTube destinations.',
   'Enable Shield decoded monitoring (freeze, silence, drift) and run a private Shield rehearsal before showtime.'
  ],
  faqs:[
   ['Does Shield catch a frozen frame when RTMP packets are still arriving?','Yes. Unlike basic disconnect-only relays, Shield decodes the live feed to detect 8-second frozen video, 8-second silence, or audio clock slip and fails over cleanly.']
  ]
 },
 {
  slug:'live-shopping-amazon-affiliate',
  tag:'Creator Commerce',
  title:'24/7 Live Shopping & Amazon Affiliate QR Drops on Twitch & YouTube',
  desc:'Monetize recorded gear reviews, studio tours, and reruns with Meta SAM 3.1 spatial hotspots, Geo-Aware Amazon OneLink routing, and automatic FTC #ad compliance.',
  profile:'Any H.264/AAC rerun — cues overlay over SSE at 0% GPU cost with zero video re-encoding.',
  epgTip:'Schedule your highest-converting gear reviews in Midday Showcase & Prime Time EPG blocks.',
  monetization:'Save your US + regional Amazon tags (UK, DE, CA, JP, FR, ES, IT, AU), let the Compliance Linter guard against Amazon TOS traps, and track clicks per drop via /go/:id.',
  steps:[
   'Save your Amazon Associate tag and regional geo tags in Channel Mode → Interactive TV & Geo Affiliates.',
   'Open Drops & Cues on any episode, click the product on the video frame (or enter a SAM 3.1 prompt), and paste the Amazon URL.',
   'Add /watch?overlay=1&safe=both&scale=1.25 to OBS so scannable QR codes and mandatory #ad · Paid Link badges appear above player bars.'
  ],
  faqs:[
   ['Why does 247ctrl lint for phrases like "support the stream at no extra cost"?','Amazon Associates TOS prohibits framing affiliate links as tips or incentivized clicks. Our built-in linter catches risky wording before you go live and auto-adds mandatory proximate #ad badges + statutory disclosure.']
  ]
 },
 {
  slug:'coop-creator-network',
  tag:'Collectives & Agencies',
  title:'Multi-Creator 24/7 Co-Op Broadcast Network',
  desc:'Pool VODs from a creator collective or esports org into one shared 24/7 channel with portable Broadcast-as-Code manifests (channel.247.json) and Co-Op roster checks.',
  profile:'Standardize contributors on 1080p60 H.264 + 48 kHz AAC (or Auto-Conform uploads automatically).',
  epgTip:'Assign each creator a dedicated daily EPG block and rotate collective sponsors across every time slot.',
  monetization:'Export per-sponsor Brand Deal CSV reports across the entire collective channel with regional click attribution.',
  steps:[
   'Configure your collective’s Twitch roster in channel.247.json to monitor when any member goes live.',
   'Import member VODs, assign day-parted EPG blocks, and publish your shared /watch TV Guide.',
   'Use Stream-Safe Host Approval mode to pair trusted moderators’ phones to Pocket Remote with per-device Pause/Revoke.'
  ],
  faqs:[
   ['Can we move our Co-Op channel to a bigger server later?','Yes. Export channel.247.json (/api/manifest) to move your channel settings, roster, geo affiliate tags, and playlist structure cleanly with zero stream keys exposed.']
  ]
 }
]

// 4. HIGH-INTENT TROUBLESHOOTING GUIDES (/fix/<slug>)
export const FIX_GUIDES=[
 {
  slug:'youtube-12-hour-stream-archive-limit',
  title:'How to Handle YouTube Live’s 12-Hour Stream Archive Limit on 24/7 Channels',
  desc:'Why YouTube stops archiving live streams longer than 12 hours, and how to run a continuous 24/7 YouTube channel without losing your videos.',
  cause:'YouTube Live streams can stay live indefinitely, but YouTube automatically disables VOD archiving once a continuous broadcast passes 12 hours.',
  fixes:[
   'Always keep your original master MP4s on your 247ctrl server or local archive — never rely on YouTube Live as your primary backup.',
   'Watch 247ctrl’s built-in 11.5-hour YouTube archive guard banner in Channel Mode and Pocket Remote.',
   'If you specifically want every 12-hour segment archived as a separate YouTube VOD, schedule clean daily rotations in Autopilot; otherwise let Always On run continuously.'
  ],
  faqs:[
   ['Does a 24/7 YouTube stream disconnect at 12 hours?','No — YouTube allows streams to continue running past 12 hours; only the automatic VOD archive recording is dropped past the 12-hour mark.']
  ]
 },
 {
  slug:'obs-frozen-frame-failover',
  title:'How to Fix Frozen OBS Video & Dead Audio on Live Streams Automatically',
  desc:'Why standard RTMP disconnect failovers miss frozen frames and muted mics, and how decoded 8-second Shield monitoring fixes it automatically.',
  cause:'Many encoder crashes and IRL cellular stalls keep the TCP/RTMP socket open while sending duplicate frozen frames or silent audio packets, fooling naive disconnect detectors.',
  fixes:[
   'Route your OBS / SRT live feed through 247ctrl Shield on a separate cloud VPS.',
   'Enable decoded live quality checks (freeze, silence, and audio clock drift) in Shield settings.',
   'Rehearse a live cutoff and return privately with zero destinations connected before your real broadcast.'
  ],
  faqs:[
   ['How fast does 247ctrl Shield switch to backup video?','Local failover to a warm backup playlist takes ~1.0 second on a disconnect and triggers after 8 seconds of confirmed frozen video or silence.']
  ]
 },
 {
  slug:'twitch-rerun-disclosure-rules',
  title:'Twitch 24/7 Rerun Rules, Encore Live Handoff & Viewer Trust Checklist',
  desc:'How to run a 24/7 Twitch rerun channel ethically and safely: [Rerun] title prefixes, Rerun checkbox, separate replay channels, and Encore auto-pause.',
  cause:'Viewers report and unsubscribe from channels that disguise reruns as live shows or split audiences across two competing channels at the same time.',
  fixes:[
   'Run 24/7 replays on a dedicated replay channel (or only when offline) and check Twitch’s Rerun flag + add a [Rerun] title prefix.',
   'Enable Encore in 247ctrl Autopilot with your main Twitch handle so replays pause automatically within ~30s whenever you go live.',
   'Display a clear replay indicator via /watch?overlay=1&safe=twitch or download the built-in OBS replay badge.'
  ],
  faqs:[
   ['Does Encore require complex bots to pause my rerun channel?','No. Encore is built directly into 247ctrl’s Autopilot and holds playback safely if a Twitch status check fails.']
  ]
 },
 {
  slug:'ffmpeg-concat-codec-mismatch',
  title:'How to Fix FFmpeg Concat Codec, FPS & Timebase Mismatches in 24/7 Loops',
  desc:'Why FFmpeg concat breaks or stutters between clips with different frame rates, audio sample rates, or pixel formats — and how Auto-Conform solves it.',
  cause:'Zero-CPU stream copy (`-c copy`) requires every MP4 in a concat loop to share identical H.264 8-bit 4:2:0 video dimensions, frame rate, timebase, and AAC-LC audio sample rate/channels.',
  fixes:[
   'Upload videos through 247ctrl Channel Mode — it automatically sends X-Prepare: conform.',
   'Matching clips join the playlist immediately with 0% re-encoding.',
   'Mismatched MOV, MKV, WebM, or differently-encoded MP4 clips are automatically normalized once to match Clip 1’s exact profile, keeping 24/7 playout at near-zero CPU.'
  ],
  faqs:[
   ['Does Auto-Conform re-encode my videos every time they loop?','Never. It normalizes mismatched uploads once at ingest so continuous 24/7 playout runs via pure stream copy.']
  ]
 },
 {
  slug:'24-7-stream-keeps-disconnecting',
  title:'Why Your 24/7 Twitch or YouTube Stream Keeps Disconnecting (and How to Fix It)',
  desc:'Eliminate 49-day FLV timestamp wrap crashes, home ISP drops, cascading multi-output failures, and mid-stream playlist edit resets.',
  cause:'Long-running DIY FFmpeg scripts fail due to 32-bit FLV timestamp rollovers (~49.7 days), home PC sleep/ISP blips, single-destination errors killing sibling outputs, or restarting streams during queue edits.',
  fixes:[
   'Use 247ctrl’s shared FLV relay with monotonic 49-day timestamp unwrapping and per-destination isolated retry supervisors (2s → 300s backoff).',
   'Host on a $5–$10/mo Linux VPS (/deploy) so laptop sleep and home Wi-Fi blips never touch your broadcast.',
   'Edit your queue live using After This Clip, Now, or Scheduled Time — 247ctrl validates replacement readers before switching with zero retries.'
  ],
  faqs:[
   ['If Twitch drops for 10 seconds, will my YouTube stream also disconnect?','No. Each of the up to 5 destinations runs in an isolated supervisor, so a Twitch hiccup retries only Twitch while YouTube keeps streaming uninterrupted.']
  ]
 }
]

// 5. FREE INTERACTIVE MICRO-TOOLS DIRECTORY
export const FREE_TOOLS=[
 {
  slug:'bandwidth-calculator',
  path:'/tools/bandwidth-calculator',
  badge:'Free Calculator',
  title:'24/7 Stream Storage, Bitrate & Monthly Egress Calculator',
  desc:'Calculate exact disk space (GB/TB), monthly outbound traffic across 1–5 Twitch/YouTube destinations, VPS requirements, and yearly savings vs hosted SaaS.'
 },
 {
  slug:'amazon-disclosure-checker',
  path:'/tools/amazon-disclosure-checker',
  badge:'Free Compliance Linter',
  title:'Amazon Associates & FTC Livestream Disclosure Checker',
  desc:'Test your Twitch & YouTube affiliate drop copy for Amazon Associates TOS ban traps, preview 9-region Geo OneLink URLs, and copy FTC-compliant #ad chat commands.'
 },
 {
  slug:'obs-safe-zone-preview',
  path:'/tools/obs-safe-zone-preview',
  badge:'Free OBS Tool',
  title:'Twitch & YouTube OBS Overlay Safe-Zone Visualizer',
  desc:'Preview exact Twitch hover-bar and YouTube bottom seek-bar occlusion zones at 1080p, 1440p, and 4K, and copy your safe-zone OBS Browser Source URL.'
 },
 {
  slug:'obs-countdown',
  path:'/tools/obs-countdown',
  badge:'Free OBS Overlay',
  title:'Free Transparent OBS Countdown Timer Builder',
  desc:'Design and download a zero-login, offline HTML countdown overlay for OBS Studio in seconds.'
 },
 {
  slug:'channel',
  path:'/tools/channel',
  badge:'Free Static Builder',
  title:'Build a Self-Hosted Video Channel Page',
  desc:'Turn local MP4 episodes into a standalone branded episode player page for your own domain.'
 }
]

function faqHtml(faqs=[]){
 if(!faqs.length)return ''
 return `<section class="pSection"><h2>Frequently asked questions</h2><div class="pFaq">${faqs.map(([q,a])=>`<details open><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div></section>`
}

function breadcrumbHtml(items){
 return `<nav class="pCrumb" aria-label="Breadcrumb">${items.map(([label,href],i)=>i<items.length-1?`<a href="${href}">${esc(label)}</a><span aria-hidden="true">/</span>`:`<span>${esc(label)}</span>`).join('')}</nav>`
}

function schemaBundle({root,path,title,desc,crumbs,faqs,extraType,extraFields={}}){
 const url=root?root+path:undefined
 const graph=[
  {
   '@type':'BreadcrumbList',
   itemListElement:crumbs.map(([name,href],i)=>({
    '@type':'ListItem',
    position:i+1,
    name,
    ...(root?{item:root+href}:{})
   }))
  },
  {
   '@type':extraType||'TechArticle',
   name:title,
   headline:title,
   description:desc,
   ...(url?{url}:{}),
   author:{'@type':'Organization',name:'247ctrl',url:REPO},
   ...extraFields
  }
 ]
 if(faqs?.length){
  graph.push({
   '@type':'FAQPage',
   mainEntity:faqs.map(([q,a])=>({'@type':'Question',name:q,acceptedAnswer:{'@type':'Answer',text:a}}))
  })
 }
 return {'@context':'https://schema.org','@graph':graph}
}

function wrapPage({title,desc,body,crumbs,faqs,extraType,extraFields,script='',path}){
 return {
  path,title,desc,
  render(root){
   const schema=schemaBundle({root,path,title,desc,crumbs,faqs,extraType,extraFields})
   const address=root?root+path:''
   const image=root?root+'/dashboard-preview.png':''
   const meta=`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} | 247ctrl</title><meta name="description" content="${esc(desc)}"><link rel="icon" href="/mark.svg"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/pseo.css">`
    +(root?`<link rel="canonical" href="${esc(address)}"><meta property="og:url" content="${esc(address)}"><meta property="og:image" content="${esc(image)}"><meta name="twitter:image" content="${esc(image)}">`:'<meta name="robots" content="noindex,nofollow">')
    +`<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website"><meta property="og:site_name" content="247ctrl"><meta name="twitter:card" content="summary_large_image">`
    +`<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<','\\u003c')}</script>`
    +(script?`<script defer src="${script}"></script>`:'')
   const header=`<header><div class="wrap"><a href="/" class="brand"><img src="/mark.svg" width="32" height="32" alt="">247ctrl</a><nav class="pNav" aria-label="Explore"><a href="/compare">Compare</a><a href="/self-host">Self-Host</a><a href="/use-cases">Use Cases</a><a href="/tools">Free Tools</a><a href="/fix">Fixes</a><a href="/docs">Docs</a></nav><div class="row"><a class="button small primary" href="/deploy">1-Click Deploy</a></div></div></header>`
   const footer=`<footer class="wrap pFoot"><div><a href="/">247ctrl</a><a href="/compare">Comparisons</a><a href="/self-host">Self-Host Guides</a><a href="/use-cases">Use Cases</a><a href="/tools">Free Tools</a><a href="/fix">Troubleshooting</a><a href="/community">Updates &amp; Bugs</a><a href="/llms.txt">llms.txt</a><a href="/openapi.json">OpenAPI 3.1</a></div><div><a href="${SUPPORT_LINKS.coffee}" target="_blank" rel="noopener">Buy Me a Coffee ↗</a><a href="${SUPPORT_LINKS.twitch}" target="_blank" rel="noopener">Twitch (draebob) ↗</a><a href="${REPO}" target="_blank" rel="noopener">GitHub ↗</a></div></footer>`
   return `<!doctype html><html lang="en"><head>${meta}</head><body class="pBody">${header}<main class="wrap pMain">${breadcrumbHtml(crumbs)}${body}${faqHtml(faqs)}<section class="pCta"><div><span class="eyebrow">Open-Source · Zero Lock-In · AGPL-3.0</span><h2>Ready to own your 24/7 Twitch &amp; YouTube channel?</h2><p>Rehearse privately on your computer in 60 seconds with zero stream keys, or launch on any cloud host in one click.</p></div><div class="pCtaBtns"><a class="button primary" href="/#launch-wizard">Build 3-Click Launch Plan →</a><a class="button" href="/deploy">1-Click Cloud Deploy Hub ↗</a><a class="button" href="/setup/assistant">Copy AI Assistant Prompt</a></div></section></main>${footer}</body></html>`
  }
 }
}

export function buildPseoPages(){
 const providers=getHostingProviders()
 const byId=Object.fromEntries(providers.map(p=>[p.id,p]))
 const pages=[]

 // HUB 1: /compare
 pages.push(wrapPage({
  path:'/compare',
  title:'Compare 247ctrl vs Hosted 24/7 Streaming Platforms',
  desc:'Honest, side-by-side comparisons of open-source 247ctrl against Upstream.so, Gyre.pro, VODPilot, NONSTOPVOD, Streamloop, LiveReacting, and running OBS 24/7 on your PC.',
  crumbs:[['Home','/'],['Comparisons','/compare']],
  extraType:'CollectionPage',
  body:`<div class="eyebrow">Transparent Comparisons · Published Pricing</div><h1>247ctrl vs Hosted 24/7 Platforms.</h1><p class="pLead">Stop paying $14–€100/month to loop videos you already own. Every comparison below uses published vendor tiers and highlights honestly when a hosted tool makes sense vs when self-hosting 247ctrl wins.</p>
  <div class="pGrid">${COMPARISONS.map(c=>`<a class="pCard" href="/compare/${c.slug}"><span class="pTag">${esc(c.publishedPrice)}</span><h3>247ctrl vs ${esc(c.name)}</h3><p>${esc(c.desc)}</p><em>Read comparison →</em></a>`).join('')}</div>
  <div class="pCross"><span>Related tools:</span><a href="/tools/bandwidth-calculator">Calculate your 24/7 bandwidth &amp; savings →</a><a href="/self-host">Compare self-host cloud costs →</a></div>`
 }))

 // SPOKES: /compare/:slug
 for(const c of COMPARISONS){
  const siblings=COMPARISONS.filter(x=>x.slug!==c.slug).slice(0,3)
  pages.push(wrapPage({
   path:'/compare/'+c.slug,
   title:c.headline,
   desc:c.desc,
   crumbs:[['Home','/'],['Comparisons','/compare'],['vs '+c.name,'/compare/'+c.slug]],
   faqs:c.faqs,
   extraType:'SoftwareApplication',
   extraFields:{applicationCategory:'MultimediaApplication',operatingSystem:'macOS, Linux, Windows (Docker)',offers:{'@type':'Offer',price:'0',priceCurrency:'USD'}},
   body:`<div class="eyebrow">Honest Comparison · Open Source vs Hosted</div><h1>${esc(c.headline)}</h1><p class="pLead">${esc(c.desc)}</p>
   <div class="pCalloutGrid"><div class="pBox good"><strong>When 247ctrl wins</strong><p>${esc(c.when247)}</p></div><div class="pBox"><strong>When ${esc(c.name)} makes sense</strong><p>${esc(c.whenOther)}</p></div></div>
   <section class="pSection"><h2>Side-by-side comparison</h2><div class="pTableWrap"><table class="pTable"><thead><tr><th>Capability</th><th>247ctrl (Open Source)</th><th>${esc(c.name)}</th></tr></thead><tbody>${c.rows.map(([k,a,b])=>`<tr><td><strong>${esc(k)}</strong></td><td class="pWin">${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</tbody></table></div><p class="pNote">Published competitor tiers as researched; always verify current pricing on the vendor’s site.</p></section>
   <div class="pCross"><span>Next step:</span><a href="/tools/bandwidth-calculator">Run the 24/7 Savings &amp; Egress Calculator →</a><a href="/deploy">Launch on your own cloud in 1 click →</a></div>
   <section class="pSection"><h2>More comparisons</h2><div class="pGrid">${siblings.map(s=>`<a class="pCard" href="/compare/${s.slug}"><span class="pTag">${esc(s.publishedPrice)}</span><h3>247ctrl vs ${esc(s.name)}</h3><em>Compare →</em></a>`).join('')}</div></section>`
  }))
 }

 // HUB 2: /self-host
 pages.push(wrapPage({
  path:'/self-host',
  title:'Self-Host a 24/7 Twitch & YouTube Server on Any Cloud',
  desc:'Step-by-step 1-click and 1-line deployment playbooks for running 247ctrl on Hetzner, Railway, DigitalOcean, Hostinger, Vultr, Render, Coolify, and Docker.',
  crumbs:[['Home','/'],['Self-Host Guides','/self-host']],
  extraType:'CollectionPage',
  body:`<div class="eyebrow">Deploy Anywhere · Zero Lock-In</div><h1>Self-Host 247ctrl on Any Cloud or VPS.</h1><p class="pLead">247ctrl software is free forever (AGPL-3.0) with zero npm dependencies. Pick your preferred hosting provider below for exact egress math, recommended specs, and 1-click deployment.</p>
  <div class="pCmdBox"><span>Universal 1-line Linux / macOS installer:</span><code>${esc(ONE_LINE_INSTALL)}</code><a href="/install.sh" target="_blank" rel="noopener">Inspect script ↗</a></div>
  <div class="pGrid">${SELF_HOST_GUIDES.map(g=>{
   const p=byId[g.providerId]
   return `<a class="pCard" href="/self-host/${g.slug}"><span class="pTag">${esc(p?.badge||'Self-Host')}</span><h3>${esc(g.title)}</h3><p>${esc(p?.highlight||g.recommended)}</p><em>Read deploy guide →</em></a>`
  }).join('')}</div>`
 }))

 // SPOKES: /self-host/:provider
 for(const g of SELF_HOST_GUIDES){
  const p=byId[g.providerId]
  const faqs=[
   ['How much bandwidth does a 24/7 stream use on this host?',g.egressNote],
   ['Are my Twitch and YouTube stream keys safe on a self-hosted server?','Yes. 247ctrl encrypts every stream key at rest with AES-256-GCM (data/.vault.key, mode 0600) and never prints keys in logs, manifests, /watch, or MCP diagnostics.']
  ]
  const relAttr=p?.isAffiliate?'noopener noreferrer sponsored':'noopener noreferrer'
  const deployHref=p?.deployUrl||'/deploy'
  const isExt=/^https:\/\//.test(deployHref)
  pages.push(wrapPage({
   path:'/self-host/'+g.slug,
   title:g.title,
   desc:g.desc,
   crumbs:[['Home','/'],['Self-Host','/self-host'],[p?.name||g.slug,'/self-host/'+g.slug]],
   faqs,
   extraType:'HowTo',
   extraFields:{step:g.steps.map((text,i)=>({'@type':'HowToStep',position:i+1,text}))},
   body:`<div class="eyebrow">Self-Host Playbook · ${esc(p?.badge||'Cloud')}</div><h1>${esc(g.title)}</h1><p class="pLead">${esc(g.desc)}</p>
   <div class="pCalloutGrid"><div class="pBox good"><strong>Recommended instance</strong><p>${esc(g.recommended)}</p></div><div class="pBox"><strong>24/7 Egress &amp; bandwidth math</strong><p>${esc(g.egressNote)}</p></div></div>
   <div class="pActionStrip"><a class="button primary" href="${esc(deployHref)}"${isExt?` target="_blank" rel="${relAttr}"`:''}>${esc(p?.cta||'Open Deploy Hub')} ↗</a><a class="button" href="/tools/bandwidth-calculator">Verify bandwidth math</a><a class="button" href="/deploy">All 7 Cloud Providers</a>${p?.isAffiliate&&p?.disclosure?`<span class="pAffPill">${esc(p.disclosure)}</span>`:''}</div>
   <section class="pSection"><h2>Step-by-step setup</h2><ol class="pSteps">${g.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol></section>
   <div class="pCmdBox"><span>1-line installer (Ubuntu / Debian / macOS):</span><code>${esc(ONE_LINE_INSTALL)}</code><a href="/install.sh" target="_blank" rel="noopener">Audit script ↗</a></div>
   <section class="pSection"><h2>Other hosting guides</h2><div class="pGrid">${SELF_HOST_GUIDES.filter(x=>x.slug!==g.slug).slice(0,3).map(o=>`<a class="pCard" href="/self-host/${o.slug}"><h3>${esc(o.title)}</h3><em>Read guide →</em></a>`).join('')}</div></section>`
  }))
 }

 // HUB 3: /use-cases
 pages.push(wrapPage({
  path:'/use-cases',
  title:'24/7 Live Streaming Playbooks by Creator Format',
  desc:'Blueprints for running 24/7 Lo-Fi radio, podcast reruns, gaming VOD marathons, IRL failover shields, Amazon live shopping drops, and Co-Op creator networks.',
  crumbs:[['Home','/'],['Use Cases','/use-cases']],
  extraType:'CollectionPage',
  body:`<div class="eyebrow">Creator Playbooks · Twitch &amp; YouTube</div><h1>Built for Every 24/7 Broadcast Format.</h1><p class="pLead">Exact bitrate profiles, 24-hour EPG block blueprints, platform disclosure rules, and affiliate monetization strategies for every creator niche.</p>
  <div class="pGrid">${USE_CASES.map(u=>`<a class="pCard" href="/use-cases/${u.slug}"><span class="pTag">${esc(u.tag)}</span><h3>${esc(u.title)}</h3><p>${esc(u.desc)}</p><em>Open playbook →</em></a>`).join('')}</div>`
 }))

 // SPOKES: /use-cases/:slug
 for(const u of USE_CASES){
  pages.push(wrapPage({
   path:'/use-cases/'+u.slug,
   title:u.title,
   desc:u.desc,
   crumbs:[['Home','/'],['Use Cases','/use-cases'],[u.tag,'/use-cases/'+u.slug]],
   faqs:u.faqs,
   extraType:'TechArticle',
   body:`<div class="eyebrow">Creator Playbook · ${esc(u.tag)}</div><h1>${esc(u.title)}</h1><p class="pLead">${esc(u.desc)}</p>
   <div class="pCalloutGrid"><div class="pBox"><strong>Recommended video &amp; audio profile</strong><p>${esc(u.profile)}</p></div><div class="pBox"><strong>24-hour EPG programming tip</strong><p>${esc(u.epgTip)}</p></div><div class="pBox good"><strong>Monetization &amp; sponsor angle</strong><p>${esc(u.monetization)}</p></div></div>
   <section class="pSection"><h2>Launch blueprint</h2><ol class="pSteps">${u.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol></section>
   <div class="pCross"><span>Free tools for this format:</span><a href="/tools/bandwidth-calculator">Bandwidth calculator →</a><a href="/tools/amazon-disclosure-checker">Amazon #ad linter →</a><a href="/tools/obs-safe-zone-preview">Twitch &amp; YouTube OBS safe zones →</a></div>`
  }))
 }

 // HUB 4: /fix
 pages.push(wrapPage({
  path:'/fix',
  title:'24/7 Twitch & YouTube Streaming Troubleshooting Guides',
  desc:'Fix YouTube’s 12-hour archive limit, frozen OBS video frames, Twitch rerun compliance, FFmpeg concat codec mismatches, and 24/7 stream disconnects.',
  crumbs:[['Home','/'],['Troubleshooting','/fix']],
  extraType:'CollectionPage',
  body:`<div class="eyebrow">Engineering Fixes · Real Root Causes</div><h1>Fix Every 24/7 Streaming Failure Mode.</h1><p class="pLead">Concise, engineering-backed guides to solving the exact failures that break DIY FFmpeg scripts and brittle 24/7 loops.</p>
  <div class="pGrid">${FIX_GUIDES.map(f=>`<a class="pCard" href="/fix/${f.slug}"><h3>${esc(f.title)}</h3><p>${esc(f.desc)}</p><em>Read fix →</em></a>`).join('')}</div>`
 }))

 // SPOKES: /fix/:slug
 for(const f of FIX_GUIDES){
  pages.push(wrapPage({
   path:'/fix/'+f.slug,
   title:f.title,
   desc:f.desc,
   crumbs:[['Home','/'],['Troubleshooting','/fix'],[f.slug.replaceAll('-',' '),'/fix/'+f.slug]],
   faqs:f.faqs,
   extraType:'HowTo',
   extraFields:{step:f.fixes.map((text,i)=>({'@type':'HowToStep',position:i+1,text}))},
   body:`<div class="eyebrow">Troubleshooting Guide</div><h1>${esc(f.title)}</h1><p class="pLead">${esc(f.desc)}</p>
   <div class="pBox"><strong>Root cause</strong><p>${esc(f.cause)}</p></div>
   <section class="pSection"><h2>How to fix it permanently</h2><ol class="pSteps">${f.fixes.map(s=>`<li>${esc(s)}</li>`).join('')}</ol></section>
   <div class="pCross"><span>Also helpful:</span><a href="/community#known-bugs">Active known issues &amp; workarounds →</a><a href="/docs#shield-rehearsal">Rehearse Shield privately →</a></div>`
  }))
 }

 // HUB 5: /tools (Directory of all 5 Free Creator Micro-Tools)
 pages.push(wrapPage({
  path:'/tools',
  title:'Free No-Login Tools for Twitch & YouTube Streamers',
  desc:'Free browser tools for 24/7 streamers: Bandwidth & Egress Calculator, Amazon Associates FTC Disclosure Checker, OBS Safe-Zone Visualizer, Transparent OBS Countdown, and Static Channel Builder.',
  crumbs:[['Home','/'],['Free Tools','/tools']],
  extraType:'CollectionPage',
  body:`<div class="eyebrow">100% Free · Zero Login · Runs in Your Browser</div><h1>Free Creator Micro-Tools.</h1><p class="pLead">Built for Twitch and YouTube broadcasters. Every tool runs locally in your browser with zero accounts, zero watermarks, and zero tracking.</p>
  <div class="pGrid">${FREE_TOOLS.map(t=>`<a class="pCard" href="${t.path}"><span class="pTag">${esc(t.badge)}</span><h3>${esc(t.title)}</h3><p>${esc(t.desc)}</p><em>Open tool →</em></a>`).join('')}</div>`
 }))

 // FREE INTERACTIVE MICRO-TOOL 1: /tools/bandwidth-calculator
 pages.push(wrapPage({
  path:'/tools/bandwidth-calculator',
  title:'24/7 Stream Storage, Bitrate & Monthly Egress Calculator',
  desc:'Free calculator for 24/7 Twitch, YouTube, and Kick multistreams. Estimate exact GB disk storage, 30-day TB egress across 1–5 outputs, VPS tier, and yearly savings.',
  crumbs:[['Home','/'],['Free Tools','/tools'],['Bandwidth Calculator','/tools/bandwidth-calculator']],
  script:'/tools-pseo.js',
  extraType:'WebApplication',
  extraFields:{applicationCategory:'UtilitiesApplication',operatingSystem:'Any',offers:{'@type':'Offer',price:'0',priceCurrency:'USD'}},
  faqs:[
   ['How much bandwidth does a 1080p60 24/7 stream use per month?','At 6.0 Mbps video + 160 kbps AAC audio (6.16 Mbps total), one continuous 24/7 output uses ~1.99 TB every 30 days (~2.2 TB with ~10% RTMP/TCP overhead).'],
   ['Does multistreaming multiply outbound server traffic?','Yes. Even with zero-CPU stream copy, each destination (Twitch, YouTube, Kick) receives its own outbound stream, multiplying monthly TB traffic by the number of active destinations.']
  ],
  body:`<div class="eyebrow">Free Creator Tool · Runs Locally</div><h1>24/7 Stream Storage &amp; Bandwidth Calculator.</h1><p class="pLead">Plan your exact disk size, 30-day server egress across 1–5 destinations, and yearly savings before picking a VPS or hosted plan.</p>
  <section class="toolPanel" id="bwTool">
   <div class="toolInputs">
    <label><span>Library length: <strong id="bwHoursOut">120 hrs</strong></span><input type="range" id="bwHours" min="5" max="600" step="5" value="120"></label>
    <label><span>Video bitrate: <strong id="bwRateOut">6.0 Mbps</strong></span><input type="range" id="bwRate" min="1.5" max="12" step="0.5" value="6"></label>
    <label><span>Audio bitrate: <strong id="bwAudioOut">160 kbps</strong></span><select id="bwAudio"><option value="128">128 kbps AAC</option><option value="160" selected>160 kbps AAC</option><option value="192">192 kbps AAC</option><option value="320">320 kbps AAC</option></select></label>
    <label><span>Simultaneous outputs: <strong id="bwDestOut">2 (Twitch + YouTube)</strong></span><input type="range" id="bwDest" min="1" max="5" step="1" value="2"></label>
   </div>
   <div class="toolMetrics">
    <div class="tStat"><span>Storage needed</span><strong id="bwStorage">332.6 GB</strong><small id="bwPerHr">2.77 GB / hour</small></div>
    <div class="tStat"><span>30-day egress (+10%)</span><strong id="bwTraffic">4.39 TB</strong><small id="bwMbps">12.32 Mbps outbound</small></div>
    <div class="tStat accent"><span>Recommended host</span><strong id="bwHost">Hetzner CX23 / Hostinger KVM</strong><small id="bwSave">Saves ~$360–$960/yr vs hosted SaaS</small></div>
   </div>
   <div class="pCross"><a href="/self-host/hetzner">Hetzner 20 TB guide →</a><a href="/self-host/hostinger">Hostinger 8 TB KVM guide →</a><a href="/compare">Compare SaaS tiers →</a></div>
  </section>`
 }))

 // FREE INTERACTIVE MICRO-TOOL 2: /tools/amazon-disclosure-checker
 pages.push(wrapPage({
  path:'/tools/amazon-disclosure-checker',
  title:'Free Amazon Associates & FTC Livestream Disclosure Checker',
  desc:'Check your Twitch & YouTube affiliate links and chat copy against common Amazon Associates TOS traps, preview 9-region Geo OneLink URLs, and copy compliant #ad snippets.',
  crumbs:[['Home','/'],['Free Tools','/tools'],['Amazon Disclosure Checker','/tools/amazon-disclosure-checker']],
  script:'/tools-pseo.js',
  extraType:'WebApplication',
  extraFields:{applicationCategory:'BusinessApplication',operatingSystem:'Any',offers:{'@type':'Offer',price:'0',priceCurrency:'USD'}},
  faqs:[
   ['Why can saying "use my link to support the stream at no extra cost" violate Amazon Associates rules?','Amazon Associates Operating Agreement prohibits incentivizing clicks or framing affiliate links as donations/tips. Use neutral language like "Check current price on Amazon" alongside a proximate #ad or (Paid link) badge and the statutory statement.'],
   ['What statutory notice does Amazon Associates require?','Amazon requires the exact statement: "As an Amazon Associate I earn from qualifying purchases." clearly visible on the page or channel panel alongside proximate link-level disclosure.']
  ],
  body:`<div class="eyebrow">Free Compliance Tool · Zero Data Sent</div><h1>Amazon Associates &amp; FTC Livestream Disclosure Checker.</h1><p class="pLead">Audit your stream drop text or Twitch/YouTube chat command for Amazon Associates ban traps, auto-inject your US + regional OneLink tags, and generate compliant copy in one click.</p>
  <section class="toolPanel" id="affTool">
   <div class="toolFormGrid">
    <label>Product title<input id="afTitle" value="Shure SM7B Dynamic Microphone" maxlength="80"></label>
    <label>Amazon URL<input id="afUrl" type="url" value="https://www.amazon.com/dp/B0002E4Z8M" maxlength="240"></label>
    <label>Your US Amazon Associate tag<input id="afTag" value="mychannel-20" maxlength="40"></label>
    <label>Optional regional tags (UK, DE, CA, JP)<input id="afGeo" value="UK=mychannel-21, DE=mychannelde-21, CA=mychannel-20" maxlength="160"></label>
   </div>
   <label class="fullField">Your stream callout / chat message text<textarea id="afNote" rows="2">Check out my mic to support the stream at no extra cost!</textarea></label>
   <div id="afVerdict" class="tVerdict" role="status" aria-live="polite"></div>
   <div class="tOutputBox">
    <strong>FTC &amp; Amazon-compliant chat snippet</strong>
    <code id="afSnippet"></code>
    <button type="button" class="button small primary" id="afCopyBtn">Copy compliant snippet</button>
   </div>
   <div class="tOutputBox">
    <strong>Localized Geo-Aware OneLink previews</strong>
    <div id="afRegions" class="tRegionList"></div>
   </div>
  </section>`
 }))

 // FREE INTERACTIVE MICRO-TOOL 3: /tools/obs-safe-zone-preview
 pages.push(wrapPage({
  path:'/tools/obs-safe-zone-preview',
  title:'Free Twitch & YouTube OBS Overlay Safe-Zone Visualizer',
  desc:'Preview exact Twitch hover-bar and YouTube seek-bar occlusion zones at 1080p, 1440p, and 4K so your QR codes, #ad disclosures, and live captions stay readable.',
  crumbs:[['Home','/'],['Free Tools','/tools'],['OBS Safe-Zone Visualizer','/tools/obs-safe-zone-preview']],
  script:'/tools-pseo.js',
  extraType:'WebApplication',
  extraFields:{applicationCategory:'MultimediaApplication',operatingSystem:'Any',offers:{'@type':'Offer',price:'0',priceCurrency:'USD'}},
  faqs:[
   ['Why do OBS QR codes fail to scan on YouTube and Twitch?','YouTube’s bottom seek bar and bottom-right fullscreen icons (96px tall) and Twitch’s hover controls (84px tall) often overlap lower-third graphics placed flush against the bottom edge. Using 247ctrl’s ?safe=youtube or ?safe=both preset lifts your overlays cleanly above player chrome.']
  ],
  body:`<div class="eyebrow">Free OBS Tool · Twitch &amp; YouTube Ready</div><h1>Twitch &amp; YouTube OBS Safe-Zone Visualizer.</h1><p class="pLead">See exactly where Twitch hover controls and YouTube seek bars sit on your canvas, test 4K scaling + top-center live CC, and copy your ready-to-paste 247ctrl OBS Browser Source URL.</p>
  <section class="toolPanel" id="safeTool">
   <div class="toolControls">
    <div class="segBar" role="group" aria-label="Platform safe zone">
     <button type="button" data-safe="twitch" aria-pressed="true">Twitch Safe</button>
     <button type="button" data-safe="youtube" aria-pressed="false">YouTube Safe</button>
     <button type="button" data-safe="both" aria-pressed="false">Dual Twitch + YouTube</button>
    </div>
    <label class="inlinePick">Scale<select id="szScale"><option value="1">1.0× (1080p)</option><option value="1.25">1.25× (1440p / 4K)</option><option value="1.5">1.5× (Living-room TV)</option></select></label>
    <label class="inlineCheck"><input type="checkbox" id="szCc" checked>Show top-center Live CC</label>
   </div>
   <div class="szCanvas" id="szCanvas" data-safe="twitch">
    <div class="szCc" id="szCcBar">CC · Welcome to the 24/7 Twitch &amp; YouTube stream!</div>
    <div class="szLeftCard"><strong>NOW PLAYING · REPLAY</strong><span>Episode 42 — Full Roundtable</span></div>
    <div class="szRightCard"><div><strong>#ad · Paid Link</strong><span>Shure SM7B · $399</span></div><i class="szQrMock" aria-hidden="true">QR</i></div>
    <div class="szChrome" id="szChromeLabel">Twitch bottom hover controls &amp; player bar (84px occluded)</div>
   </div>
   <div class="tOutputBox">
    <strong>Ready-to-paste 247ctrl OBS Browser Source URL</strong>
    <code id="szUrl">http://127.0.0.1:3247/watch?overlay=1&amp;safe=twitch&amp;cc=1</code>
    <button type="button" class="button small primary" id="szCopy">Copy OBS URL</button>
   </div>
  </section>`
 }))

 return pages
}

export function buildPseoLlmsSummary(root=''){
 const compLines=COMPARISONS.map(c=>`- [247ctrl vs ${c.name}](${root}/compare/${c.slug}): ${c.publishedPrice} vs $0 open-source AGPL-3.0`).join('\n')
 const hostLines=SELF_HOST_GUIDES.map(g=>`- [${g.title}](${root}/self-host/${g.slug}): ${g.recommended}`).join('\n')
 const useLines=USE_CASES.map(u=>`- [${u.title}](${root}/use-cases/${u.slug}): ${u.tag}`).join('\n')
 const toolLines=FREE_TOOLS.map(t=>`- [${t.title}](${root}${t.path}): ${t.badge}`).join('\n')
 const fixLines=FIX_GUIDES.map(f=>`- [${f.title}](${root}/fix/${f.slug})`).join('\n')
 return `\n## Comparisons (247ctrl vs Alternatives)\n\n${compLines}\n\n## Self-Hosting Guides\n\n${hostLines}\n\n## Free Creator Tools\n\n${toolLines}\n\n## Creator Use-Case Playbooks\n\n${useLines}\n\n## Troubleshooting Guides\n\n${fixLines}\n`
}
