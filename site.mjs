import fs from 'node:fs'
import {buildPseoPages,buildPseoLlmsSummary} from './pseo.mjs'
const repo='https://github.com/itsanderz/247ctrl'
const read=p=>fs.readFileSync(p,'utf8')
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const guides=[
 ['twitch-vod-playlist','Streamers','Turn Twitch VODs into a 24/7 channel','Give viewers in another time zone a way to catch the shows they missed. Build a shorter loop from recordings you have permission to replay.','Choose the first three replays',[
 'Pick an evergreen show, a highlight and a short introduction. Check music and guest permissions before rebroadcasting.',
 'Paste one public Twitch video URL at a time in Import from Twitch. If a recording is private or exceeds the import limit, use your own compatible MP4 export.',
 'Select Test privately in Mission Control. Check the transition between the last recording and the first. In Twitch, select Rerun and prefix the title and Go Live notification with [Rerun]. Add the replay channel’s stream address and key in Mission Control and review every destination before sending.'],
 'Use Always on for a continuous loop. To pause replays during your main Twitch show, choose Encore and configure a separate replay channel. Twitch app credentials are required for status checks.','twitch-imports','Read the import guide'],
 ['youtube-24-7','YouTube','Start a 24/7 YouTube live channel','Turn a collection of videos you own into a shared viewing schedule. Start with a private test before you invite your first viewers.','From MP4 to YouTube Live',[
 'Enable live streaming in YouTube Studio. Download or export your original recordings as compatible H.264 and AAC MP4 files. A YouTube playlist link cannot be imported directly.',
 'Upload the files in Mission Control. Order the queue, select Test privately and watch the transition back to the first clip. Run 247ctrl on an always-on server if your laptop needs to sleep.',
 'Create a private stream in YouTube Live Control Room. Add its stream URL and key as a destination on your private 247ctrl server. Check every saved destination before starting playback.',
 'Choose Always on in Autopilot, review the outputs and arm the broadcast. Check the preview and privacy settings in YouTube Studio. Confirm the public player when you go live.'],
 'Tell viewers when they are watching a recording. Keep your original files. YouTube may not archive streams longer than 12 hours.','your-first-stream','Follow the setup steps'],
 ['live-stream-backup','Live producers','Keep a backup ready for a lost live feed','An encoder can lose its connection halfway through a show. A short standby reel gives the audience something to watch while the crew reconnects.','Rehearse the handoff',[
 'Create a short holding loop with a clear return message. Match the live feed’s H.264 settings, keyframe interval, resolution, frame rate and AAC audio.',
 'Run 247ctrl on a separate server that stays online if the venue loses internet. Point Shield to the compatible RTMP feed and select Rehearse privately.',
 'Stop the encoder during rehearsal. Confirm that Shield selects your backup. Reconnect, wait for live to return and check sync again.'],
 'Experimental. A brief freeze is possible. Source switching cannot protect against the 247ctrl server or the receiving platform going offline.','shield-rehearsal','Rehearse with Shield'],
 ['multistream-bandwidth','Channel operators','Plan bandwidth for a multistream','Use one library to reach several destinations. Each additional destination needs its own outbound connection, even when the video is copied without re-encoding.','Size the connection before showtime',[
 'Add the video and audio bitrates. A 6 Mbps picture plus 160 kbps audio is 6.16 Mbps per destination.',
 'Multiply by the number of simultaneous outputs. Three destinations need 18.48 Mbps before overhead. Over 30 continuous days that is about 5.99 TB.',
 'Compare the result with the server’s allowance. Test each platform preview, then check the retry count for each output during a rehearsal.'],
 'When 247ctrl runs remotely, the server handles the fan-out. A playlist already on the server keeps playing when your laptop disconnects.','multistreaming','Configure your destinations'],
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
 ['/', ['24/7 Twitch & YouTube streaming for creators | 247ctrl','Launch a 24/7 Twitch or YouTube channel from your VODs and MP4s. Auto-pause replays when you go live, protect live feeds with Shield, and own your stack for free.']],
 ['/docs',['247ctrl setup and streaming guides','Install 247ctrl, test a private loop, import recordings and connect a read-only assistant.']],
 ['/community',['247ctrl community, feature requests and patch notes','Report a bug, suggest a streaming workflow and help build open-source live entertainment tools.']],
 [agentPath,['Set up 247ctrl with an AI assistant','Copy a self-hosting prompt for Claude Code, Codex, Gemini CLI or Antigravity. Verify a private dashboard before publishing.']],
 [countdown,['Free OBS countdown overlay builder','Design a transparent starting-soon timer for OBS. Download a single offline HTML file without a login or watermark.']],
 ...guides.map(([slug,,title,desc])=>['/guides/'+slug,[title,desc]])])
