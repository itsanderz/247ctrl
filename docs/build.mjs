import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('..',import.meta.url)))
// Existing Windows checkouts may still use CRLF after pulling .gitattributes.
const read=file=>fs.readFileSync(file,'utf8').replaceAll('\r\n','\n')
const guide=read('docs/guide.md')
const logo=read('public/index.html').match(/<svg .*?<\/svg>/)[0]
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
// The guide uses only H2 headings, paragraphs, flat lists, bold and inline code.
const inline=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/`([^`]+)`/g,'<code>$1</code>')
 .replace('[what gets shared](https://get247ctrl.com/privacy)','<a href="https://get247ctrl.com/privacy" rel="noreferrer">what gets shared</a>')
function block(s){
 const lines=s.split('\n')
 const kind=s.startsWith('- ')?'ul':/^1\. /.test(s)?'ol':null
 if(!kind)return '<p>'+inline(s)+'</p>'
 return '<'+kind+'>'+lines.map(l=>'<li>'+inline(l.replace(/^(-|\d+\.) /,''))+'</li>').join('')+'</'+kind+'>'
}
const sections=guide.trim().split(/^## /m).slice(1).map(s=>{
 const [title,...body]=s.trim().split('\n\n')
 const id=title.toLowerCase().replaceAll(' ','-')
 if(!/^[a-z0-9-]+$/.test(id))throw Error('Use a GitHub-compatible section title')
 return {title,id,body:body.map(block).join('\n')}
})
const links=sections.map(s=>'<a href="#'+s.id+'">'+esc(s.title)+'</a>').join('\n')
const actions={
 'windows-setup':'<a class="button small" href="https://github.com/itsanderz/247ctrl/releases/latest">Official releases ↗</a> <a class="button small" href="https://github.com/itsanderz/247ctrl/discussions">Ask for help ↗</a>',
 'server-setup':'<a class="button small" href="/source">Download source ↓</a> <a class="button small" href="#hetzner-setup">Guided Hetzner setup →</a>',
 'assistant-diagnostics':'<button class="small" id="copyMcp">Copy Codex setup command</button><p role="status" id="mcpStatus"></p>',
 'activity-and-feedback':'<a class="button small" href="/community">Feedback and patch notes →</a>',
 'local-setup':'<a class="button small" href="https://github.com/itsanderz/247ctrl/releases/latest">Desktop downloads ↓</a>',
 'hetzner-setup':'<a class="button small" href="/deploy">Review server options ↗</a>',
 'your-first-stream':'<a class="button small" href="/dashboard" hidden id="openDash">Open dashboard ↗</a>',
}
const content=sections.map(s=>'<section id="'+s.id+'"><h2><a href="#'+s.id+'">'+esc(s.title)+'</a></h2>'+s.body+(actions[s.id]||'')+'</section>').join('\n')
const html=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>247ctrl Docs · Set up and stream your first playlist</title>
<meta name="description" content="Run 247ctrl locally or on your server, test a playlist, import Twitch recordings and troubleshoot your broadcast.">
<link rel="icon" href="/mark.svg"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/docs.css"><script defer src="/docs.js"></script></head>
<body><header><div class="wrap"><div class="row"><a href="/" class="brand">${logo}</a><a class="docname" href="/docs">Docs</a></div><a href="#local-setup" class="button small">Setup help</a></div></header>
<div class="layout wrap"><aside><label for="query">Find a guide</label><div class="search"><input type="search" id="query" placeholder="Search docs" autocomplete="off"><kbd>⌘ K</kbd></div>
<div id="links">${links}</div><p id="matches" role="status"></p><a href="/docs.md" class="raw">View Markdown ↗</a></aside>
<main><div class="eyebrow">247ctrl Beta / Documentation</div><h1>Start streaming</h1>
<p class="lead">Try a playlist privately, then connect your first destination.</p>
<div class="paths"><a href="#local-setup">Run locally <span>Try it for free →</span></a><a href="#server-setup">Use a server <span>Docker or Hetzner →</span></a><a href="#your-first-stream">First stream <span>Test a clip →</span></a></div>
${content}
<div class="bottom"><a href="#query">Back to search ↑</a><a href="/setup-prompt">AI setup prompt ↗</a></div></main></div></body></html>\n`
if(process.argv.includes('--check')){
 if(read('public/docs.html')!==html)throw Error('Run npm run build:docs')
}else fs.writeFileSync('public/docs.html',html)
