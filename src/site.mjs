import fs from 'node:fs'
import {buildPseoPages,buildPseoLlmsSummary} from './pseo.mjs'
const repo='https://github.com/itsanderz/247ctrl'
const read=p=>fs.readFileSync(p,'utf8')
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const guides=[
 ['twitch-vod-playlist','Streamers','Turn past Twitch streams into a 24/7 channel','Help viewers in other time zones catch shows they missed. Start with a few recordings you have permission to replay.','Build your first replay playlist',[
 'Pick a favorite show, a highlight and a short introduction. Check music and guest permissions before rebroadcasting.',
 'In Import from Twitch, paste one public Twitch video link at a time. If a recording is private or exceeds the import limit, use your own compatible MP4 export.',
 'Select Test privately in Mission Control. Check the transition between the last recording and the first. On Twitch, select Rerun and put [Rerun] at the start of the title and Go Live notification. Add the replay channel’s stream address and key in Mission Control and check each channel before going live.'],
 'Use Always on for a continuous loop. To pause replays during your main Twitch show, choose Encore and configure a separate replay channel. Twitch app credentials are required for status checks.','twitch-imports','Read the import guide'],
 ['youtube-24-7','YouTube','Start a 24/7 YouTube live channel','Turn a collection of videos you own into a shared viewing schedule. Start with a private test before you invite your first viewers.','From MP4 to YouTube Live',[
 'Enable live streaming in YouTube Studio. Download or export your original recordings as compatible H.264 and AAC MP4 files. A YouTube playlist link cannot be imported directly.',
 'Add the files in Mission Control. Arrange your playlist, select Test privately and watch the transition back to the first clip. Run 247ctrl on an always-on server if your laptop needs to sleep.',
 'Create a private stream in YouTube Live Control Room. Copy the stream URL and key into 247ctrl. Check which channels are selected before you start.',
 'Choose Always on in Autopilot and review your channels before starting the stream. Check the preview and privacy settings in YouTube Studio. Confirm the public player when you go live.'],
 'Tell viewers when they are watching a recording. Keep your original files. YouTube may not archive streams longer than 12 hours.','your-first-stream','Follow the setup steps'],
 ['live-stream-backup','Live producers','Keep a backup ready for a lost live feed','A backup video gives viewers something to watch if your camera loses its connection. Practice the switch before your show.','Practice switching to a backup',[
 'Record a short video that tells viewers you’ll be back. Match the live feed’s H.264 settings, keyframe interval, resolution, frame rate and AAC audio.',
 'Run 247ctrl on a separate server that stays online if the venue loses internet. Point Shield to the compatible RTMP feed and select Rehearse privately.',
 'Disconnect your camera feed during rehearsal. Check that the backup plays. Reconnect and make sure the sound matches the picture.'],
 'Experimental. A brief freeze is possible. Source switching cannot protect against the 247ctrl server or the receiving platform going offline.','shield-rehearsal','Rehearse with Shield'],
 ['multistream-bandwidth','Channel operators','Check your upload speed for multiple channels','You can send the same playlist to several channels. Each channel needs its own share of your internet connection.','Estimate the speed you need',[
 'Add the video and audio bitrates. A 6 Mbps picture plus 160 kbps audio is 6.16 Mbps per destination.',
 'Multiply by the number of simultaneous outputs. Three channels need at least 18.48 Mbps. Over 30 days of nonstop streaming that’s about 5.99 TB.',
 'Compare the result with the server’s allowance. Test each platform preview, then check the retry count for each output during a rehearsal.'],
 'If you run 247ctrl on a server, it sends the video to each channel. A playlist already on the server keeps playing when your laptop disconnects.','multistreaming','Configure your destinations'],
 ['conference-replays','Event teams','Give a conference a second showing','Let someone who missed the opening session watch the full program in order. Put the recordings on a server and test the entire sequence before sharing the channel.','Build a repeatable program',[
 'Collect speaker permissions and cut private conversations from the recordings. Export the sessions with matching frame rates, resolution and audio settings.',
 'Arrange the sessions in playback order. Add a recorded intermission card between tracks. Use Repeat to reuse it without another upload.',
 'Run a private loop and verify the transition back to the keynote. Label the program as a replay and stop it when your rights window ends.'],
 '247ctrl loops a playlist in order. It does not guarantee wall-clock starts for individual sessions.','playlist-compatibility','Prepare compatible clips']
]
const countdown='/tools/obs-countdown'
const agentPath='/setup/assistant'
const routes=new Map([
 ['/guides',['Streaming guides and tools | 247ctrl','Find setup guides for Twitch, YouTube, live backup and self-hosting.']],
 ['/tools/channel',['Build a video channel you own | 247ctrl','Choose MP4s and export a branded, self-hosted episode player with automatic next episode playback. Your videos stay on your device.']],
 ['/press',['247ctrl creator and press kit','Download the Signal badge, project mark and dashboard screenshot. Learn how to credit 247ctrl on stream.']],
 ['/', ['24/7 Twitch & YouTube streaming for creators | 247ctrl Beta','Run a 24/7 Twitch or YouTube channel with the free, open-source 247ctrl beta. Try playlists, automatic replays and live backup.']],
 ['/docs',['247ctrl setup and streaming guides','Install 247ctrl, test a private loop, import recordings and connect a read-only assistant.']],
 ['/community',['247ctrl community, feature requests and patch notes','Report a bug, suggest a streaming workflow and help build open-source live entertainment tools.']],
 [agentPath,['Set up 247ctrl with an AI assistant','Copy a self-hosting prompt for Claude Code, Codex, Gemini CLI or Antigravity. Verify a private dashboard before publishing.']],
 [countdown,['Free OBS countdown overlay builder','Design a transparent starting-soon timer for OBS. Download a single offline HTML file without a login or watermark.']],
 ...guides.map(([slug,,title,desc])=>['/guides/'+slug,[title,desc]])])
