// Server-rendered guides, comparisons, structured data and browser tools.

import {getHostingProviders,ONE_LINE_INSTALL,SUPPORT_LINKS} from './providers.mjs'

const REPO='https://github.com/itsanderz/247ctrl'
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')

// Comparison data, read by both the HTML pages and llms.txt.
// Keep list prices in the vendor's currency and link the exact pages checked.
const checked='2026-12-31'
const localPrice='No software subscription. Budget for the host, storage, transfer and power.'
const outputs='One program sent to up to five destinations. Each uses outbound bandwidth.'
const encore='Encore stops a separate replay channel when the main Twitch channel is live or its status is unknown. After two offline checks an unchanged queue can resume near its saved keyframe if enabled.'
const imports='Newly armed workflows check the latest public Twitch archive. Both automatic and manual imports allow up to 100 GB per authorized recording, subject to free space.'
const edits='With a compatible full playlist on the shared reader, switch now, after the current clip or at a scheduled time. Use manual playback or Always on.'
const disk='Use your own disk. Allow space for conversions, original recordings and backups.'
const shield='Rehearse a switch from a compatible live input to a backup playlist. Verify the result at each receiver.'
const groups=['Twitch replay channels','Multistreaming and live production','Scheduled video channels']

export const COMPARISONS=[
 {
  slug:'alwayson',name:'AlwaysOn.gg',group:0,
  publishedPrice:'From $20/mo · 100 GB',
  desc:'Compare Twitch imports, viewer voting and what happens to a replay when your main channel goes live.',
  whenOther:'You want a managed queue, a seven-day public guide and a choice of what viewers see while you are live.',
  when247:'You keep recordings on your own equipment and want to test the replay schedule privately before publishing.',
  rows:[
   ['Monthly cost',localPrice,'$20 for 100 GB and two destinations, $43.80 for 400 GB and four, or $73.53 for 1 TB and ten.'],
   ['When you go live',encore,'Link Twitch or Kick. Pause with a message and resume at the same spot, stop the replay or keep playing.'],
   ['Recordings',imports,'Automatically copy finished Twitch broadcasts and optionally add them to the queue.'],
   ['Viewer guide','The watch page shows up to 24 upcoming slots, rerun labels, optional original air dates and a creator link, polls and ratings. The XMLTV feed projects up to 24 hours.','Seven days in the viewer’s time zone, plus queue voting on the web and in Twitch chat.'],
   ['Distribution',outputs,'Each active destination gets the same encoded stream. All plans include team logins and an API.']
  ],
  faqs:[['Is this the AlwaysOn service from Psikotic Productions?','These offers use different sites and prices. AlwaysOn.gg lists a $20 Starter plan. Psikotic Productions lists a managed Basic plan at $50 on 247stream.ppserver.net. Check which provider a creator linked.']],
  sources:[['AlwaysOn.gg pricing','https://alwayson.gg/pricing'],['Playback and voting','https://alwayson.gg/features'],['Psikotic Productions plans','https://247stream.ppserver.net/']]
 },
 {
  slug:'psikotic-alwayson',name:'AlwaysOn by Psikotic Productions',group:0,
  publishedPrice:'From $50/mo · waitlist',
  desc:'Compare a channel set up and run by Psikotic Productions with a replay service you operate yourself.',
  whenOther:'You prefer a team to handle setup and hosting, and you can wait for a slot to open.',
  when247:'You have a computer or server ready and want to choose where your recordings live and when they air.',
  rows:[
   ['Monthly cost',localPrice,'Basic $50, Lite $150, Essential $250, Complete $350. All four plans showed a waitlist when checked.'],
   ['Archive',disk,'Basic depends on Twitch retention. Lite includes 2 TB, Essential 4 TB and Complete 6 TB.'],
   ['Viewer experience','Publish the watch page and use polls or ratings with your audience.','A free Twitch guide extension works on both channels. Scheduling and chat votes start on Essential.'],
   ['Destinations',outputs,'All plans stream to Twitch. Complete adds YouTube and Kick.']
  ],
  faqs:[['Which site publishes these prices?','Psikotic Productions lists these plans at 247stream.ppserver.net. AlwaysOn.gg publishes a separate set of plans.']],
  sources:[['Psikotic Productions features and pricing','https://247stream.ppserver.net/'],['AlwaysOn.gg pricing','https://alwayson.gg/pricing']]
 },
 {
  slug:'nonstopvod',name:'NONSTOPVOD',group:0,
  publishedPrice:'From €20/mo · 150 GB',
  desc:'Compare recurring schedules, archive retention and the cost of sending Twitch reruns to other platforms.',
  whenOther:'You want managed Twitch archiving, pinned recordings, a pause screen and schedule exceptions in your time zone.',
  when247:'You already have storage and want to choose the server, rehearse privately and manage each destination yourself.',
  rows:[
   ['Monthly cost',localPrice,'Lite €20 for 150 GB, Plus €40 for 400 GB, Creator €60 for 1 TB. Extra storage costs €8 per 250 GB monthly.'],
   ['Distribution',outputs,'Lite and Plus publish to Twitch. Creator adds two destinations, then €20 a month per extra destination.'],
   ['When you go live',encore,'Show an image or video during your live show, then continue from the saved position.'],
   ['Archive management',imports,'Pin recordings to keep them during automatic cleanup. Plus and Creator include staff-assisted YouTube playlist imports.'],
   ['Moving away','Export channel settings and playlist metadata. Transfer media separately and reconnect destinations.','Download the archive before paid access ends. Scoped API tokens can manage videos and the queue.']
  ],
  faqs:[['What would five destinations cost with NONSTOPVOD?','Creator covers Twitch and two more. Two extra destinations bring the monthly total to €100 with 1 TB. The optional Browser Sources add-on adds €70 per channel, making that example €170.']],
  sources:[['Pricing and add-ons','https://nonstopvod.com/pricing'],['Schedules and archive controls','https://nonstopvod.com/features'],['Imports and cancellation','https://nonstopvod.com/faq']]
 },
 {
  slug:'vodpilot',name:'VODPilot',group:0,
  publishedPrice:'€100/mo plus VAT · 1 TB',
  desc:'Compare how recordings get approved, how muted sections are handled and where the replay is sent.',
  whenOther:'You want editors to approve replays, review muted sections and follow game changes with Twitch categories.',
  when247:'You prefer to prepare recordings locally, check a trimmed copy and rehearse the playlist before sending it.',
  rows:[
   ['Monthly cost',localPrice,'€100 plus VAT with 1 TB included. Each extra TB costs €16 monthly plus VAT.'],
   ['Preparing a recording','Review suggested still or silent stretches and check keyframe cuts before adding a trimmed copy. Rotate unplayed recordings first.','Cut muted sections, bridge gaps with a clip and split a recording into chapters by game.'],
   ['Main channel',encore,'Optional auto-raid and the option to refresh the replay session while the main show is live.'],
   ['Distribution',outputs,'Twitch and up to three additional destinations share the same 6 Mbps 1080p60 feed.']
  ],
  faqs:[['Does stopping Encore move viewers to the main show?','No. Encore controls replay playback. A Twitch raid is a separate action. Verify that every output belongs to a replay channel before arming Encore.']],
  sources:[['VODPilot plan and replay workflow','https://www.vodpilot.com/']]
 },
 {
  slug:'vod247',name:'VOD247',group:0,
  publishedPrice:'From €49/mo · 1 TB',
  desc:'Compare viewer requests, archive browsing and the number of independent replay channels you need.',
  whenOther:'You want viewers to search the catalog, vote on the next recording and see previous results on a hosted site.',
  when247:'You manage the library yourself and want a program guide that other tools can read through XMLTV.',
  rows:[
   ['Monthly cost',localPrice,'Solo €49 for one channel and 1 TB. Pro €149 for one and 3 TB. Studio €399 for three channels and 10 TB.'],
   ['Channel model',outputs,'The plans count independently programmed Twitch channels.'],
   ['Audience','The watch page includes a guide, polls and ratings. Export the schedule at /epg.xml.','Viewers can search recordings by title, game or year, and review voting history.'],
   ['Archive',imports,'Archive new Twitch recordings and track the share of the library that has never aired.']
  ],
  faqs:[['Is a second destination a second schedule?','Two destinations can receive one running playlist. To run two different shows at once with 247ctrl, plan for separate instances and enough resources for both.']],
  sources:[['VOD247 plans','https://vod247.tv/pricing'],['Archive and voting','https://vod247.tv/how-it-works']]
 },
 {
  slug:'yapdrop',name:'YapDrop 24/7',group:0,
  publishedPrice:'$25/mo · seven-day trial',
  desc:'Compare replaying the VODs Twitch still holds with keeping a library on your own disk.',
  whenOther:'You want new Twitch recordings to appear automatically and only need the recent broadcasts Twitch still hosts.',
  when247:'You want older shows to stay available after their original Twitch copies expire.',
  rows:[
   ['Monthly cost',localPrice,'$25 after a seven-day trial.'],
   ['Where videos live',disk,'Plays directly from Twitch. When Twitch deletes a recording, it leaves the rotation.'],
   ['Live handoff',encore,'Keep playing or pause. Optionally raid the main channel first.'],
   ['Replay labels','Use the rerun checklist and optional OBS badge. Set the destination’s own labels separately.','Adds a rerun title prefix and tag. Setup walks you through Twitch settings.']
  ],
  faqs:[['Can I keep an older episode on my own server?','Import an eligible recording you have rights to before it expires, or upload your original file. Back up the media separately from the channel manifest.']],
  sources:[['YapDrop pricing, retention and setup','https://yapdrop.com/rerun']]
 },
 {
  slug:'permalive',name:'Permalive',group:0,
  publishedPrice:'€99/mo per channel before VAT',
  desc:'Compare reruns built from a YouTube catalog with a playlist of local recordings and Twitch imports.',
  whenOther:'Your episodes already live in YouTube playlists and you want the provider to synchronize them and handle streaming.',
  when247:'You have the original exports and want to keep them on your own host alongside authorized Twitch recordings.',
  rows:[
   ['Monthly cost',localPrice,'€99 per channel before VAT, or €89 monthly equivalent for six months paid up front. A 14-day trial is available.'],
   ['Library','Upload recordings or mount a folder of compatible files. Keep the original exports.','Sync YouTube channels and playlists and fetch each recording before airtime.'],
   ['Main channel',encore,'Optional raid or replay pause with saved position.'],
   ['Viewer controls','Use the watch page for polls and episode ratings.','Viewers sign in with Twitch to vote for a playlist on the schedule page.']
  ],
  faqs:[['Can I paste a YouTube playlist link into 247ctrl?','Use your own exported recordings with 247ctrl. For a large catalog, mount an existing folder and preview a few episodes before ordering the rest.']],
  sources:[['Permalive features, trial and billing','https://permalive.stream/']]
 },
 {
  slug:'restream',name:'Restream',group:1,
  publishedPrice:'Free for two destinations',
  desc:'Compare live multistreaming with continuous replay. The limits on uploaded videos differ from those on a live encoder feed.',
  whenOther:'You want to host a live show with guests, distribute one feed and monitor outgoing quality for each channel.',
  when247:'Your main job is running a recurring playlist on your own host, with private rehearsals and a backup for a live source.',
  rows:[
   ['Monthly cost',localPrice,'Free for two destinations. Standard $19 for three, Professional $49 for five, Business $239 for eight. Upload and storage limits vary by plan.'],
   ['Uploaded programs','Always on repeats the queue until stopped. Platform session rules still apply.','Playlists hold up to 40 videos. For one uploaded video, looping is limited to ten plays and 40 hours.'],
   ['Editing on air',edits,'Arrange videos before starting. During a playlist, you can change graphics and chat while the video order stays fixed.'],
   ['Monitoring','See publisher retries for each destination. Configure a receiver check to sample playback independently.','Live analytics include input quality and per-channel output bitrate, starts and buffer size on all plans.'],
   ['Backup',shield,'Custom Enterprise offers a second live feed or a disconnect video for 5, 15 or 30 minutes.']
  ],
  faqs:[
   ['Does the 40-hour limit apply when sending live video from OBS?','The 40-hour rule describes a looped uploaded video. Restream separately recommends restarting continuous streams every 24 hours. Check your plan and the destination’s session limits.'],
   ['Can a Restream playlist loop?','Restream documents duplicating items within the 40-video limit or scheduling a series. A playlist does not repeat automatically.']
  ],
  sources:[['Restream plans','https://restream.io/pricing'],['Playlists','https://support.restream.io/en/articles/8250380-create-and-stream-a-playlist-of-videos'],['Video looping','https://support.restream.io/en/articles/6980009-loop-the-video-of-your-pre-recorded-stream'],['Live analytics','https://support.restream.io/en/articles/19219763-check-live-analytics-while-you-re-streaming'],['Backup and restarts','https://support.restream.io/en/articles/2014602-set-up-a-backup-stream']]
 },
 {
  slug:'upstream',name:'Upstream.so',group:1,
  publishedPrice:'From $30/mo for continuous use',
  desc:'Compare a cloud studio with up to ten destinations per broadcast against one self-hosted program with up to five outputs.',
  whenOther:'You need more than five destinations, guest production in a browser or an occasional live show within the free hours.',
  when247:'You maintain your own media library and want to try a live interruption and recovery privately on the same host that will send the program.',
  rows:[
   ['Monthly cost',localPrice,'One 1080p30 program costs $30 with 100 GB. At 1080p60 it costs $40 with 200 GB. The free plan includes 24 hours per month.'],
   ['Distribution',outputs,'Send one program to up to ten destinations. Independent simultaneous programs consume additional slots.'],
   ['Live production','Use a compatible live input from an encoder such as OBS.','Bring guests into a browser studio or take over a running playlist with a live show.'],
   ['Backup',shield,'A backup stream consumes another stream slot.']
  ],
  faqs:[['Does a second platform double the program cost?','Upstream counts one broadcast to multiple platforms as one program. In 247ctrl each extra destination adds outgoing traffic, which can change your hosting bill.']],
  sources:[['Upstream pricing and included features','https://upstream.so/pricing/'],['Continuous streaming','https://upstream.so/24-7-live-streaming/']]
 },
 {
  slug:'obs-24-7-pc',name:'OBS Studio',group:1,
  publishedPrice:'Free software · your hardware',
  desc:'Compare operating a live production desk with running an unattended playlist. The two tools can also work together.',
  whenOther:'You mix cameras, microphones and screen capture, preview scenes and switch shots during a live show.',
  when247:'You want a server to schedule recordings while the production PC sleeps, or a separate backup playlist for an OBS feed.',
  rows:[
   ['Cost',localPrice,'Free software. Budget for the computer, electricity, storage and network access.'],
   ['Production','Play prepared clips on a schedule or use a compatible live encoder input.','Combine live sources, use audio filters and preview scenes before switching.'],
   ['Operation','Keep the host awake. A separate server lets you switch off your production PC during replays.','Keep the machine running OBS awake while it sends video.'],
   ['Private checks','Test the playlist locally and rehearse a backup switch.','Studio Mode lets you preview scenes and Multiview shows several at once.']
  ],
  faqs:[['How can I use both tools?','Send OBS to an ingest server that 247ctrl can read. Match video and audio settings to the backup playlist, then try a private Shield rehearsal before connecting public outputs.']],
  sources:[['OBS Studio features and license','https://obsproject.com/']]
 },
 {
  slug:'gyre',name:'Gyre.pro',group:2,
  publishedPrice:'From $49/mo · 35 GB',
  desc:'Compare concurrent shows, storage and video preparation. Count separate playlists and copies of a feed independently.',
  whenOther:'You need several independently scheduled HD programs or a managed 4K option and want the provider to run the servers.',
  when247:'You want to use space on an existing server and distribute one program to several destinations.',
  rows:[
   ['Monthly cost',localPrice,'Start $49 with 35 GB. Start+ $99 with 75 GB. Pro+ $169 with 150 GB.'],
   ['Concurrent programs','One running program per instance. Start separate instances for simultaneous independent shows.','Start includes one HD stream, Start+ four HD or one 4K, and Pro+ eight HD or two 4K.'],
   ['Video preparation','Check compatibility and use local FFmpeg conversion for mismatched clips.','Video converter and scheduled playlists on the listed plans.'],
   ['Trial','Use Try private demo for a local sample or Test privately with your own playlist.','Seven days for one HD stream with 20 GB, up to 15 files and a watermark.']
  ],
  faqs:[['Do five 247ctrl outputs equal five independent shows?','The five outputs can carry the same program. For five different schedules, compare the total resources of separate instances with a plan that covers five simultaneous programs.']],
  sources:[['Gyre plans and trial limits','https://gyre.pro/pricing']]
 },
 {
  slug:'streamloop',name:'Streamloop',group:2,
  publishedPrice:'$14/mo · 1080p30',
  desc:'Compare editing an active playlist, storage for the current rotation and the price of additional destinations.',
  whenOther:'You want a managed library and prefer to review a draft, publish a new version and retry an unsuccessful update.',
  when247:'You want a compatible local playlist to change when the current clip ends and you have enough disk and outbound capacity.',
  rows:[
   ['Monthly cost',localPrice,'$14 for one 1080p30 stream to one destination. Extra destinations cost $6 each at that setting, up to five total.'],
   ['Storage',disk,'The active playlist has a separate storage allowance. Check the current calculator for your resolution and library size.'],
   ['Editing on air',edits,'Review pending changes and publish the playlist while live. Resolution and frame-rate changes require a restart.'],
   ['Failed edit','If the replacement reader fails to prepare, the current reader continues. Check the saved queue before restarting.','Use Retry publish to submit the draft again.']
  ],
  faqs:[['How do I compare a 100 GB active playlist on two destinations?','Select the resolution and frame rate, add the second destination and confirm the extra playlist storage at checkout. Compare the total with your own disk and outbound transfer costs.']],
  sources:[['Streamloop pricing','https://streamloop.app/pricing'],['Live playlist editing','https://streamloop.app/docs/build-and-schedule-your-playlist']]
 },
 {
  slug:'livereacting',name:'LiveReacting',group:2,
  publishedPrice:'$39.99/mo per 24/7 stream',
  desc:'Compare interactive games, viewer polls, file sizes and the billing period for one continuous channel.',
  whenOther:'You want browser production, guest slots, interactive games and polls shown directly in the video.',
  when247:'You want to run your own playlist, collect ratings on a companion watch page and bring that page into OBS as an overlay.',
  rows:[
   ['Monthly cost',localPrice,'The 24/7 plan lists $39.99 per stream monthly or $396 per year ($33 monthly equivalent) before promotions.'],
   ['Media','Upload files up to 100 GB each, subject to disk space and compatibility checks.','The 1080p30 plan lists 100 GB of storage and 10 GB per file.'],
   ['Distribution',outputs,'Send the same stream to up to five destinations.'],
   ['Audience','Use polls and ratings on the watch page. The OBS overlay can show the current program.','The 24/7 plan includes on-screen polls, games for up to 150 players and three on-screen guests.']
  ],
  faqs:[['Will a 247ctrl poll appear inside a direct video stream?','The watch page displays the poll separately. Share that page with viewers. The compact OBS overlay hides voting controls.']],
  sources:[['LiveReacting 24/7 plan details','https://www.livereacting.com/pricing/']]
 }
].map(c=>({...c,headline:'247ctrl vs '+c.name}))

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
   'Open your private HTTPS Mission Control dashboard, upload or import VODs, and verify playback with Test privately before going live.'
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
   'Open Mission Control and select Try private demo for a sample clip. Add your stream key when you’re ready to go live.'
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
   'Preview your playlist privately. Add your stream key when you’re ready to go live.'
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
   'Open http://127.0.0.1:3247/dashboard and select Try private demo to play a sample clip.'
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
   'Enter your Twitch/Kick/YouTube chat handles in Channel mode to activate unified !vote 1/2 and !rate 1-5.'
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
   'Save your Amazon Associate tag and regional geo tags in Channel mode → Interactive TV & Geo Affiliates.',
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
   'Watch 247ctrl’s built-in 11.5-hour YouTube archive guard banner in Channel mode and Pocket Remote.',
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
   'Upload videos through 247ctrl Channel mode — it automatically sends X-Prepare: conform.',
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
  title:'24/7 stream storage, bandwidth and cost calculator',
  desc:'Estimate storage and outgoing traffic for one to five destinations, then compare your own hosting costs with a managed plan.'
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
   const header=`<header><div class="wrap"><a href="/" class="brand"><img src="/mark.svg" width="32" height="32" alt="">247ctrl</a><nav class="pNav" aria-label="Explore"><a href="/compare">Compare</a><a href="/self-host">Self-host</a><a href="/use-cases">Use Cases</a><a href="/tools">Free Tools</a><a href="/fix">Fixes</a><a href="/docs">Docs</a></nav><div class="row"><a class="button small primary" href="/deploy">Compare hosts</a></div></div></header>`
   const footer=`<footer class="wrap pFoot"><div><a href="/">247ctrl</a><a href="/compare">Comparisons</a><a href="/self-host">Self-hosting guides</a><a href="/use-cases">Use Cases</a><a href="/tools">Free Tools</a><a href="/fix">Troubleshooting</a><a href="/community">Updates &amp; Bugs</a><a href="/llms.txt">llms.txt</a><a href="/openapi.json">OpenAPI 3.1</a></div><div><a href="${SUPPORT_LINKS.coffee}" target="_blank" rel="noopener">Buy Me a Coffee ↗</a><a href="${SUPPORT_LINKS.twitch}" target="_blank" rel="noopener">Twitch (draebob) ↗</a><a href="${REPO}" target="_blank" rel="noopener">GitHub ↗</a></div></footer>`
   return `<!doctype html><html lang="en"><head>${meta}</head><body class="pBody">${header}<main class="wrap pMain">${breadcrumbHtml(crumbs)}${body}${faqHtml(faqs)}<section class="pCta"><div><span class="eyebrow">Open source · AGPL-3.0</span><h2>Ready to own your 24/7 Twitch &amp; YouTube channel?</h2><p>Preview your playlist privately. Add your stream key when you’re ready to go live.</p></div><div class="pCtaBtns"><a class="button primary" href="/#launch-wizard">Set up your channel →</a><a class="button" href="/deploy">Compare server options ↗</a><a class="button" href="/setup/assistant">Set up with AI</a></div></section></main>${footer}</body></html>`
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
  title:'Compare 24/7 streaming tools and hosting costs',
  desc:'Compare schedules, storage, live handoff and destination limits for 247ctrl, AlwaysOn.gg, NONSTOPVOD, Restream, OBS and other streaming tools.',
  crumbs:[['Home','/'],['Comparisons','/compare']],
  extraType:'CollectionPage',
  body:`<div class="eyebrow">Streaming tools · Checked <time datetime="${checked}">${checked}</time></div><h1>Compare 24/7 streaming tools</h1><p class="pLead">Start with the job you need to do. One program can go to several destinations. Two independently scheduled shows need two programs. Check how much of your library can stay in rotation.</p>
  <div class="pCross"><a href="/tools/bandwidth-calculator">Estimate storage, traffic and cost →</a><a href="/self-host">Explore self-hosting →</a></div>
  ${groups.map((label,group)=>`<section class="pSection"><h2>${esc(label)}</h2><div class="pGrid">${COMPARISONS.filter(c=>c.group===group).map(c=>`<a class="pCard" href="/compare/${c.slug}"><span class="pTag">${esc(c.publishedPrice)}</span><h3>${esc(c.name)}</h3><p>${esc(c.desc)}</p><em>Compare with 247ctrl →</em></a>`).join('')}</div></section>`).join('')}`
 }))

 // SPOKES: /compare/:slug
 for(const c of COMPARISONS){
  const siblings=COMPARISONS.filter(x=>x.group===c.group&&x.slug!==c.slug).slice(0,3)
  pages.push(wrapPage({
   path:'/compare/'+c.slug,
   title:c.headline,
   desc:c.desc,
   crumbs:[['Home','/'],['Comparisons','/compare'],[c.name,'/compare/'+c.slug]],
   faqs:c.faqs,
   extraType:'TechArticle',
   extraFields:{dateModified:checked,citation:c.sources.map(([,url])=>url)},
   body:`<div class="eyebrow">${esc(groups[c.group])} · Checked <time datetime="${checked}">${checked}</time></div><h1>${esc(c.headline)}</h1><p class="pLead">${esc(c.desc)}</p>
   <div class="pCalloutGrid"><div class="pBox"><strong>When to choose 247ctrl</strong><p>${esc(c.when247)}</p></div><div class="pBox"><strong>When to choose ${esc(c.name)}</strong><p>${esc(c.whenOther)}</p></div></div>
   <section class="pSection"><h2>Costs and features</h2><div class="pTableWrap" role="region" tabindex="0" aria-label="Comparison table"><table class="pTable"><thead><tr><th scope="col">Feature</th><th scope="col">247ctrl · self-hosted</th><th scope="col">${esc(c.name)}</th></tr></thead><tbody>${c.rows.map(([k,a,b])=>`<tr><th scope="row">${esc(k)}</th><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</tbody></table></div>
   <p class="pNote">These are published features and list prices. Check current billing terms, add-ons and local taxes with the provider.</p>
   <div class="pCross"><span>Sources</span><a href="/docs">247ctrl guide</a>${c.sources.map(([label,url])=>`<a href="${esc(url)}" rel="noreferrer">${esc(label)} ↗</a>`).join('')}</div></section>
   <div class="pCross"><a href="/tools/bandwidth-calculator">Compare your costs →</a><a href="/compare">All comparisons →</a></div>
   <section class="pSection"><h2>More comparisons</h2><div class="pGrid">${siblings.map(s=>`<a class="pCard" href="/compare/${s.slug}"><span class="pTag">${esc(s.publishedPrice)}</span><h3>${esc(s.headline)}</h3><em>Compare →</em></a>`).join('')}</div></section>`
  }))
 }

 // HUB 2: /self-host
 pages.push(wrapPage({
  path:'/self-host',
  title:'Self-Host a 24/7 Twitch & YouTube Server on Any Cloud',
  desc:'Step-by-step guides for running 247ctrl on Hetzner, Railway, DigitalOcean, Hostinger, Vultr, Render, Coolify, and Docker.',
  crumbs:[['Home','/'],['Self-Host Guides','/self-host']],
  extraType:'CollectionPage',
  body:`<div class="eyebrow">Deploy Anywhere · Zero Lock-In</div><h1>Self-Host 247ctrl on Any Cloud or VPS.</h1><p class="pLead">247ctrl software is free forever (AGPL-3.0) with zero npm dependencies. Pick your preferred hosting provider below for traffic estimates, server requirements and setup instructions.</p>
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
 const costInput=(id,label,placeholder='0')=>`<label>${label}<input id="${id}" type="text" inputmode="decimal" maxlength="14" placeholder="${placeholder}" aria-describedby="bwCostHelp"></label>`
 pages.push(wrapPage({
  path:'/tools/bandwidth-calculator',
  title:FREE_TOOLS[0].title,
  desc:FREE_TOOLS[0].desc,
  crumbs:[['Home','/'],['Free tools','/tools'],['Bandwidth calculator','/tools/bandwidth-calculator']],
  script:'/tools-pseo.js',
  extraType:'WebApplication',
  extraFields:{applicationCategory:'UtilitiesApplication',operatingSystem:'Any',offers:{'@type':'Offer',price:'0',priceCurrency:'USD'}},
  faqs:[
   ['How much traffic does one destination use?','At 6 Mbps video and 160 kbps audio, one continuous output sends about 2.00 TB in 30 days. A 10% planning margin brings the budget to 2.20 TB. Actual traffic depends on the media, protocol and time on air.'],
   ['How are storage and traffic calculated?','Add the audio and video bitrates in Mbps. Multiply by 0.45 and the library hours for decimal GB. For 30 days of continuous traffic, multiply the combined rate by 0.324 and the destination count for decimal TB.'],
   ['What belongs in the cost comparison?','Compare the same number of programs, destinations, hours and active storage. Include taxes and add-ons on both sides. The annual estimate repeats the monthly amounts twelve times. It excludes one-time purchases unless you spread them across your monthly costs.']
  ],
  body:`<div class="eyebrow">Free tool · Calculated in your browser</div><h1>24/7 stream cost calculator</h1><p class="pLead">Size a library and an uplink for one continuous program. Enter your own monthly costs to compare self-hosting with a managed plan.</p>
  <section class="toolPanel" id="bwTool" aria-label="Channel size and cost">
   <div class="toolInputs">
    <label><span>Library length <strong id="bwHoursOut">120 hrs</strong></span><input type="range" id="bwHours" min="1" max="600" step="1" value="120"></label>
    <label><span>Video bitrate <strong id="bwRateOut">6.0 Mbps</strong></span><input type="range" id="bwRate" min="1.5" max="12" step="0.5" value="6"></label>
    <label>Audio bitrate<select id="bwAudio"><option value="128">128 kbps AAC</option><option value="160" selected>160 kbps AAC</option><option value="192">192 kbps AAC</option><option value="320">320 kbps AAC</option></select></label>
    <label><span>Destinations <strong id="bwDestOut">2</strong></span><input type="range" id="bwDest" min="1" max="5" step="1" value="2"></label>
   </div>
   <div class="toolMetrics" aria-live="polite">
    <div class="tStat"><span>Video library</span><strong id="bwStorage">332.6 GB</strong><small id="bwPerHr">2.77 GB per hour</small></div>
    <div class="tStat"><span>Outbound bitrate</span><strong id="bwMbps">12.32 Mbps</strong><small>Across all destinations</small></div>
    <div class="tStat"><span>30-day transfer</span><strong id="bwTraffic">3.99 TB</strong><small id="bwBudget">4.39 TB with 10% headroom</small></div>
   </div>
   <p class="pNote">Allow extra disk space for conversion and backups. Each destination adds outgoing traffic. The transfer budget includes a 10% planning margin.</p>
   <div><h2>Compare monthly costs</h2><p class="pNote" id="bwCostHelp">Enter amounts in one currency using a decimal point. Enter 0 for a free plan or existing equipment. Empty optional fields count as zero. Include taxes and add-ons in your quotes.</p></div>
   <div class="toolFormGrid">
    <label>Currency for both quotes<select id="bwCurrency"><option>USD</option><option>EUR</option><option>GBP</option><option>CAD</option><option>AUD</option><option>INR</option><option>BRL</option></select></label>
    ${costInput('bwManaged','Managed plan per month','Enter quote')}
    ${costInput('bwBase','Self-hosted server per month','Enter cost')}
    ${costInput('bwDisk','Extra disk and backups per month')}
    ${costInput('bwIncluded','Included outgoing traffic in TB per month')}
    ${costInput('bwOverage','Price per extra TB')}
    ${costInput('bwPower','Electricity per month')}
    ${costInput('bwOther','Maintenance and other monthly costs')}
   </div>
   <div class="tVerdict" id="bwSave" role="status">Enter the managed plan and server costs to compare.</div>
   <p class="pNote">Transfer charges use the budget with headroom above the included allowance, prorated per TB. If your provider bills in blocks, check its rounding rules. Use the same currency for both quotes. This tool does not convert currencies.</p>
   <div class="pCross"><a href="/compare">Check published plans →</a><a href="/self-host">Explore server options →</a></div>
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
 const compLines=`Published offers checked ${checked}. Self-hosted 247ctrl has no software fee. Include infrastructure costs when comparing.\n\n`+COMPARISONS.map(c=>`- [${c.headline}](${root}/compare/${c.slug}) · ${c.publishedPrice} · [Source](${c.sources[0][1]})`).join('\n')
 const hostLines=SELF_HOST_GUIDES.map(g=>`- [${g.title}](${root}/self-host/${g.slug}): ${g.recommended}`).join('\n')
 const useLines=USE_CASES.map(u=>`- [${u.title}](${root}/use-cases/${u.slug}): ${u.tag}`).join('\n')
 const toolLines=FREE_TOOLS.map(t=>`- [${t.title}](${root}${t.path}): ${t.badge}`).join('\n')
 const fixLines=FIX_GUIDES.map(f=>`- [${f.title}](${root}/fix/${f.slug})`).join('\n')
 return `\n## Comparisons (247ctrl vs Alternatives)\n\n${compLines}\n\n## Self-Hosting Guides\n\n${hostLines}\n\n## Free Creator Tools\n\n${toolLines}\n\n## Creator Use-Case Playbooks\n\n${useLines}\n\n## Troubleshooting Guides\n\n${fixLines}\n`
}