const pages=new Map()
const prompt=read('SETUP.txt').trim()
const instructions='<label>Choose your assistant<select id="agentName"></select></label><label>What do you want your assistant to do?<select id="agentGoal"></select></label><p id="agentHint"></p><textarea id="instruction" aria-label="Setup prompt" readonly>'+esc(prompt)+'</textarea><div class="row"><button id="copyAgent" class="primary">Copy prompt</button><a href="/setup-prompt">Plain text ↗</a><a href="/openapi.json" target="_blank" rel="noopener">OpenAPI 3.1 ↗</a><a href="/llms.txt" target="_blank" rel="noopener">llms.txt ↗</a></div><p role="status" id="copied"></p>'
const nav='<header><div class="wrap"><a href="/" class="brand"><img src="/mark.svg" width="32" height="32" alt="">247ctrl</a><div class="row"><a href="/docs">Docs</a><a class="button small" href="/#hosting">Get started</a></div></div></header>'
const footer='<footer class="wrap"><a href="/">247ctrl</a><a href="/community">Community</a><a href="'+repo+'">Star on GitHub ↗</a></footer>'
const shell=(content,script='')=>'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="/mark.svg"><link rel="stylesheet" href="/style.css">'+(script?'<script defer src="/'+script+'.js"></script>':'')+'</head><body>'+nav+content+footer+'</body></html>'
pages.set('/tools/channel',shell(`<main class="story wrap"><div class="label">Channel builder / Beta</div><h1>Give your shows a home.</h1><p>Turn a season of episodes, tournament matches or conference talks into a video site on your own domain. Viewers can pick an episode or let the next one play.</p>
<form id="channel"><label>Channel name<input id="show" required maxlength="75" placeholder="After Hours"></label><label>Accent colour<input type="color" id="tint" value="#b398ff"></label><label>Choose MP4 episodes<input type="file" accept=".mp4" multiple required id="episodes"></label><small id="selection">Name episodes 01, 02, 03 to help order them. The page follows the order shown here.</small><label><input type="checkbox" id="credit"> Add a “Made with 247ctrl” link</label><button class="primary">Download channel page ↓</button><div role="status" id="result"></div></form>
<h2>Preview before publishing</h2><p>Only filenames go into the page. Nothing uploads here. Copy the selected MP4s and index.html into a new folder, then open index.html. For best playback, use H.264 video with AAC audio.</p><p>Upload that folder to a static host that supports video range requests. Anyone with a public file link can watch or download it. There’s no paywall or login. Never publish your dashboard data folder. Your host charges for viewer traffic.</p></main>`,'channel'))
pages.set('/press',shell(`<main class="story wrap"><div class="label">Press & creator kit</div><h1>Put Signal on stream.</h1><p>247ctrl (say “twenty-four seven control”) makes open-source tools for live entertainment. Creators use it to replay shows, switch to a backup when a feed drops and broadcast to multiple destinations.</p><img src="/signal.svg" alt="Powered by 247ctrl with the violet Signal mark" style="max-width:100%;height:auto"><p><a download href="/signal.svg">Download the Signal badge ↓</a> · <a download href="/mark.svg">Project icon ↓</a> · <a download href="/dashboard-preview.png">Dashboard screenshot ↓</a></p><h2>For your next show</h2><p>Save the badge and add it as a local Browser Source in OBS at 440 × 94. Scale to 220 × 47 for a subtle corner credit at 1080p. Leave room for captions. Use Signal violet #B398FF on ink #100E1B.</p><h2>For your description</h2><p>I run my replay channel with 247ctrl. Get the free self-hosted tools at https://github.com/itsanderz/247ctrl</p><p>Credit is optional. Keep the badge proportions intact and avoid implying sponsorship. There is no paid referral program yet.</p><a href="/community">Show us what you built →</a></main>`))
const cards=guides.map(([slug,label,title])=>'<a href="/guides/'+slug+'"><span>'+label+' ↗</span><b>'+title+'</b></a>').join('')
const collections='<section class="wrap block" id="library"><div class="eyebrow">247ctrl resources</div><h1>Guides and tools</h1><div class="library">'+cards+'<a href="/compare"><span>Comparisons ↗</span><b>247ctrl vs Upstream, Gyre, VODPilot &amp; OBS</b></a><a href="/self-host"><span>Self-Host ↗</span><b>Deploy on Railway, DigitalOcean, Hetzner, Vultr &amp; Hostinger</b></a><a href="/use-cases"><span>Use Cases ↗</span><b>Lo-Fi, Podcasts, Speedruns, IRL Shield &amp; Live Shopping</b></a><a href="/tools"><span>Free Tools ↗</span><b>Bandwidth Calculator, Amazon #ad Linter &amp; OBS Safe Zones</b></a><a href="/fix"><span>Troubleshooting ↗</span><b>Fix 12h YouTube limits, freezes &amp; disconnects</b></a><a href="/tools/channel"><span>Free tool ↗</span><b>Build your own video channel</b></a><a href="/press"><span>Creator kit ↗</span><b>Put 247ctrl on stream</b></a><a href="'+countdown+'"><span>Free tool ↗</span><b>Make a countdown for OBS</b></a><a href="'+agentPath+'"><span>Quick start ↗</span><b>Set up with your assistant</b></a></div></section>'
pages.set('/guides',shell('<main>'+collections+'</main>'))
for(const [slug,label,title,desc,sub,steps,note,anchor,cta] of guides){
 pages.set('/guides/'+slug,shell('<main class="story wrap"><div class="label">Field guide / '+label+'</div><h1>'+title+'</h1><p>'+desc+'</p><h2>'+sub+'</h2><ol>'+steps.map(s=>'<li>'+s+'</li>').join('')+'</ol><p class="note">'+note+'</p><a href="/docs#'+anchor+'" class="button primary">'+cta+' →</a><a href="/#hosting">Choose where to run 247ctrl</a> · <a href="/#library">All guides</a></main>'))
}
pages.set(agentPath,shell('<main class="story wrap"><div class="label">Quick start / Self-hosted</div><h1>Let your assistant handle setup.</h1><p>Start with a private dashboard. The prompt asks your assistant to check for an existing install, preserve your files and verify the setup. You decide when to go live.</p><section class="agentBox panel" id="agents">'+instructions+'</section><p>Prefer to set it up yourself? <a href="/docs#local-setup">Follow the local guide</a>.</p><img src="/dashboard-preview.png" alt="247ctrl Mission Control showing the path from playlist to channel output" width="1200" height="760"></main>','agents'))
pages.set(countdown,shell(`<main class="studio wrap"><div class="eyebrow">247ctrl / OBS tools</div><h1>Set the stage. <em>Start the clock.</em></h1>
<p>Make a free OBS countdown overlay. The background is a preview. Your download is transparent.</p>
<div class="composer"><form class="panel" id="creator"><label>On-screen message<input id="caption" maxlength="36" value="Starting soon" required></label><label>Minutes<input id="duration" type="number" min="1" max="180" value="5" required></label><label>Timer color<select id="accent"><option value="#ffffff">White</option><option value="#d8c5ff">Lilac</option><option value="#a5ffdd">Mint</option><option value="#ffda90">Amber</option></select></label><button class="primary">Download overlay ↓</button><button id="restart" type="button">Restart preview</button></form>
<div class="stage"><div><span id="headline"></span><strong id="digits"></strong></div></div></div>
<p id="exported" role="status"></p><h2>Add your timer to OBS</h2><p>Add a Browser source, check Local file and select the downloaded HTML file. Set the size to your canvas, for example 1920 × 1080. Refresh the source to restart the timer. The overlay disappears at zero. No account, network connection or 247ctrl server required.</p>
<h2>What plays after the show?</h2><p>Queue past episodes for viewers who arrive late. <a href="/guides/twitch-vod-playlist">Build a replay channel →</a></p></main>`,'countdown'))
export function site(hosted){
 const base=hosted&&process.env.SITE_URL?new URL(process.env.SITE_URL):null
 if(base&&(base.protocol!=='https:'||base.href!==base.origin+'/'))throw Error('SITE_URL must be a public HTTPS origin')
 const root=base?.origin||''
 const html=new Map(pages)
 let home=read('public/index.html').replace('<!--instructions-->',instructions)
 home=home.replace(/<!--cloud-->([\s\S]*?)<!--endcloud-->/g,hosted?'$1':'')
 if(!hosted)home=home.replace('<a class="button light small" href="#launch-wizard">Start free</a>',
  '<a class="button light small" id="openWorkspace" href="/dashboard">Mission Control</a>')
  .replace('<!--cloudPreview-->','<a class="button cloudCTA" href="#cloud">247ctrl Cloud <span>Coming soon</span></a>')
  .replace('<!--launchUpdates-->','<a class="button" href="https://github.com/itsanderz/247ctrl/releases">Follow releases ↗</a>')
 html.set('/',home)
 html.set('/docs',read('public/docs.html'))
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
  res.setHeader('Content-Type',entry[0]+'; charset=utf-8')
  res.end(req.method==='HEAD'?undefined:entry[1])
  return true
 }
}