const pages=new Map()
const prompt=read('docs/SETUP.txt').trim()
const instructions='<label>Choose your assistant<select id="agentName"></select></label><label>What do you want your assistant to do?<select id="agentGoal"></select></label><p id="agentHint"></p><textarea id="instruction" aria-label="Setup prompt" readonly>'+esc(prompt)+'</textarea><div class="row"><button id="copyAgent" class="primary">Copy prompt</button><a href="/setup-prompt">Plain text ↗</a><a href="/openapi.json" target="_blank" rel="noopener">OpenAPI 3.1 ↗</a><a href="/llms.txt" target="_blank" rel="noopener">llms.txt ↗</a></div><p role="status" id="copied"></p>'
const nav='<header><div class="wrap"><a href="/" class="brand"><img src="/mark.svg" width="32" height="32" alt="">247ctrl</a><div class="row"><a href="/docs">Docs</a><a class="button small" href="/#launch-wizard">Get started</a></div></div></header>'
const footer='<footer class="wrap"><a href="/">247ctrl · Free and open source</a><a href="/community">Community</a><a href="'+repo+'">Star on GitHub ↗</a></footer>'
const shell=(content,script='')=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="/mark.svg"><link rel="stylesheet" href="/style.css">'+(script?'<script defer src="/'+script+'.js"></script>':'')+'</head><body>'+nav+content+footer+'</body></html>'
pages.set('/tools/channel',shell(`<main class="story wrap"><div class="label">Channel builder / Beta</div><h1>Give your shows a home.</h1><p>Turn a season of episodes, tournament matches or conference talks into a video site on your own domain. Viewers can pick an episode or let the next one play.</p>
<form id="channel"><label>Channel name<input id="show" required maxlength="75" placeholder="After Hours"></label><label>Accent colour<input type="color" id="tint" value="#b398ff"></label><label>Choose MP4 episodes<input type="file" accept=".mp4" multiple required id="episodes"></label><small id="selection">Name episodes 01, 02, 03 to help order them. The page follows the order shown here.</small><label><input type="checkbox" id="credit"> Add a “Made with 247ctrl” link</label><button class="primary">Download channel page ↓</button><div role="status" id="result"></div></form>
<h2>Preview before publishing</h2><p>Only filenames go into the page. Nothing uploads here. Copy the selected MP4s and index.html into a new folder, then open index.html. For best playback, use H.264 video with AAC audio.</p><p>Upload that folder to a static host that supports video range requests. Anyone with a public file link can watch or download it. There’s no paywall or login. Never publish your dashboard data folder. Your host charges for viewer traffic.</p></main>`,'channel'))
pages.set('/press',shell(`<main class="story wrap"><div class="label">Press & creator kit</div><h1>Put Signal on stream.</h1><p>247ctrl (say “twenty-four seven control”) is a free and open source app for live streaming. Creators use it to replay shows, switch to a backup when a feed drops and broadcast to multiple destinations.</p><img src="/signal.svg" alt="Powered by 247ctrl with the violet Signal mark" style="max-width:100%;height:auto"><p><a download href="/signal.svg">Download the Signal badge ↓</a> · <a download href="/mark.svg">Project icon ↓</a> · <a download href="/dashboard-preview.png">Dashboard screenshot ↓</a></p><h2>For your next show</h2><p>Save the badge and add it as a local Browser Source in OBS at 440 × 94. Scale to 220 × 47 for a subtle corner credit at 1080p. Leave room for captions. Use Signal violet #B398FF on ink #100E1B.</p><h2>For your description</h2><p>I run my replay channel with 247ctrl. Get the free self-hosted tools at https://github.com/itsanderz/247ctrl</p><p>Credit is optional. Keep the badge proportions intact and avoid implying sponsorship. There is no paid referral program yet.</p><a href="/community">Show us what you built →</a></main>`))
const cards=guides.map(([slug,label,title])=>'<a href="/guides/'+slug+'"><span>'+label+' ↗</span><b>'+title+'</b></a>').join('')
const collections='<section class="wrap block" id="library"><div class="eyebrow">247ctrl resources</div><h1>Guides and tools</h1><p class="intro">Start with your channel, plan a backup or get help with a stream. Every feature in 247ctrl is free and open source.</p><div class="library">'+cards+'<a href="/compare"><span>Comparisons ↗</span><b>247ctrl vs Upstream, Gyre, VODPilot &amp; OBS</b></a><a href="/self-host"><span>Server setup ↗</span><b>Choose and set up a server</b></a><a href="/use-cases"><span>Channel ideas ↗</span><b>Explore music, podcasts, gaming and live shopping</b></a><a href="/tools"><span>Free tools ↗</span><b>Check your upload speed, ads and video layout</b></a><a href="/fix"><span>Troubleshooting ↗</span><b>Troubleshoot YouTube limits, freezes and disconnects</b></a><a href="/tools/channel"><span>Free tool ↗</span><b>Build your own video channel</b></a><a href="/press"><span>Creator kit ↗</span><b>Put 247ctrl on stream</b></a><a href="'+countdown+'"><span>Free tool ↗</span><b>Make a countdown for OBS</b></a><a href="'+agentPath+'"><span>Quick start ↗</span><b>Set up with your assistant</b></a></div></section>'
pages.set('/guides',shell('<main>'+collections+'</main>'))
for(const [slug,label,title,desc,sub,steps,note,anchor,cta] of guides){
 pages.set('/guides/'+slug,shell('<main class="story wrap"><div class="label">Guide · '+label+'</div><h1>'+title+'</h1><p>'+desc+'</p><h2>'+sub+'</h2><ol>'+steps.map(s=>'<li>'+s+'</li>').join('')+'</ol><p class="note">'+note+'</p><div class="guideLinks"><a href="/docs#'+anchor+'" class="button primary">'+cta+' →</a><a href="/#hosting">Choose where to run 247ctrl</a><a href="/guides">All guides</a></div></main>'))
}
pages.set(agentPath,shell('<main class="story wrap"><div class="label">Quick start / Self-hosted</div><h1>Let your assistant handle setup.</h1><p>Start with a private dashboard. The prompt asks your assistant to check for an existing install, preserve your files and verify the setup. You decide when to go live.</p><section class="agentBox panel" id="agents">'+instructions+'</section><p>Prefer to set it up yourself? <a href="/docs#local-setup">Follow the local guide</a>.</p><img src="/dashboard-preview.png" alt="247ctrl Mission Control showing the path from playlist to channel output" width="1200" height="760"></main>','agents'))
pages.set(countdown,shell(`<main class="studio wrap"><div class="eyebrow">247ctrl / OBS tools</div><h1>Set the stage. <em>Start the clock.</em></h1>
<p>Make a free OBS countdown overlay. The background is a preview. Your download is transparent.</p>
<div class="composer"><form class="panel" id="creator"><label>On-screen message<input id="caption" maxlength="36" value="Starting soon" required></label><label>Minutes<input id="duration" type="number" min="1" max="180" value="5" required></label><label>Timer color<select id="accent"><option value="#ffffff">White</option><option value="#d8c5ff">Lilac</option><option value="#a5ffdd">Mint</option><option value="#ffda90">Amber</option></select></label><button class="primary">Download overlay ↓</button><button id="restart" type="button">Restart preview</button></form>
<div class="stage"><div><span id="headline"></span><strong id="digits"></strong></div></div></div>
<p id="exported" role="status"></p><h2>Add your timer to OBS</h2><p>Add a Browser source, check Local file and select the downloaded HTML file. Set the size to your canvas, for example 1920 × 1080. Refresh the source to restart the timer. The overlay disappears at zero. No account, network connection or 247ctrl server required.</p>
<h2>What plays after the show?</h2><p>Queue past episodes for viewers who arrive late. <a href="/guides/twitch-vod-playlist">Build a replay channel →</a></p></main>`,'countdown'))
export function site(hosted,newsletter){
 const base=hosted&&process.env.SITE_URL?new URL(process.env.SITE_URL):null
 if(base&&(base.protocol!=='https:'||base.href!==base.origin+'/'))throw Error('SITE_URL must be a public HTTPS origin')
 const root=base?.origin||''
 const html=new Map(pages)
 let home=read('public/index.html').replace('<!--instructions-->',instructions)
 // A loopback-only site preview can use an isolated test library instead of
 // occupying the desktop app's port. Public sites always use the default.
 const previewPort=Number(process.env.DEMO_PREVIEW_PORT)
 if(hosted&&!base&&process.env.BIND==='127.0.0.1'&&Number.isInteger(previewPort)&&previewPort>=1024&&previewPort<=65535)
  home=home.replace('</head>','<meta name="demo-preview-port" content="'+previewPort+'"></head>')
 home=home.replace(/<!--cloud-->([\s\S]*?)<!--endcloud-->/g,hosted?'$1':'')
 const enabled=hosted&&!!newsletter
 const notice=page=>page.replaceAll('<!--contact-->',()=>esc(newsletter.contact))
  .replaceAll('PRIVACY_URL',()=>esc(newsletter.privacy))
 home=home.replace(/<!--news-->([\s\S]*?)<!--endnews-->/g,enabled?'$1':'')
  .replace(/<!--fallback-->([\s\S]*?)<!--endfallback-->/g,hosted&&!enabled?'$1':'')
 if(enabled)home=notice(home)
 if(!hosted)home=home.replace('<a class="button light small" href="#launch-wizard">Get 247ctrl</a>',
  '<a class="button light small" id="openWorkspace" href="/dashboard">Mission Control</a>')
  .replace('<!--launchUpdates-->','<a class="button" href="https://github.com/itsanderz/247ctrl/releases">Follow releases ↗</a>')
 html.set('/',home)
 html.set('/docs',read('public/docs.html'))
 // Only configured public pages load the player helper. No remote previews.
 const tutorials=[]
 if(hosted)for(const [system,anchor,id] of [
  ['Windows','windows-setup',process.env.WINDOWS_TUTORIAL_ID],
  ['Linux','local-setup',process.env.LINUX_TUTORIAL_ID]
 ]){
  if(!/^[a-zA-Z0-9_-]{11}$/.test(id||''))continue
  const player='<div class="setupFilm"><button type="button" data-tutorial="'+id+'" aria-expanded="false">Watch '+system+' ZIP setup on YouTube</button><small>Connects to YouTube only when you play.</small></div>'
  tutorials.push(system)
  const section='<section id="'+anchor+'">'
  html.set('/docs',html.get('/docs').replace(section,section+'<!--film-->').replace(/<!--film-->(<h2>.*?<\/h2>)/,'$1'+player))
  html.set('/',html.get('/').replace('<!--'+system+'Tutorial-->',player))
 }
 if(tutorials.length)for(const page of ['/','/docs']){
  html.set(page,html.get(page).replace('</head>','<script defer src="/tutorial.js"></script></head>'))
 }
 html.set('/community',read('public/community.html'))
 for(const [path,[title,description]] of routes){
  const address=root+path
  const image=root+'/dashboard-preview.png'
  const meta='<title>'+esc(title)+'</title><meta name="description" content="'+esc(description)+'"><link rel="stylesheet" href="/creator.css">'+(root?'<link rel="canonical" href="'+address+'">':'<meta name="robots" content="noindex,nofollow">')
  const tags={'og:title':title,'og:description':description,'og:type':'website','og:site_name':'247ctrl','twitter:card':'summary_large_image',...(root?{'og:url':address,'og:image':image,'og:image:alt':'247ctrl playlist and local playback test','twitter:image':image}:{})}
  const schema={'@context':'https://schema.org','@type':path.startsWith('/guides/')?'TechArticle':path==='/'?'SoftwareSourceCode':path===countdown?'WebApplication':'WebPage',name:title,description,...(root?{url:address}:{}),...(path==='/'?{codeRepository:repo,license:repo+'/blob/main/LICENSE',programmingLanguage:'JavaScript'}:{})}
  const head=meta+Object.entries(tags).map(([key,value])=>'<meta '+(key.startsWith('og:')?'property':'name')+'="'+key+'" content="'+esc(value)+'">').join('')+'<script type="application/ld+json">'+JSON.stringify(schema).replaceAll('<','\\u003c')+'</script>'
  html.set(path,html.get(path).replace(/<title>.*?<\/title>|<meta name="description"[^>]+>/g,'').replace('</head>',head+'</head>'))
 }
 const files=new Map([...html].map(([path,content])=>[path,['text/html',content]]))
 if(tutorials.length)files.set('/tutorial.js',['text/javascript',read('public/tutorial.js')])
 if(enabled){
  let page=notice(read('public/newsletter.html'))
  for(const [name,options] of Object.entries(newsletter.questions))
   page=page.replace('<!--'+name+'-->',options.map(value=>'<option>'+esc(value)+'</option>').join(''))
  files.set('/newsletter',['text/html',page])
  files.set('/newsletter.js',['text/javascript',read('public/newsletter.js')])
 }
 files.set('/playlist.js',['text/javascript',read('public/playlist.js')])
 for(const name of ['midnight-line','ember-coast','the-quiet-north']){
  const path='/'+name+'.webp'
  files.set(path,['image/webp',fs.readFileSync('public'+path)])
 }
 // The public download picker follows the approved stable record only. Keep the
 // site available with a link to Releases if a host is missing its record.
 if(hosted){
  try{
   const {schema,version,downloads}=JSON.parse(read('release/stable.json'))
   const visible={}
   for(const os of ['windows','windowsZip','debian','linux','mac']){
    if(!downloads?.[os])continue
    const {file,kind,bytes,sha256,signed}=downloads[os]
    visible[os]={file,kind,bytes,sha256,signed}
   }
   files.set('/release.json',['application/json',JSON.stringify({schema,version,downloads:visible})])
  }catch{console.warn('Stable download information unavailable. Using GitHub Releases.')}
 }
 const pseoPages=buildPseoPages()
 for(const p of pseoPages)files.set(p.path,['text/html',p.render(root)])
 const list=[...routes].map(([path,[title,desc]])=>'- ['+title+']('+root+path+'): '+desc).join('\n')
 const llms='# 247ctrl — Open-Source 24/7 Twitch & YouTube Broadcast OS\n\n> Agent- and LLM-agnostic self-hosted 24/7 broadcast platform (Node.js 22+ ESM, zero npm dependencies, AGPL-3.0). Supports Twitch & YouTube 24/7 reruns, Encore live handoff, Shield failover, Live Shopping + Geo-Aware Amazon Affiliate Commerce with FTC compliance, Sponsor Rotator + Brand CSV, Meta SAM 3.1 spatial hotspots, 24h EPG (/epg.xml), Closed Captions (.vtt/.srt), and Zero-Trust Fragment QR Pocket Remote.\n\n## Agent & Developer Interfaces\n\n- [OpenAPI 3.1 Specification]('+root+'/openapi.json)\n- [JavaScript / TypeScript Zero-Dep SDK]('+root+'/sdk/client.mjs)\n- [Python Zero-Dep SDK]('+root+'/sdk/client.py)\n- [Setup Skill (SKILL.md)]('+root+'/setup-skill.md)\n- [Operations Skill (SKILL.md)]('+root+'/operate-skill.md)\n- [Copy-Paste Setup Prompt]('+root+'/setup-prompt)\n- [Read-Only MCP Diagnostics]('+root+'/mcp)\n- [Architecture Guide]('+repo+'/blob/main/docs/ARCHITECTURE.md)\n- [Known Issues & Workarounds]('+root+'/known-issues)\n- [Update Logs & Patch Notes]('+root+'/changes)\n- [Full User Guide]('+root+'/docs.md)\n- [GitHub Repository]('+repo+')\n\n## Core Pages\n\n'+list+'\n'+buildPseoLlmsSummary(root)
 for(const path of ['/llms.txt','/llm.txt','/LLM.txt'])files.set(path,['text/plain',llms])
 files.set('/llms-full.txt',['text/plain',llms+'\n'+read('docs/guide.md')+'\n'+read('docs/ARCHITECTURE.md')+'\n'+read('docs/KNOWN_ISSUES.md')])
 files.set('/setup-skill.md',['text/markdown',read('skills/setup-247/SKILL.md')])
 files.set('/operate-skill.md',['text/markdown',read('skills/operate-247/SKILL.md')])
 files.set('/robots.txt',['text/plain',root?'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /video/\nDisallow: /dashboard$\nDisallow: /oauth/\nDisallow: /mcp\nSitemap: '+root+'/sitemap.xml\n':'User-agent: *\nDisallow: /\n'])
 if(root){
  const today=new Date().toISOString().slice(0,10)
  const allPaths=[...routes.keys(),...pseoPages.map(p=>p.path)]
  const uniquePaths=[...new Set(allPaths)]
  const priorityFor=p=>p==='/'?'1.0':['/compare','/self-host','/use-cases','/tools','/fix','/docs'].includes(p)||p.startsWith('/tools/')?'0.9':p.startsWith('/compare/')||p.startsWith('/self-host/')?'0.8':'0.7'
  files.set('/sitemap.xml',['application/xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+uniquePaths.map(p=>`<url><loc>${root+p}</loc><lastmod>${today}</lastmod><priority>${priorityFor(p)}</priority></url>`).join('')+'</urlset>'])
 }
 const wordmark=home.match(/<a class="brand" href="\/">(<svg .*?<\/svg>)/)[1]
 for(const entry of files.values()){
  if(entry[0]==='text/html')entry[1]=entry[1].replace(/<a href="\/" class="brand"><img src="\/mark.svg"[^>]*>(?:247ctrl)?<\/a>/,()=>'<a href="/" class="brand">'+wordmark+'</a>')
 }
 return (req,res,path)=>{
  const entry=files.get(path==='/docs/'?'/docs':path)
  if(!entry)return false
  if(path==='/release.json')res.setHeader('Cache-Control','no-cache')
  if(path==='/newsletter'){
   res.setHeader('X-Robots-Tag','noindex, nofollow')
   res.setHeader('Referrer-Policy','no-referrer')
  }
  res.setHeader('Content-Type',Buffer.isBuffer(entry[1])?entry[0]:entry[0]+'; charset=utf-8')
  res.end(req.method==='HEAD'?undefined:entry[1])
  return true
 }
}
