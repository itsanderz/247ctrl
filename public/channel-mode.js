;(()=>{
 const host=document.getElementById('channelMode')
 const switcher=document.getElementById('modeSwitch')
 if(!host||!switcher)return

 const svg=(name,size=14)=>window.Ico?window.Ico.svg(name,size):''
 const ico=(name,size=13)=>window.Ico?window.Ico.el(name,size):document.createTextNode('')

 const stored=localStorage.getItem('247_ui_mode')
 let startChannel=stored?stored==='channel':true
 function setMode(channel,reset=false){
  const changed=channel!==document.body.classList.contains('channelMode')
  document.body.classList.toggle('channelMode',channel)
  switcher.querySelector('[data-uimode="channel"]').ariaPressed=String(channel)
  switcher.querySelector('[data-uimode="studio"]').ariaPressed=String(!channel)
  localStorage.setItem('247_ui_mode',channel?'channel':'studio')
  window.syncStudio?.(channel)
  if(changed||reset)window.dispatchEvent(new Event('workspacechange'))
 }
 const panels=new Map([['archive','Archive'],['automation','Autopilot'],['protection','Shield'],['events','Activity'],['channelTools','Channel tools'],['custom','Custom destination']])
 function route(){
  const id=location.hash.slice(1),target=document.getElementById(id)
  const pane=panels.has(id)?id:''
  const roomTarget=!!pane||target?.closest('#channelMode')
  if(roomTarget)setMode(true)
  else if(target?.closest('#canvas,#pilot,#history,#samples,.plans,#jobs'))setMode(false)
  else if(!id)setMode(startChannel)
  showPane(pane)
  refreshWelcome()
  if(pane||id==='room'){
   scrollTo(0,0)
   host.querySelector('h1').focus({preventScroll:true})
  }else if(target&&document.body.classList.contains('channelMode')){
   target.scrollIntoView()
   if(roomTarget)target.focus({preventScroll:true})
  }
 }
 function showPane(pane){
  document.body.dataset.view=pane
  host.querySelector('h1').textContent=panels.get(pane)||'Control room'
  const back=host.querySelector('#cmBack')
  back.hidden=!pane
  back.href=pane==='custom'?'#destinations':'#room'
  back.querySelector('span').textContent=pane==='custom'?'Back to destinations':'Back to control room'
  const here=pane==='custom'?'#destinations':pane?'#'+pane:['#playlist','#destinations'].includes(location.hash)?location.hash:'#room'
  roomLinks.forEach(a=>a.hash===here?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'))
  document.title=(document.body.classList.contains('channelMode')?
   (panels.get(pane)||({'#playlist':'Playlist','#destinations':'Destinations'})[here]||'Control room'):
   document.getElementById('studioHeading').textContent)+' · 247ctrl'
 }
 switcher.querySelectorAll('button').forEach(b=>b.onclick=()=>{
  if(location.hash)history.replaceState(null,'',location.pathname+location.search)
  startChannel=b.dataset.uimode==='channel'
  setMode(startChannel,true)
  showPane('')
  closeMenu()
  scrollTo(0,0)
  if(compact.matches)(startChannel?host.querySelector('h1'):$('studioHeading')).focus({preventScroll:true})
 })
 window.addEventListener('hashchange',route)
 setMode(startChannel)

 host.innerHTML=`
 <nav id="cmNav" aria-label="Workspace navigation">
  <div id="channelNav">
  <a href="#room" aria-current="page">${svg('room',18)} Control room</a>
  <a href="#archive">${svg('archive',18)} Archive</a>
  <a href="#playlist">${svg('playlist',18)} Playlist <span id="cmNavCount"></span></a>
  <a href="#destinations">${svg('signal',18)} Destinations</a>
  <a href="#automation">${svg('calendar',18)} Autopilot</a>
  <a href="#protection">${svg('shield',18)} Shield</a>
  <a href="#events">${svg('pulse',18)} Activity</a>
  </div>
  <div class="cmNavLabel">Tools</div>
  <a href="#channelTools">${svg('sliders',18)} Channel tools</a>
  <a href="/watch" target="_blank" rel="noopener">${svg('monitor',18)} TV guide ${svg('external',14)}</a>
  <button id="cmPairPhone">${svg('phone',18)} Pair phone</button>
  <a href="/remote" target="_blank" rel="noopener">${svg('target',18)} Remote ${svg('external',14)}</a>
  <div class="cmNavFoot">
   <a href="/docs">${svg('book',18)} Documentation</a>
  </div>
 </nav>
 <a href="#room" id="cmBack" hidden>${svg('right',15)} <span>Back to control room</span></a>
 <div id="room" class="cmHeading">
  <div><h1 tabindex="-1">Control room</h1><span id="cmAir">Connecting</span></div>
  <div class="cmTransport">
   <button id="cmRetry" hidden>Retry connection</button>
   <button id="cmSampleBtn" hidden>${svg('play',16)} Play sample video</button>
   <button id="cmLocalTestBtn" hidden>${svg('play',16)} Test privately</button>
   <button id="cmGoLiveBtn" class="primary" hidden>${svg('signal',17)} Review stream</button>
   <button id="cmStopBtn" hidden>Stop stream</button>
   <button id="cmAdd" class="primary" disabled>${svg('plus',18)} Add video</button>
  </div>
 </div>
 <p id="cmNotice" class="cmStatus" role="status"></p>
 <div class="cmGrid cmUnavailable">
  <div class="cmColumn">
   <section class="cmCard cmMonitor" aria-label="Channel preview">
    <video id="cmFirstPlayer" aria-label="Private file preview" controls playsinline muted loop hidden></video>
    <button id="cmScreen" disabled>
     ${window.Ico.landscape()}
     <video muted playsinline preload="metadata" id="cmFrame" hidden></video>
     <span id="cmScreenLabel">Channel preview</span>
     <span id="cmPlay">${svg('play',26)}<span id="cmFirstDemo">Play sample video</span></span>
     <span id="cmTime" hidden></span>
     <progress id="cmProgress" aria-label="Playback progress" hidden></progress>
    </button>
    <div class="cmCaption" role="status"><h2 id="cmLiveHeadline">Connecting to your channel</h2><p class="cmSub" id="cmLiveSub">Checking server status…</p></div>
    <div id="cmDemoSaved" hidden>
     <strong>Your saved playlist</strong>
     <p class="cmSub" id="cmDemoSummary"></p>
     <button id="cmDemoResume">${svg('play',16)} Continue private preview</button>
    </div>
   </section>
   <section class="cmCard" id="playlist" tabindex="-1">
    <div class="cmTitle"><h2>Playlist <span id="cmCount"></span></h2>
     <button id="cmMoreMedia" class="cmQuiet" hidden>${svg('plus',16)} Add video</button>
    </div>
    <div class="cmRow cmStats" id="cmStats" hidden>${svg('loop',16)}<span id="cmTotal"></span><span id="cmRotation"></span></div>
    <div class="cmDrop" id="cmDrop">
     <span class="cmUploadIcon">${svg('upload',22)}</span>
     <strong>Add your first video<span class="cmDragHint"> or drop it here</span></strong>
     <span><button id="cmChoose">Choose a file</button> or <button data-add="twitch">import from Twitch</button></span>
    </div>
    <input type="file" id="cmFile" accept="video/*" hidden>
    <div id="cmFilterWrap" hidden>${svg('search',17)}<input id="cmFilter" type="search" placeholder="Search playlist" aria-label="Search playlist"></div>
    <div id="cmClips" class="cmClips"></div>
    <p class="cmSub" id="cmNoResults" hidden>No recordings match your search.</p>
    <div id="cmTransfer" hidden><span id="cmTransferText"></span><button data-add="twitch">Import details</button></div>
    <p class="cmStatus" id="cmMediaMsg" role="status"></p>
    <p class="cmSub" id="cmDraft" hidden>Playlist changes are saved for the next start. <a href="#library">Review in Studio</a></p>
    <button id="cmBumper" hidden>${svg('plus',15)} Generate “Up Next” bumper</button>
   </section>
  </div>
  <div class="cmColumn">
   <section id="cmWelcome" class="cmCard" aria-labelledby="cmWelcomeTitle" hidden>
    <div class="cmIntro">
     <span class="cmPrivate">${svg('lock',15)} Private playback</span>
     <h2 id="cmWelcomeTitle">Try your own recording</h2>
     <p>We’ll save a copy and play it here. Your original stays put. Nothing goes live.</p>
    </div>
    <div class="cmPick">
     <input id="cmFirstFile" type="file" accept="video/*,.mp4" hidden>
     <button id="cmFirstPick" class="primary">${svg('upload',18)} Choose &amp; play privately</button>
     <small><span class="cmDragHint">Or drop a video here · </span>MP4 up to 10 GB</small>
     <button hidden id="cmOpenDemo">${svg('playlist',18)} Open saved project</button>
     <input id="cmDemoFile" type="file" accept=".247demo" aria-label="Open a saved project" hidden>
    </div>
    <p id="cmFirstStatus" role="status"></p>
   </section>
   <button class="cmQuiet" id="cmSkip">Skip to control room ${svg('right',15)}</button>
   <section class="cmCard cmSetup">
    <div class="cmTitle"><h2 id="cmSetupTitle">Stream setup</h2><span id="cmSetupCount">${svg('progress',18)}<span></span></span></div>
    <div id="cmSteps">
     <button id="cmStepVideo"><b>1</b><span><strong>Add a video</strong><small>Start your looping playlist</small></span>${svg('right',16)}</button>
     <button id="cmStepOutput"><b>2</b><span><strong>Connect a destination</strong><small>Choose where to stream</small></span>${svg('right',16)}</button>
     <button id="cmStepReview"><b>3</b><span><strong>Review &amp; go live</strong><small>Confirm before sending video</small></span>${svg('right',16)}</button>
    </div>
    <div id="cmSession" hidden>
     <dl><div><dt>Source</dt><dd id="cmProgram"></dd></div><div><dt>Next recording</dt><dd id="cmNext"></dd></div><div><dt>Autopilot</dt><dd id="cmAuto"></dd></div></dl>
     <a href="#events">View activity ${svg('right',15)}</a>
    </div>
   </section>
   <section class="cmCard" id="destinations" tabindex="-1">
    <div class="cmTitle"><h2 id="cmOutTitle">Destinations</h2><span id="cmOutCount"></span></div>
    <p class="cmSub" id="cmOutHint" hidden></p>
    <div id="cmOutputs"></div>
    <div id="cmOutputHealth" hidden></div>
    <div id="cmConnectors">
     <button data-service="twitch"><svg viewBox="0 0 24 24" fill="none"><path fill="#9146FF" d="M4.2 2L2 5.7v14.1h5.1V23l3.2-3.2h4.1L22 12.2V2H4.2z"/><path fill="#fff" d="M6.4 4.1h13.5v7.1l-3.4 3.4h-4.9l-2.9 2.9v-2.9H6.4V4.1z"/><path fill="#9146FF" d="M11.7 7.2h1.8v4.8h-1.8zm4.5 0H18v4.8h-1.8z"/></svg> Twitch <span>${svg('plus',16)} Connect</span></button>
     <button data-service="youtube"><svg viewBox="0 0 24 24" fill="none"><rect y="4" width="24" height="16" rx="4.5" fill="#FF0935"/><path fill="#fff" d="M9.8 8.3v7.4l6.5-3.7-6.5-3.7z"/></svg> YouTube <span>${svg('plus',16)} Connect</span></button>
     <a id="cmMonitorSetup" href="#custom">${svg('signal',20)} Custom RTMP / SRT ${svg('right',16)}</a>
    </div>
    <p class="cmStatus" id="cmOutMsg" role="status"></p>
   </section>
  </div>
 </div>
 <dialog id="cmImportDemo" aria-labelledby="cmDemoHeading">
  <div class="demoKicker">${svg('playlist',18)} Private preview</div>
  <h2 id="cmDemoHeading" tabindex="-1" autofocus>Continue your preview</h2>
  <div id="cmDemoMeta"></div>
  <ol id="cmDemoClips"></ol>
  <div id="cmDemoDetails"></div>
  <div class="demoPrivacy">${svg('lock',17)}<div>Only add videos you recognize. Copies stay on this computer. Nothing goes live.<small id="cmDemoSource"></small></div></div>
  <p id="cmDemoStatus" role="status"></p>
  <div class="demoFooter">
   <button id="cmDemoCancel">Cancel</button>
   <button class="primary" id="cmDemoAccept" disabled>${svg('plus',17)} Add to my playlist</button>
  </div>
 </dialog>
 <dialog id="cmDemoWatch" aria-labelledby="cmDemoPlaying">
  <button class="close icon" aria-label="Close" data-dismiss>${svg('close',18)}</button>
  <h2 id="cmDemoPlaying">Private preview</h2>
  <video id="cmDemoVideo" muted playsinline controls aria-label="Restored private preview"></video>
  <p class="cmSub" id="cmDemoNow"></p>
 </dialog>
 <dialog id="cmAddDialog" aria-labelledby="cmAddLabel">
  <button class="close icon" aria-label="Close" data-dismiss>${svg('close',18)}</button>
  <h2 id="cmAddLabel">Add video</h2>
  <div class="cmSources">
   <button data-add="file" aria-pressed="true">${svg('upload',15)} Upload</button>
   <button data-add="twitch" aria-pressed="false">Twitch VOD</button>
   <button id="cmLibraryTab" data-add="library" aria-pressed="false">Library</button>
  </div>
  <div id="cmFiles" data-source="file">
   <button class="cmDrop" id="cmFilePick">${svg('upload',26)} <span>Choose a video<span class="cmDragHint"> or drop it here</span></span></button>
   <p class="cmSub">Up to 10 GB with automatic format matching. Your original stays untouched.</p>
   <a id="cmLargeUpload" href="#pickFile">Use Studio for resumable uploads up to 100 GB</a>
  </div>
  <div data-source="twitch" hidden><details id="cmArchiveBrowser" hidden>
    <summary>Browse Twitch archives</summary>
    <form class="cmRow" id="cmBrowseForm">
     <input id="cmLogin" aria-label="Twitch channel login" placeholder="Twitch channel login" maxlength="26" required>
     <button type="submit">Find VODs</button>
    </form>
    <p id="cmBrowseStatus" class="cmSub" role="status"></p>
    <div id="cmArchives" class="cmClips"></div>
   </details>
   <form id="cmTwitchForm" class="cmRow">
    <label class="cmField">Twitch replay URL<input type="url" id="cmTwitchUrl" placeholder="Twitch replay URL" required></label>
    <button type="submit" id="cmTwitchSubmit">Import VOD</button>
   </form>
   <small class="cmSub">Use a completed public replay you can broadcast, up to 1080p H.264/AAC. <span id="cmBudget">Up to 100 GB each.</span></small>
   <div class="cmRow">
    <span id="cmTwitchStatus" class="cmStatus" role="status"></span>
    <button type="button" class="small" id="cmCancelImport" hidden>Cancel download</button>
    <button type="button" class="small" id="cmReviewImport" hidden>Review VOD</button>
   </div></div>
  <div data-source="library" hidden><div id="cmLibBox" hidden>
    <div class="cmRow"><strong style="font-size:13px">Mounted local library</strong><button type="button" id="cmScanLib" class="small">Scan folder</button></div>
    <div id="cmLibFiles" class="cmClips" style="margin-top:8px"></div>
   </div></div>
  <p id="cmUploadStatus" role="status"></p>
 </dialog>
 <dialog id="cmConnectDialog" aria-labelledby="cmConnectLabel">
  <button class="close icon" aria-label="Close" data-dismiss>${svg('close',18)}</button>
  <h2 id="cmConnectLabel">Connect a destination</h2>
  <div class="cmPlatGrid" id="cmPlatforms">
     <form class="cmPlat" data-preset-form="twitch">
      <div class="cmPlatHead"><svg viewBox="0 0 24 24" fill="none"><path fill="#9146FF" d="M4.2 2L2 5.7v14.1h5.1V23l3.2-3.2h4.1L22 12.2V2H4.2z"/><path fill="#fff" d="M6.4 4.1h13.5v7.1l-3.4 3.4h-4.9l-2.9 2.9v-2.9H6.4V4.1z"/><path fill="#9146FF" d="M11.7 7.2h1.8v4.8h-1.8zm4.5 0H18v4.8h-1.8z"/></svg>Twitch</div>
      <label class="cmField">Twitch stream key<input type="password" autocomplete="off" placeholder="Paste your key" required></label>
      <button type="submit">Connect Twitch</button>
     </form>
     <form class="cmPlat" data-preset-form="youtube">
      <div class="cmPlatHead"><svg viewBox="0 0 24 24" fill="none"><rect y="4" width="24" height="16" rx="4.5" fill="#FF0935"/><path fill="#fff" d="M9.8 8.3v7.4l6.5-3.7-6.5-3.7z"/></svg>YouTube</div>
      <label class="cmField">YouTube stream key<input type="password" autocomplete="off" placeholder="Paste your key" required></label>
      <button type="submit">Connect YouTube</button>
     </form>
    </div>
  <p class="cmSub" id="cmKeyHelp"></p>
  <p class="cmSub">Your key stays on this server. Saving a destination does not start a stream.</p>
  <p id="cmConnectStatus" role="alert"></p>
 </dialog>
 <dialog id="cmActions" aria-labelledby="cmActionsTitle">
  <button class="close icon" aria-label="Close" data-dismiss>${svg('close',18)}</button><h2 id="cmActionsTitle">Recording</h2><p id="cmFileInfo" class="cmSub"></p>
  <div id="cmActionList"></div>
 </dialog>
 <section id="archive" aria-label="Archive tools"></section>
 <section id="channelTools" tabindex="-1"><h2>Channel tools</h2><div class="cmTools">
<details class="cmTool"><summary>${svg('sliders',20)}<span>Channel profile<small>Public links, chat accounts and affiliate tags</small></span></summary><div class="cmPanel">    <form id="cmSettingsForm" style="display:grid;gap:10px">
     <div class="cmRow">
      <label class="cmField">Channel name<input id="cmName" maxlength="60" placeholder="Channel name (e.g. After Hours)"></label>
      <label class="cmField">Public channel link<input id="cmMainUrl" type="url" maxlength="160" placeholder="https://twitch.tv/you"></label>
     </div>
     <small class="cmSub">Your public channel link appears on /watch and the OBS overlay. Leave it blank to hide it.</small>
     <div class="cmRow">
      <label class="cmField">Twitch chat login<input id="cmChatLogin" maxlength="25" placeholder="Twitch chat (!vote, !rate 1-5)"></label>
      <label class="cmField">Kick chatroom or slug<input id="cmKickLogin" maxlength="36" placeholder="Kick slug or chatroom ID"></label>
     </div>
     <div class="cmRow">
      <label class="cmField">YouTube video or live chat ID<input id="cmYtChatId" maxlength="140" placeholder="YouTube Video ID or Live Chat ID"></label>
      <label class="cmField">Amazon US affiliate tag<input id="cmAmazonTag" maxlength="40" placeholder="Amazon US tag (e.g. mychannel-20)"></label>
     </div>
     <div class="cmRow">
      <label class="cmField">Regional Amazon tags<input id="cmAmazonGeo" maxlength="180" placeholder="Geo Amazon tags (e.g. UK=tag-21, DE=tag-21, CA=tag-20)"></label>
      <label class="cmField">UTM source<input id="cmUtmSource" maxlength="32" placeholder="UTM source (e.g. 247ctrl)" style="max-width:160px"></label>
      <button type="submit">Save channel</button>
     </div>
    </form>
    <p class="cmStatus" id="cmSettingsStatus" role="status"></p>
    <p class="cmStatus" id="cmChatHubStatus" role="status"></p>
</div></details>
<details class="cmTool"><summary>${svg('message',20)}<span>Viewer votes &amp; OBS overlays<small>Open a poll or copy a browser source for OBS</small></span></summary><div class="cmPanel">    <div class="cmRow">
     <button type="button" id="cmStartPoll">Open viewer vote</button>
     <button type="button" id="cmApplyPoll" hidden>Apply vote winner</button>
     <button type="button" id="cmClosePoll" hidden>Close vote</button>
    </div>
    <p class="cmStatus" id="cmPollTally" role="status" hidden></p>
    <p class="cmStatus" id="cmPollStatus" role="status"></p>
    <div class="cmLinks">
     <a class="button" href="/watch" target="_blank">Live TV Guide &amp; EPG ↗</a>
     <select id="cmObsPreset" aria-label="OBS Overlay safe-zone preset">
      <option value="overlay=1&safe=twitch">OBS: Twitch Safe</option>
      <option value="overlay=1&safe=youtube">OBS: YouTube Safe</option>
      <option value="overlay=1&safe=both&scale=1.25&cc=1">OBS: Dual 4K + CC</option>
      <option value="overlay=1">OBS: Standard</option>
     </select>
     <button type="button" id="cmCopyOverlay" title="Safe-zone presets clear Twitch hover bars and YouTube seek bars">Copy OBS URL</button>
    </div>
    <p class="cmStatus" id="cmOverlayStatus" role="status"></p>
</div></details>
<details class="cmTool"><summary>${svg('calendar',20)}<span>Schedule &amp; TV guide<small>See the next 24 hours and export your guide</small></span></summary><div class="cmPanel">  <div class="cmEpgRow" id="cmEpgBlocks"></div>
<div class="cmLinks">     <a class="button" href="/epg.xml" target="_blank">XMLTV feed ↗</a>
     <a class="button" href="/api/manifest" download="channel.247.json">Export manifest ↓</a>
</div></div></details>
<details class="cmTool"><summary>${svg('megaphone',20)}<span>Sponsors<small>Manage messages and set rotation timing</small></span></summary><div class="cmPanel">
   <p class="cmSub">Sponsor messages appear on the TV guide and OBS overlay. Add a slot below to show one manually or set up a rotation.</p>
   <form id="cmTiming">
    <label class="cmRotate"><input type="checkbox" id="cmRotEnabled">Show messages automatically</label>
    <label class="cmField">Interval (minutes)<input id="cmRotMin" type="number" min="1" max="60" value="10" required></label>
    <label class="cmField">Duration (seconds)<input id="cmRotSec" type="number" min="10" max="180" value="30" required></label>
    <button type="submit" id="cmRotSave" class="small">Save timing</button>
   </form>
   <p class="cmStatus" id="cmTimingStatus" role="status"></p>
   <div class="cmRow">
    <button type="button" id="cmRotFire" class="small">Show next now</button>
    <a class="button small" href="/api/sponsors/report.csv" download="247-brand-report.csv">${svg('download',13)} Brand CSV</a>
   </div>
  <form id="cmRotForm" class="cmRow">
   <label class="cmField">Brand<input id="cmSpBrand" maxlength="60"></label>
   <label class="cmField">Offer or product title<input id="cmSpTitle" required maxlength="80"></label>
   <label class="cmField">Price<input id="cmSpPrice" maxlength="24"></label>
   <label class="cmField">Promo code<input id="cmSpCode" maxlength="32"></label>
   <label class="cmField">Sponsor URL<input id="cmSpUrl" type="url" maxlength="240" placeholder="https://"></label>
   <button type="submit" class="primary">Add slot</button>
  </form>
  <p class="cmStatus" id="cmRotMsg" role="status"></p>
  <div id="cmRotList" class="cmClips" style="margin-top:10px"></div>
</div></details>

 </div>
 </section>
 <button id="cmMenu" aria-controls="cmNav" aria-expanded="false" aria-label="Workspace navigation">${svg('bars',20)}</button>
 <button id="cmJump" aria-label="Search workspace" aria-haspopup="dialog">${svg('search',17)}<span>Search workspace</span><kbd>Ctrl K</kbd></button>
 <dialog id="cmPalette" aria-label="Search workspace">
  <div class="cmSearchRow">
   <label for="cmQuery">${svg('search',20)}<span>Search workspace</span></label>
   <input type="search" id="cmQuery" placeholder="Find a tool or view…" autocomplete="off" autofocus>
   <button id="cmDismiss" aria-label="Close search">Esc</button>
  </div>
  <div id="cmResults"></div>
  <p id="cmNoMatch" role="status" hidden>No matching tools. Try “playlist” or “studio”.</p>
 </dialog>
 <div id="cmBar">
  <span id="cmServer">Connecting</span>
  <button id="cmDaylightBtn" aria-pressed="false" title="Daylight mode" aria-label="Daylight mode">${svg('sun',18)}</button>
  <button id="cmShortcutsBtn" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">${svg('keyboard',19)}</button>
  <button id="cmFeedbackBtn" title="Feedback and support" aria-label="Feedback and support">${svg('message',18)}</button>
 </div>
 <dialog id="cmFeedbackDialog" aria-labelledby="cmFbTitle" style="width:min(540px,94vw);padding-bottom:28px">
  <button class="close icon" type="button" id="cmFbClose" aria-label="Close">×</button>
  <h2 id="cmFbTitle">Feedback and support</h2>
  <p class="cmSub">Your notes stay on this server. To reach the team, open an issue on GitHub. Leave out stream keys, passwords and private filenames.</p>
  <details id="cmSharing" hidden>
   <summary><span>Help improve 247ctrl <small id="cmShareState" class="cmSub">Optional</small></span></summary>
   <p class="cmSub">Choose what this library automatically sends to the 247ctrl team. Both options start off. Turning one off clears its unsent reports.</p>
   <label><input type="checkbox" id="cmShareCrashes" disabled><span>Share future crash summaries<small class="cmSub">The latest failure per component, including error category, mode and app code location. Sent while running or after a restart.</small></span></label>
   <label><input type="checkbox" id="cmShareUsage" disabled><span>Share daily feature counts<small class="cmSub">How often preview, streaming, uploads, search, transcription and scheduling commands succeed or fail.</small></span></label>
   <p class="cmSub">Reports include app version and operating system. No logs, account details, device IDs, videos or search terms. Cloudflare processes your IP to limit requests. The team keeps totals for 30 days. <a href="https://get247ctrl.com/privacy" target="_blank" rel="noreferrer">Privacy notice</a></p>
   <p class="cmSub" id="cmShareStatus" role="status"></p>
   <details id="cmShareReview"><summary>Review pending reports</summary><pre id="cmShareText" tabindex="0"></pre></details>
  </details>
  <form id="cmFbForm" style="display:grid;gap:10px;margin-top:12px">
   <div class="cmRow">
    <label>Topic<select id="cmFbKind">
     <option value="Bug">Bug / Crash Report</option>
     <option value="Idea">Feature Request</option>
     <option value="Feedback">General Feedback</option>
     <option value="Sponsorship">Sponsorship</option>
    </select></label>
    <label>Contact email · optional<input id="cmFbEmail" type="email" maxlength="254"></label>
   </div>
   <label>Message<textarea id="cmFbMsg" required minlength="8" maxlength="1500" rows="3" placeholder="What happened? What did you expect?"></textarea></label>
   <label style="display:inline-flex;align-items:center;gap:8px;font-size:13px;color:#c9c5dc;cursor:pointer">
    <input type="checkbox" id="cmFbAttach" style="flex:none;min-width:0;width:16px;height:16px;margin:0;accent-color:#b398ff">Include a diagnostic summary in my local note
   </label>
   <details id="cmReportReview"><summary>Review crash report</summary>
    <p class="cmSub">Recent crashes, app version and playback counters stay here. Review before sharing. GitHub issues are public.</p>
    <pre id="cmReportText" tabindex="0" style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:200px;overflow:auto"></pre>
    <button type="button" id="cmCopyCrash" disabled class="small">${svg('copy',12)} Copy reviewed report</button>
   </details>
   <div class="cmRow" style="justify-content:space-between">
    <button type="submit" class="primary">Save report locally</button>
    <div class="cmRow">
     <a class="button small" href="https://github.com/itsanderz/247ctrl/issues/new?template=crash.yml" target="_blank" rel="noopener">Open GitHub issue ↗</a>
    </div>
   </div>
  </form>
  <p class="cmStatus" id="cmFbStatus" role="status" style="margin-top:8px"></p>
  <div class="cmLinks" style="margin-top:10px">
   <a class="button small" href="/community" target="_blank">Update Logs &amp; Known Bugs ↗</a>
   <a class="button small" href="/openapi.json" target="_blank">OpenAPI 3.1 ↗</a>
   <a class="button small" href="/llms.txt" target="_blank">llms.txt ↗</a>
  </div>
 </dialog>

 <dialog id="cmShortcutsDialog" aria-labelledby="cmShortTitle" style="width:min(440px,92vw)">
  <button class="close icon" type="button" id="cmShortClose" aria-label="Close">×</button>
  <h2 id="cmShortTitle">Keyboard shortcuts</h2>
  <div class="cmCueList" style="margin-top:10px">
   <div class="cmClip"><div><strong>Search workspace</strong></div><kbd id="cmJumpKey">Ctrl K</kbd></div>
   <div class="cmClip"><div><strong>Switch workspace</strong></div><kbd>C</kbd></div>
   <div class="cmClip"><div><strong>Pair a phone</strong></div><kbd>P</kbd></div>
   <div class="cmClip"><div><strong>Open TV guide</strong></div><kbd>W</kbd></div>
   <div class="cmClip"><div><strong>Show shortcuts</strong></div><kbd>?</kbd></div>
  </div>
 </dialog>


 <dialog id="cmPairDialog" aria-labelledby="cmPairTitle" style="width:min(540px,94vw)">
  <button class="close icon" type="button" id="cmPairClose" aria-label="Close">×</button>
  <h2 id="cmPairTitle">Pair your phone</h2>
  <p class="cmSub" id="cmPairHint" role="status"></p>
  <div class="cmRow" id="cmTopoRow" style="margin-top:10px"></div>
  <div style="text-align:center"><div class="cmQrBox" id="cmPairQr"></div></div>
  <div class="cmCode" id="cmPairCode"></div>
  <label class="cmApproval">
   <input type="checkbox" id="cmReqApproval" style="flex:none;min-width:0;width:16px;height:16px;margin:0;accent-color:#b398ff">
   <span>Ask for my approval before a new phone connects</span>
  </label>
  <div id="cmPendingBox" hidden style="margin-top:12px"><strong>Waiting for approval</strong><div id="cmPendingList" class="cmCueList"></div></div>
  <div id="cmDevicesBox" hidden style="margin-top:12px"><strong>Paired devices</strong><div id="cmDevicesList" class="cmCueList"></div></div>
  <div class="cmRow" style="justify-content:space-between;margin-top:16px">
   <a class="button primary" href="/remote" target="_blank">Open Remote here ↗</a>
   <button type="button" id="cmRevokePhones">Revoke all</button>
  </div>
 </dialog>

 <dialog id="cmScanDialog" aria-labelledby="cmScanTitle">
  <button class="close icon" type="button" id="cmScanClose" aria-label="Close scan">×</button>
  <div class="eyebrow">Recording review</div>
  <h2 id="cmScanTitle">Check for breaks</h2>
  <p class="cmSub" id="cmScanStatus" role="status"></p>
  <div id="cmScanReport" hidden>
   <video id="cmScanVideo" preload="metadata" controls playsinline aria-label="Preview original recording"></video>
   <p class="cmSub" id="cmScanRange" role="status"></p>
   <h3>Possible breaks</h3>
   <div class="cmScanList" id="cmBreaks"></div>
   <h3>Sections you could keep</h3>
   <p class="cmSub">Review one section at a time. Check the exact cut before adding a copy to the playlist. Your original stays intact.</p>
   <div class="cmScanList" id="cmKeeps"></div>
   <button type="button" id="cmManualTrim">Choose my own range</button>
  </div>
  <button type="button" id="cmScanDone">Cancel scan</button>
 </dialog>

 <dialog id="cmEnhanceDialog" aria-labelledby="cmEnhTitle" style="width:min(640px,94vw)">
  <button class="close icon" type="button" id="cmEnhClose" aria-label="Close">×</button>
  <div class="eyebrow">Edit episode</div>
  <h2 id="cmEnhTitle">Recording details</h2>
  <form id="cmAirForm" class="cmRow">
   <label>Original air date · optional<input id="cmAirDate" type="date" min="1000-01-01"></label>
   <button type="submit">Save date</button>
  </form>
  <p class="cmSub" id="cmAirMsg" role="status"></p>
  <div class="cmRow" id="cmCaptions">
   <span id="cmCcStatus" class="cmSub"></span>
   <button type="button" id="cmCaptionPick">Upload captions</button>
   <input type="file" id="cmCcFile" accept=".vtt,.srt,text/vtt,text/plain" hidden>
  </div>
  <details id="cmCueDetails"><summary>Add a timed cue</summary>
  <p class="cmSub">Show a product, chapter or message on the TV guide and OBS overlay during this recording.</p>
  <form id="cmCueForm">
   <div class="cmRow">
    <label>Type<select id="cmCueType">
     <option value="product">Product</option>
     <option value="chapter">Chapter</option>
     <option value="callout">Callout</option>
    </select></label>
    <label>Start (sec)<input id="cmCueAt" type="number" min="0" step="1" value="0" required></label>
    <label>Duration (sec)<input id="cmCueDur" type="number" min="5" max="300" step="1" value="60" required></label>
   </div>
   <label>Title<input id="cmCueTitle" required maxlength="80"></label>
   <label>Note · optional<input id="cmCueNote" maxlength="160"></label>
   <label>Link · optional<input id="cmCueUrl" type="url" maxlength="240" placeholder="https://"></label>
   <div id="cmProduct">
    <div class="cmRow">
     <label>Price<input id="cmCuePrice" maxlength="24"></label>
     <label>Promo code<input id="cmCueCode" maxlength="32"></label>
    </div>
    <p class="cmSub">Select the product in the frame or use the arrow keys to position the marker.</p>
    <button type="button" id="cmStageBox" aria-label="Place product marker">
     <video id="cmStageVideo" muted playsinline></video>
     <i id="cmStagePin"></i><span id="cmStageCoord" role="status"></span>
    </button>
    <label>Object to track · optional<input id="cmCueConcept" maxlength="60" placeholder="Studio microphone"></label>
   </div>
   <div class="cmRow">
    <label class="cmAffiliate"><input type="checkbox" id="cmCueIsAff">Paid affiliate link</label>
    <button type="button" id="cmCopyChatSnippet" class="small" hidden>${svg('copy',12)} Copy chat message</button>
   </div>
   <div id="cmAffBox" hidden></div>
   <button type="submit" class="primary" id="cmSaveCue">Save cue</button>
  </form>
  </details>
  <p class="cmStatus" id="cmCueMsg" role="status"></p>
  <div class="cmCueList" id="cmCueList"></div>
 </dialog>
 <div id="receipt" hidden>
  <span id="receiptIcon"></span><span id="receiptText" role="status" aria-atomic="true"></span>
  <button type="button" aria-label="Dismiss message">${svg('close',16)}</button>
 </div>
 <div class="cmUndoToast" id="cmUndoToast" hidden role="status" aria-live="polite" aria-atomic="true">
  <span id="cmUndoText"></span>
  <button type="button" id="cmUndoAction">${svg('undo',13)} Undo</button>
 </div>`

 const $=id=>document.getElementById(id)
 // HTTPS dashboards have a private PUBLIC_ORIGIN. They don't serve the
 // marketing site, local feedback endpoint or documentation bundle.
 const guide=host.querySelector('a[href="/docs"]')
 if(location.protocol==='https:'){
  const docs='https://github.com/itsanderz/247ctrl/blob/main/'
  guide.href=docs+'docs/guide.md'
  guide.target='_blank'
  guide.rel='noreferrer'
  const support=$('cmFeedbackDialog')
  support.querySelector('.cmSub').textContent='Review diagnostics before sharing. Leave out stream keys, passwords and private filenames from GitHub issues.'
  $('cmFbForm').replaceWith($('cmCopyCrash').parentElement)
  const issues=support.querySelector('a[href="/community"]')
  issues.href=docs+'docs/KNOWN_ISSUES.md'
  issues.textContent='Known issues ↗'
  support.querySelector('a[href="/openapi.json"]').href=docs+'openapi.json'
  support.querySelector('a[href="/llms.txt"]').remove()
  support.querySelectorAll('a').forEach(a=>a.rel='noreferrer')
 }
 const roomLinks=host.querySelectorAll('#cmNav a[href^="#"]')
 const header=document.querySelector('body>header .wrap')
 const bar=$('cmBar')
 const nav=$('cmNav'),menu=$('cmMenu')
 const compact=matchMedia('(max-width:990px)')
 // Animate only the selection background. Text and hit targets stay in place.
 let selectedLink
 const moveSelection=()=>{
  const link=nav.querySelector(document.body.classList.contains('channelMode')?'#channelNav [aria-current]':'#studioNav [aria-current]')
  if(!link||link===selectedLink)return
  if(selectedLink?.offsetHeight&&link.offsetHeight&&!compact.matches&&matchMedia('(prefers-reduced-motion:no-preference)').matches){
   const offset=selectedLink.getBoundingClientRect().top-link.getBoundingClientRect().top
   if(offset)link.animate?.([{transform:'translateY('+offset+'px)'},{transform:'none'}],
    {pseudoElement:'::before',duration:250,easing:'cubic-bezier(.2,.75,.24,1)'})
  }
  selectedLink=link
 }
 new MutationObserver(moveSelection).observe(nav,{subtree:true,attributes:true,attributeFilter:['aria-current']})
 nav.prepend(switcher,$('studioNav'))
 nav.querySelector('.cmNavFoot').prepend($('help247'))
 document.querySelector('body>header').after(nav)
 const scrim=document.createElement('div')
 scrim.id='cmScrim'
 nav.after(scrim)
 const main=$('dashMain')
 if(location.protocol!=='https:'){
  for(const link of header.querySelectorAll('.tag,a[href="/source"]')){
   link.prepend(ico(link.matches('.tag')?'sliders':'download',18))
   nav.querySelector('.cmNavFoot').append(link)
  }
 }
 // Shared shortcuts can open these dialogs from Studio, where the Channel
 // workspace is hidden. Keep the modal and backdrop in the same visible tree.
 document.body.append($('cmPairDialog'),$('cmShortcutsDialog'),$('cmFeedbackDialog'),$('cmPalette'))
 header.prepend($('cmMenu'))
 header.querySelector('.brand').after($('cmJump'))
 header.append(bar)
 const receipt=$('receipt')
 document.body.append(receipt)
 let receiptTimer
 function dismissReceipt(){
  clearTimeout(receiptTimer)
  receipt.hidden=true
  $('receiptText').textContent=''
 }
 receipt.querySelector('button').onclick=dismissReceipt
 function notify(message,tone='success'){
  if(!message||!$('cmUndoToast').hidden||document.querySelector('dialog[open]'))return
  clearTimeout(receiptTimer)
  receipt.hidden=false
  receipt.dataset.tone=tone
  $('receiptIcon').replaceChildren(ico(tone==='error'?'alert':tone==='info'?'pulse':'check',18))
  $('receiptText').textContent=message
  receiptTimer=setTimeout(dismissReceipt,tone==='error'?8500:4000)
 }
 window.dashboardNotice=notify
 // Keep a native progress indicator in the active form, even under a modal.
 const meter=document.createElement('progress')
 meter.id='uploadMeter'
 meter.max=100
 meter.setAttribute('aria-label','Video upload')
 window.uploadMeterState=(status,percent)=>{
  if(status.previousElementSibling!==meter)status.before(meter)
  if(percent==null)meter.removeAttribute('value')
  else meter.value=percent
 }
 window.clearUploadMeter=()=>meter.remove()
 // Navigation only. A shortcut must never start a stream, approve a device or send media.
 const palette=$('cmPalette'),query=$('cmQuery'),results=$('cmResults')
 const channelCommands=[
  ['room','Control room','#room'],['archive','Archive','#archive'],['playlist','Playlist','#playlist'],
  ['signal','Destinations','#destinations'],['calendar','Autopilot','#automation'],
  ['shield','Shield','#protection'],['pulse','Activity','#events'],['sliders','Channel tools','#channelTools'],
 ]
 const studioCommands=[
  ['stack','Studio overview','#canvas'],['playlist','Studio playlist','#library'],
  ['signal','Studio destinations','#routes'],['calendar','Studio Autopilot','#pilot'],
  ['shield','Studio Shield','#shield'],['pulse','Studio Activity','#history']
 ]
 const globalCommands=[
  ['keyboard','Keyboard shortcuts',()=>$('cmShortcutsDialog').showModal()],
  ['sun','Switch appearance',()=>$('cmDaylightBtn').click()],['book','Documentation',()=>guide.click()],
  ['message','Feedback',()=>$('cmFeedbackBtn').click()]
 ]
 function searchWorkspace(){
  const commands=document.body.classList.contains('channelMode')?
   channelCommands.concat(studioCommands,globalCommands):studioCommands.concat(channelCommands,globalCommands)
  const matches=commands.filter(([,title])=>title.toLowerCase().includes(query.value.trim().toLowerCase()))
  results.replaceChildren(...matches.map(([icon,title,path])=>{
   const item=document.createElement('button')
   item.append(ico(icon,18),document.createTextNode(title),ico('right',16))
   item.onclick=()=>{
    palette.close()
    if(typeof path==='function')path()
    else if(location.hash===path)route()
    else location.href=path
   }
   return item
  }))
  results.scrollTop=0
  $('cmNoMatch').hidden=matches.length>0
 }
 if(/Mac|iPhone|iPad/.test(navigator.platform))$('cmJump').querySelector('kbd').textContent='⌘ K'
 $('cmJumpKey').textContent=$('cmJump').querySelector('kbd').textContent
 $('cmJump').onclick=()=>{
  closeMenu()
  query.value=''
  searchWorkspace()
  palette.showModal()
  query.focus()
 }
 $('cmDismiss').onclick=()=>palette.close()
 query.oninput=searchWorkspace
 palette.addEventListener('keydown',e=>{
  if(e.isComposing)return
  if(e.key==='Enter'&&e.target===query){e.preventDefault();results.firstElementChild?.click()}
  if(!['ArrowDown','ArrowUp'].includes(e.key))return
  e.preventDefault()
  const items=[query,...results.children],step=e.key==='ArrowDown'?1:-1
  items[(items.indexOf(e.target)+step+items.length)%items.length].focus()
 })
 function closeMenu(){
  document.body.classList.remove('menuOpen')
  main.inert=false
  menu.setAttribute('aria-expanded',String(!compact.matches&&!document.body.classList.contains('railHidden')))
 }
 compact.addEventListener('change',closeMenu)
 closeMenu()
 menu.onclick=()=>{
  if(!compact.matches){
   document.body.classList.toggle('railHidden')
   closeMenu()
  }else if(document.body.classList.contains('menuOpen'))closeMenu()
  else{
   document.body.classList.add('menuOpen')
   menu.setAttribute('aria-expanded','true')
   main.inert=true
   nav.querySelector('[aria-pressed=true]').focus()
  }
 }
 nav.addEventListener('click',e=>{
  if(!e.target.closest('button,a'))return
  closeMenu()
  if(e.target.closest('#channelNav a')?.hash===location.hash)route()
 })
 document.addEventListener('focusin',e=>{
  if(document.body.classList.contains('menuOpen')&&!e.target.closest('#cmMenu,#cmNav'))closeMenu()
 })
 document.addEventListener('click',e=>{
  if(document.body.classList.contains('menuOpen')&&!e.target.closest('#cmMenu,#cmNav'))closeMenu()
 })
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&document.body.classList.contains('menuOpen')){closeMenu();$('cmMenu').focus()}
 })
 host.querySelectorAll('[data-dismiss]').forEach(b=>b.onclick=()=>b.closest('dialog').close())
 const addDialog=$('cmAddDialog'),connectDialog=$('cmConnectDialog')
 $('cmLargeUpload').onclick=()=>addDialog.close()
 function addVideo(source='file'){
  if(!addDialog.open){
   $('cmUploadStatus').textContent=''
   addDialog.showModal()
  }
  addDialog.querySelectorAll('[data-source]').forEach(panel=>panel.hidden=panel.dataset.source!==source)
  addDialog.querySelectorAll('[data-add]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.add===source)))
  if(source==='twitch')$('cmTwitchUrl').focus()
  else if(source==='file')$('cmFilePick').focus()
 }
 host.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>addVideo(b.dataset.add))
 $('cmAdd').onclick=$('cmMoreMedia').onclick=()=>addVideo()
 $('cmChoose').onclick=$('cmFilePick').onclick=()=>$('cmFile').click()
 $('cmStepVideo').onclick=()=>latest?.videos.length?location.hash='playlist':addVideo()
 $('cmStepOutput').onclick=()=>{
  location.hash='destinations'
  $('destinations').focus()
 }
 $('cmStepReview').onclick=()=>$('cmGoLiveBtn').click()
 host.querySelectorAll('[data-service]').forEach(b=>b.onclick=()=>{
  $('cmConnectStatus').textContent=''
  $('cmKeyHelp').textContent=b.dataset.service==='twitch'?
   'Find your primary stream key in Twitch Creator Dashboard under Settings → Stream.':
   'In YouTube Studio, choose Go live, then copy the stream key from Stream settings.'
  host.querySelectorAll('[data-preset-form]').forEach(f=>{f.hidden=f.dataset.presetForm!==b.dataset.service})
  connectDialog.showModal()
  connectDialog.querySelector('form:not([hidden]) input').focus()
 })
 connectDialog.onclose=()=>connectDialog.querySelectorAll('form').forEach(f=>f.reset())
 const clock=seconds=>{
  const n=Math.max(0,Math.round(seconds)||0)
  return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].slice(n>=3600?0:1).map(x=>String(x).padStart(2,'0')).join(':')
 }
 function preview(v){
  previewClip(v)
  $('clipPlayer').querySelector('video').play().catch(()=>{})
 }
 // Filter the complete model first. Keep only visible blocks mounted and
 // preserve each recording's absolute position even in a filtered view.
 const showClips=playlistRows($('cmClips'))
 let playingId
 const mounted=id=>id?$('cmClips').querySelector('[data-clip="'+CSS.escape(id)+'"]'):null
 function drawPlaylist(delta){
  if(!latest)return
  const query=$('cmFilter').value.trim().toLowerCase()
  const busy=latest.jobs.length>0||!!latest.importing
  const {items:visible,positions}=studioPlaylist(latest.videos,query)
  $('cmNoResults').hidden=!query||visible.length>0
  showClips(visible,(v,i)=>clipRow(v,busy,positions?.get(v.id)??i),query&&delta?.videos.length?null:delta)
 }
 $('cmFilter').oninput=()=>{$('cmClips').scrollTop=0;drawPlaylist()}
 let roomFile,roomUpload=false,online=false,preparingId=''
 let skipped=false,firstId='',firstStart=false,previewId=''
 const welcome=$('cmWelcome'),player=$('cmFirstPlayer')
 const firstStatus=$('cmFirstStatus')
 const inRoom=()=>document.body.classList.contains('channelMode')&&(!location.hash||location.hash==='#room')
 const privateRoom=s=>s.tools&&!s.outputs.length&&!s.liveConfigured&&!s.armed&&!s.pausedUpload
 function refreshWelcome(){
  const s=latest
  if(!s)return
  if(online&&preparingId&&!s.importing){
   const added=s.videos.find(video=>video.id===preparingId)
   if(!firstId)notify(added?'Video ready in your playlist':'Preparation failed. Check Activity for details.',added?'success':'error')
   $('cmMediaMsg').textContent=added?'Added '+added.name+' to the playlist.':
    'The video could not be prepared. Check Activity for details or choose another MP4.'
   preparingId=''
  }
  const show=online&&inRoom()&&!skipped&&privateRoom(s)&&!s.jobs.length&&
   (!s.videos.length||firstStart||firstId===s.videos[0].id)&&(!s.importing||firstStart||firstId)
  host.classList.toggle('cmFirst',!!show)
  welcome.hidden=!show
  $('cmFirstPick').disabled=roomUpload||!!firstId||firstStart
  if(show){
   $('cmScreen').disabled=$('cmFirstPick').disabled
   $('cmScreen').setAttribute('aria-label','Play sample video')
   $('cmScreenLabel').textContent='Private sample · 0:03'
  }
  const program=channelProgram(s,online)
  const preview=online&&inRoom()&&program.test&&privateRoom(s)&&s.videos.length===1&&
   previewId===s.videos[0].id&&program.progress&&!program.degraded&&!s.videos[0].quarantined
  if(preview&&player.hidden){
   player.muted=true
   player.src='/video/'+encodeURIComponent(previewId)
   player.hidden=false
   player.play().catch(()=>{})
  }else if(!preview&&!player.hidden){
   player.pause()
   player.removeAttribute('src')
   player.load()
   player.hidden=true
  }
  if(preview)$('cmLiveSub').textContent=player.error?'Your browser could not preview the file. Check playback in another browser.':
   (player.muted?'Unmute the preview to check sound. ':'')+'Stop test ends the private loop.'
  if(!firstId||roomUpload)return
  if(!show){firstId='';firstStatus.textContent='';return}
  if(s.importing)return
  const id=firstId
  firstId=''
  if(s.videos.length!==1||s.videos[0].id!==id||!s.review||$('test').disabled){
   firstStatus.textContent='Couldn’t prepare this clip. Try a short MP4 with sound or play the sample video.'
   refreshWelcome()
   return
  }
  firstStart=true
  previewId=id
  firstStatus.textContent='Starting your private test…'
  // Bind the test to this exact playlist and input. Never follow a changed live source.
  action('start',{test:true,review:s.review}).then(ok=>{
   firstStart=false
   if(!ok)previewId=''
   firstStatus.textContent=''
   refreshWelcome()
   if(latest.mode==='test'&&inRoom())$('cmStopBtn').focus({preventScroll:true})
  })
 }
 switcher.addEventListener('click',refreshWelcome)
 $('cmSkip').onclick=()=>{
  skipped=true
  refreshWelcome()
  $('cmAdd').focus()
 }
 let firstReview
 $('cmFirstPick').onclick=()=>{
  firstReview=latest.review
  $('cmFirstFile').click()
 }
 $('cmFirstFile').onchange=e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(file)uploadAutoConform(file,true,firstReview)
 }
 // Demo projects can enter only an empty, private, local Control room. A
 // browser handoff shows the same confirmation as a file opened from disk.
 const localDemo=location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname)
 const demoDialog=$('cmImportDemo'),demoAccept=$('cmDemoAccept'),demoStatus=$('cmDemoStatus')
 const demoWatch=$('cmDemoWatch'),demoVideo=$('cmDemoVideo')
 let incoming=null,savingDemo=false,reviewing=null
 const previewUrls=[]
 $('cmOpenDemo').hidden=!localDemo
 $('cmOpenDemo').onclick=()=>$('cmDemoFile').click()
 $('cmDemoFile').onchange=e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(file)reviewDemo(file,'From this computer')
 }
 const demoTime=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0')
 function demoDetails(demo,count){
  return 'Video '+(demo.index+1)+' of '+count+' at '+demoTime(demo.seconds)+' · '+(demo.loop?'Loop on':'Play once')+
   (demo.destinations.length?' · Planned for '+demo.destinations.join(' and '):'')
 }
 function canImportDemo(){
  return localDemo&&online&&latest?.localOBS&&latest.review&&privateRoom(latest)&&
   !latest.jobs.length&&!latest.videos.length&&!latest.importing&&!roomUpload&&!firstStart&&!firstId
 }
 function showDemoTracks(file,demo){
  const {index,clips,seconds,destinations,loop}=demo
  const size=file.size>=1e9?(file.size/1e9).toFixed(2)+' GB':Math.ceil(file.size/1e6)+' MB'
  $('cmDemoMeta').textContent=clips.length+(clips.length===1?' video':' videos')+' · '+size
  let offset=file.size-clips.reduce((sum,c)=>sum+c.size,0)
  clips.forEach((clip,i)=>{
   const li=document.createElement('li'),title=document.createElement('span'),cover=document.createElement('div')
   title.textContent=title.title=clip.name
   cover.className='demoThumb'
   cover.append(ico('monitor',18))
   // Decode only a few local thumbnails, even on a long playlist.
   if(i<3||i===index){
    const thumb=document.createElement('video')
    thumb.muted=thumb.playsInline=true
    thumb.setAttribute('aria-hidden','true')
    thumb.src=URL.createObjectURL(file.slice(offset,offset+clip.size,'video/mp4'))
    previewUrls.push(thumb.src)
    thumb.onloadeddata=()=>cover.replaceChildren(thumb)
   }
   offset+=clip.size
   li.append(cover,title)
   if(i===index){
    li.ariaCurrent='true'
    const time=document.createElement('small')
    time.append(ico('play',13),'Resume at '+demoTime(seconds))
    li.append(time)
   }
   $('cmDemoClips').append(li)
  })
  $('cmDemoClips').querySelector('[aria-current]')?.scrollIntoView({block:'nearest',behavior:'instant'})
  const details=$('cmDemoDetails')
  details.append(ico(loop?'loop':'play',15),loop?'Loop on':'Play once')
  if(destinations.length)details.append(ico('signal',15),'Planned for '+destinations.join(' and '))
 }
 async function reviewDemo(file,source){
  if(!localDemo||demoDialog.open||savingDemo)return
  reviewing=file
  incoming=null
  demoAccept.disabled=true
  $('cmDemoMeta').textContent=''
  $('cmDemoSource').textContent=source
  $('cmDemoClips').replaceChildren()
  $('cmDemoDetails').textContent=''
  demoStatus.textContent='Checking the playlist…'
  demoDialog.showModal()
  try{
   const {inspectDemo}=await import('/demo-project.js')
   const demo=await inspectDemo(file)
   if(!demoDialog.open||reviewing!==file)return
   showDemoTracks(file,demo)
   if(!canImportDemo())throw Error('Open an empty, idle local channel before adding this playlist.')
   incoming={file,review:latest.review}
   demoAccept.disabled=false
   demoStatus.textContent=''
  }catch(error){if(reviewing===file)demoStatus.textContent=error.message}
 }
 demoDialog.oncancel=e=>{if(savingDemo)e.preventDefault()}
 demoDialog.onclose=()=>{
  incoming=reviewing=null
  $('cmDemoClips').replaceChildren()
  for(const url of previewUrls.splice(0))URL.revokeObjectURL(url)
 }
 $('cmDemoCancel').onclick=()=>demoDialog.close()
 demoAccept.onclick=async()=>{
  if(!incoming||savingDemo)return
  const {file,review}=incoming
  if(!canImportDemo()||review!==latest.review){
   demoStatus.textContent='The channel changed. Close this window and review your playlist again.'
   return
  }
  savingDemo=demoAccept.disabled=$('cmDemoCancel').disabled=true
  demoDialog.ariaBusy='true'
  demoStatus.textContent='Copying and preparing your videos. Keep this window open…'
  try{
   const result=await fetch('/api/demo',{method:'POST',body:file,headers:{'X-247':'1','X-Demo-Review':review}})
   if(!result.ok)throw Error((await result.json()).error||'Could not save the playlist.')
   demoDialog.close()
   await sync()
   if(latest?.demo)resumeDemo()
  }catch(error){
   demoStatus.textContent=error.message
   demoAccept.disabled=false
  }finally{savingDemo=$('cmDemoCancel').disabled=false;demoDialog.ariaBusy='false'}
 }
 function resumeDemo(){
  const {demo,videos}=latest
  if(!demo||latest.jobs.length||latest.armed||demoWatch.open)return
  let position=demo.index
  function play(seconds){
   const clip=videos[position]
   $('cmDemoNow').textContent=clip.name+' · '+(position+1)+' of '+videos.length
   demoVideo.onloadedmetadata=()=>{
    demoVideo.currentTime=Math.min(seconds,demoVideo.duration)
    demoVideo.play().catch(()=>{})
   }
   demoVideo.src='/video/'+encodeURIComponent(clip.id)
  }
  demoVideo.muted=true
  demoVideo.onended=()=>{
   if(position===videos.length-1&&!demo.loop)return
   position=(position+1)%videos.length
   play(0)
  }
  demoWatch.showModal()
  play(demo.seconds)
 }
 $('cmDemoResume').onclick=resumeDemo
 demoWatch.onclose=()=>{
  demoVideo.pause()
  demoVideo.onended=demoVideo.onloadedmetadata=null
  demoVideo.removeAttribute('src')
  demoVideo.load()
 }
 function receiveDemo(){
  if(!localDemo||!window.opener||!location.hash.startsWith('#demo='))return
  const params=new URLSearchParams(location.hash.slice(1))
  const token=params.get('demo'),from=params.get('from'),sender=window.opener
  if(!/^[a-f0-9-]{36}$/.test(token)||!URL.canParse(from))return
  const url=new URL(from)
  if(url.origin!==from||!(url.protocol==='https:'||url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)))return
  history.replaceState(null,'','#room')
  route()
  function receive(event){
   if(event.origin!==from||event.source!==sender||event.data?.token!==token||!(event.data.project instanceof Blob))return
   window.removeEventListener('message',receive)
   reviewDemo(event.data.project,'Sent by '+from)
  }
  window.addEventListener('message',receive)
  setTimeout(()=>window.removeEventListener('message',receive),15000)
  // The sender gets only its own challenge, never local state or credentials.
  sender.postMessage({ready:token},from)
  window.opener=null
 }
 document.addEventListener('channelstate',receiveDemo,{once:true})
 $('cmScreen').onclick=()=>{
  if(!$('cmDemoSaved').hidden)return resumeDemo()
  if(roomFile)return preview(roomFile)
  firstStatus.textContent=''
  $('cmSampleBtn').click()
 }
 function roomView(s){
  const {running,test,degraded,stalled,progress,source,now,file:programFile,phase,sending}=channelProgram(s,online)
  const n=s.videos.length,out=s.outputs.length
  const restoring=s.demo&&!running&&!s.armed&&online&&!s.videos.some(v=>v.quarantined)
  const file=restoring?s.videos[s.demo.index]:programFile
  $('cmDemoSaved').hidden=!restoring
  if(s.demo)$('cmDemoSummary').textContent=demoDetails(s.demo,n)
  if(demoWatch.open&&!restoring)demoWatch.close()
  $('cmServer').textContent=online?'Server connected':'Reconnecting'
  $('cmServer').dataset.online=String(online)
  $('cmAir').textContent=phase
  $('cmAir').dataset.tone=!online||degraded||stalled?'warn':running&&progress&&sending===s.jobs.length?test?'test':'active':'idle'
  const showControls=online&&!running&&!s.armed
  if(online){
   $('cmGoLiveBtn').disabled=roomUpload||$('start').disabled
   $('cmLocalTestBtn').disabled=roomUpload||$('test').disabled
  }
  $('cmLocalTestBtn').classList.toggle('primary',!out)
  $('cmStopBtn').textContent=test&&!s.armed?'Stop test':$('stop').textContent
  $('cmStopBtn').disabled=!online
  $('cmStepOutput').disabled=!online
  const outputLimit=s.armed?'Pause Autopilot to edit destinations.':s.importing||roomUpload?'Wait for the video transfer before connecting a destination.':out>=5?'You can save up to five destinations. Remove one to add another.':''
  if(!running){
   $('cmConnectors').hidden=!!outputLimit||!online
   $('cmOutHint').hidden=!outputLimit
   $('cmOutHint').textContent=outputLimit
  }
  host.querySelector('.cmGrid').classList.toggle('cmSessionActive',running)
  host.querySelector('.cmGrid').classList.toggle('cmGettingStarted',!running&&(!n||!out))
  $('cmAdd').hidden=!!n||running
  $('cmAdd').disabled=$('cmMoreMedia').disabled=$('cmChoose').disabled=!online||roomUpload||!!s.importing||!s.tools
  $('cmFilePick').disabled=$('cmAdd').disabled
  $('cmDrop').querySelector('[data-add]').disabled=!online||roomUpload||!!s.importing||!s.tools
  $('cmMoreMedia').hidden=!n
  $('cmLibraryTab').hidden=!s.libraryRoots?.length
  const twitchJob=s.importing?.twitchId
  $('cmTransfer').hidden=!twitchJob&&(!s.lastTwitchImport?.reason||s.lastTwitchImport?.added)
  $('cmTransferText').textContent=twitchJob?'Downloading Twitch VOD…':s.lastTwitchImport?.reason||''
  $('cmSetupTitle').textContent=running?'Playback details':'Stream setup'
  $('cmSetupCount').hidden=running
  const completed=Number(!!n)+Number(!!out)
  $('cmSetupCount').querySelector('span').textContent=completed+' of 3'
  $('cmSetupCount').dataset.steps=completed
  $('cmSteps').hidden=running
  $('cmSession').hidden=!running
  $('cmProgram').textContent=source?'Live input':now?'Playlist':'Waiting for progress'
  $('cmNext').textContent=now?s.audience?.upNext?.[0]?.name||'—':'—'
  $('cmAuto').textContent=s.armed?'Armed':'Off'
  function step(id,done,info){
   const el=$(id)
   if(el.classList.contains('done')!==done){
    el.classList.toggle('done',done)
    el.querySelector('b').innerHTML=done?svg('check',15):id==='cmStepVideo'?'1':'2'
   }
   el.querySelector('strong').textContent=id==='cmStepVideo'?(done?'Playlist ready':'Add a video'):(done?'Destinations saved':'Connect a destination')
   el.querySelector('small').textContent=info
  }
  step('cmStepVideo',!!n,n?n+' video'+(n===1?'':'s')+' in playlist':'Start your looping playlist')
  step('cmStepOutput',!!out,out?out+' saved':s.demo?.destinations.length?'Planned for '+s.demo.destinations.join(' and '):'Choose where to stream')
  $('cmStepVideo').disabled=!n&&$('cmAdd').disabled
  $('cmStepReview').disabled=!showControls||$('cmGoLiveBtn').hidden||$('cmGoLiveBtn').disabled
  $('cmStepReview').querySelector('small').textContent=!n?'Add a video first':!out?'Connect a destination first':s.armed?'Pause Autopilot to start manually':'Confirm before sending video'
  $('cmOutCount').textContent=out?out+' saved':''
  $('cmNavCount').textContent=n||''
  $('cmDraft').hidden=!s.queueChanged
  roomFile=file&&!file.quarantined?file:null
  const screen=$('cmScreen'),frame=$('cmFrame')
  const isFile=!!roomFile
  if(frame.dataset.id!==(roomFile?.id||'')){
   frame.dataset.id=roomFile?.id||''
   frame.hidden=true
   frame.removeAttribute('src')
   if(isFile)frame.src='/video/'+encodeURIComponent(roomFile.id)+'#t='+(restoring?s.demo.seconds:0.1)
   else frame.load()
  }
  screen.querySelector('.cmArt').toggleAttribute('hidden',running||isFile)
  screen.classList.toggle('hasFile',isFile)
  screen.disabled=!online||(!isFile&&(!!n||$('cmSampleBtn').hidden||$('cmSampleBtn').disabled))
  $('cmPlay').hidden=screen.disabled
  $('cmScreenLabel').textContent=restoring?'Resume preview':isFile?'File preview':source?'Live input':running?'Program status':'Channel preview'
  $('cmTime').hidden=!isFile
  $('cmTime').textContent=isFile?(restoring?clock(s.demo.seconds)+' / ':now?(now.estimated?'~':'')+clock(now.elapsedSec)+' / ':'')+clock(file.duration):''
  $('cmProgress').hidden=!now
  if(now){$('cmProgress').max=now.duration||1;$('cmProgress').value=now.elapsedSec}
  if(online&&isFile&&!s.armed&&!s.importing&&s.tools&&!degraded)$('cmLiveHeadline').textContent=file.name
  if(online&&running&&source)$('cmLiveHeadline').textContent='Live input selected'
  if(!running&&playlistTotals(s.videos).blocked){
   $('cmLiveHeadline').textContent='A recording needs attention'
   $('cmLiveSub').textContent='Restore or remove the unavailable recording in Studio mode before starting.'
  }
  if(online&&running&&stalled){
   $('cmLiveHeadline').textContent='Playback progress stalled'
   $('cmLiveSub').textContent='Check the source and each output in Activity before restarting.'
  }else if(online&&running&&degraded){
   $('cmLiveHeadline').textContent='Playback needs attention'
   $('cmLiveSub').textContent=s.jobs.find(j=>j.status!=='running'&&j.lastError)?.lastError||$('advice').textContent||'Check your source and receiver status.'
  }
  if(!online){$('cmPlay').hidden=true;$('cmProgress').hidden=true;$('cmTime').hidden=true}
  if(running&&!isFile)$('cmScreenLabel').textContent=source?'Live input · monitor at receiver':'Waiting for program details'
  screen.setAttribute('aria-label',[$('cmScreenLabel').textContent,isFile?$('cmTime').textContent:'',isFile?file.name:screen.disabled?'':'Play sample video'].join(' ').trim())
  if(playingId!==now?.id){
   mounted(playingId)?.removeAttribute('aria-current')
   playingId=now?.id
   mounted(playingId)?.setAttribute('aria-current','true')
  }
  refreshWelcome()
  return sending
 }
 $('cmFrame').onloadeddata=()=>{$('cmFrame').hidden=!$('cmFrame').hasAttribute('src')}
 $('cmFrame').onerror=()=>{$('cmFrame').hidden=true}

 let latest=null,editingVideoId=null,pinX=0.5,pinY=0.5,latestChatSnippet='',undoTimer=null,undoHandler=null
 route()

 // An open native modal makes all other elements inert. Keep Undo inside it
 // until it closes, then return it to the shared workspace.
 function placeUndo(){
  const toast=$('cmUndoToast')
  const target=document.querySelector('dialog[open]')||document.body
  if(toast.parentNode!==target)target.append(toast)
 }
 document.addEventListener('close',placeUndo,true)
 function showUndo(message,onUndo){
  dismissReceipt()
  const box=$('cmUndoToast')
  placeUndo()
  $('cmUndoAction').hidden=false
  $('cmUndoText').textContent=message
  undoHandler=onUndo
  box.hidden=false
  clearTimeout(undoTimer)
  undoTimer=setTimeout(()=>{box.hidden=true;undoHandler=null},6500)
 }
 window.showDashboardUndo=showUndo
 $('cmUndoAction').onclick=async()=>{
  if(!undoHandler)return
  const fn=undoHandler;undoHandler=null
  clearTimeout(undoTimer);$('cmUndoToast').hidden=true
  try{
   if(await fn()===false)throw Error($('info').textContent||'Could not undo this change.')
   await sync()
   notify('Change undone')
  }catch(e){
   if(undoHandler)return
   placeUndo()
   $('cmUndoAction').hidden=true
   $('cmUndoText').textContent=e.message
   $('cmUndoToast').hidden=false
   undoTimer=setTimeout(()=>{$('cmUndoToast').hidden=true},6500)
  }
 }

 // Daylight High-Contrast Mode toggle (synced with Pocket Remote localStorage key)
 function applyDaylight(on){
  document.body.classList.toggle('daylight',on)
  $('cmDaylightBtn').setAttribute('aria-pressed',String(on))
  localStorage.setItem('247_theme_contrast',on?'daylight':'studio')
 }
 applyDaylight(localStorage.getItem('247_theme_contrast')==='daylight')
 $('cmDaylightBtn').onclick=()=>applyDaylight(!document.body.classList.contains('daylight'))

 // Upload Closed Captions (.vtt / .srt) for live /watch & OBS CC
 $('cmCaptionPick').onclick=()=>$('cmCcFile').click()
 $('cmCcFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value=''
  const videoId=editingVideoId
  if(!f||!videoId)return
  try{
   $('cmCueMsg').textContent='Uploading captions…'
   const txt=await f.text()
   const r=await fetch('/api/captions',{method:'POST',headers:{'X-247':'1','X-Video-Id':videoId,'Content-Type':'text/plain'},body:txt})
   const d=await r.json()
   if(!r.ok)throw Error(d.error||'Caption upload failed')
   if(videoId===editingVideoId){
    $('cmCcStatus').textContent='Captions · '+d.count+(d.count===1?' line':' lines')
    $('cmCueMsg').textContent=d.skipped?'Captions saved. Check the original file. '+d.skipped+' invalid blocks were skipped.':'Captions saved for the TV guide and OBS overlay.'
   }
   await sync()
  }catch(err){if(videoId===editingVideoId)$('cmCueMsg').textContent=err.message}
 }
 function setPin(x,y){
  pinX=Math.max(.05,Math.min(.95,x))
  pinY=Math.max(.08,Math.min(.92,y))
  $('cmStagePin').style.left=pinX*100+'%'
  $('cmStagePin').style.top=pinY*100+'%'
  $('cmStageCoord').textContent='Marker · '+Math.round(pinX*100)+'%, '+Math.round(pinY*100)+'%'
 }
 $('cmStageBox').onclick=e=>{
  if(!e.detail)return setPin(.5,.5)
  const r=$('cmStageBox').getBoundingClientRect()
  setPin((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height)
 }
 $('cmStageBox').onkeydown=e=>{
  const delta={ArrowUp:[0,-.025],ArrowDown:[0,.025],ArrowLeft:[-.025,0],ArrowRight:[.025,0]}[e.key]
  if(delta){e.preventDefault();setPin(pinX+delta[0],pinY+delta[1])}
 }
 $('cmCueAt').oninput=()=>{
  const t=$('cmCueAt').valueAsNumber
  if(Number.isFinite(t)&&$('cmCueAt').validity.valid)$('cmStageVideo').currentTime=t
 }
 $('cmCueType').onchange=()=>$('cmProduct').hidden=$('cmCueType').value!=='product'
 function resetCue(){
  clearTimeout(affTimer)
  affRevision++
  latestChatSnippet=''
  $('cmCueForm').reset()
  $('cmStageVideo').currentTime=0
  $('cmProduct').hidden=false
  $('cmAffBox').hidden=$('cmCopyChatSnippet').hidden=true
  $('cmCueDetails').open=false
  setPin(.5,.5)
 }
 $('cmEnhanceDialog').onclose=()=>{
  editingVideoId=null
  clearTimeout(affTimer)
  affRevision++
  $('cmStageVideo').removeAttribute('src')
  $('cmStageVideo').load()
 }

 async function api(path,body,signal){
  const r=await fetch('/api/'+path,{method:'POST',signal,headers:{'X-247':'1','Content-Type':'application/json'},body:JSON.stringify(body||{})})
  const d=await r.json()
  if(!r.ok)throw Error(d.error||'Action failed')
  return d
 }

 const scanDialog=$('cmScanDialog'),scanVideo=$('cmScanVideo')
 let activeScan,previewEnd
 $('cmScanClose').onclick=$('cmScanDone').onclick=()=>scanDialog.close()
 scanDialog.onclose=()=>{
  activeScan?.abort()
  activeScan=null;previewEnd=null
  scanVideo.pause();scanVideo.removeAttribute('src');scanVideo.load()
 }
 scanVideo.ontimeupdate=()=>{
  if(previewEnd!=null&&scanVideo.currentTime>=previewEnd){
   scanVideo.pause();previewEnd=null
  }
 }
 async function reviewRecording(v){
  const controller=activeScan=new AbortController()
  const status=$('cmScanStatus'),report=$('cmScanReport')
  $('cmScanTitle').textContent=v.name
  status.textContent='Checking for silence and still pictures lasting at least 15 seconds…'
  $('cmScanDone').textContent='Cancel scan'
  report.hidden=true
  scanDialog.showModal()
  try{
   const {suggestions,suggestedKeeps}=await api('analyze',{id:v.id},controller.signal)
   if(activeScan!==controller||!scanDialog.open)return
   if(!suggestions.length){
    status.textContent='No long stretches of silence or still pictures detected.'
    return
   }
   status.textContent=suggestions.length+(suggestions.length===1?' possible break.':' possible breaks.')+' Still images can be intentional. Preview each suggestion before trimming.'
   scanVideo.src='/video/'+v.id
   function trimCopy(range){
    scanVideo.pause()
    previewClip(v,range)
   }
   function section(range,keep){
    const row=document.createElement('div');row.className='cmClip'
    const time=range.start+'–'+range.end+' s'
    const title=document.createElement('strong')
    title.textContent=keep?time:range.reasons.map(r=>r==='freeze'?'Still picture':'Silence').join(' + ')+' · '+time
    const actions=document.createElement('div');actions.className='cmClipActions'
    const preview=document.createElement('button')
    preview.textContent='Preview';preview.setAttribute('aria-label','Preview '+time)
    preview.onclick=()=>{
     scanVideo.pause();previewEnd=range.end;scanVideo.currentTime=range.start
     $('cmScanRange').textContent='Selected '+time+'. Press play to preview.'
     scanVideo.focus();scanVideo.scrollIntoView({block:'nearest'})
    }
    actions.append(preview)
    if(keep){
     const trim=document.createElement('button')
     trim.textContent='Trim a copy';trim.setAttribute('aria-label','Trim a copy from '+time)
     trim.onclick=()=>trimCopy(range)
     actions.append(trim)
    }
    row.append(title,actions)
    return row
   }
   $('cmScanRange').textContent='Choose a range to preview the original.'
   $('cmBreaks').replaceChildren(...suggestions.map(r=>section(r,false)))
   $('cmKeeps').replaceChildren(...suggestedKeeps.map(r=>section(r,true)))
   if(!suggestedKeeps.length)$('cmKeeps').textContent='No separate sections found. Choose a range manually if needed.'
   $('cmManualTrim').onclick=()=>trimCopy({start:0,end:v.duration})
   report.hidden=false
  }catch(e){if(!controller.signal.aborted)status.textContent=e.message}
  finally{if(activeScan===controller)$('cmScanDone').textContent='Done'}
 }

 // Real-time affiliate detection & FTC / Amazon Associates compliance linter
 let affTimer=null,affRevision=0
 function previewAffiliate(){
  clearTimeout(affTimer)
  const revision=++affRevision
  $('cmCopyChatSnippet').hidden=true
  affTimer=setTimeout(async()=>{
   const url=$('cmCueUrl').value.trim(),box=$('cmAffBox'),copyBtn=$('cmCopyChatSnippet')
   if(!url&&!$('cmCueIsAff').checked){box.hidden=true;copyBtn.hidden=true;latestChatSnippet='';return}
   try{
    const p=await api('affiliate/preview',{
     url,title:$('cmCueTitle').value.trim(),note:$('cmCueNote').value.trim(),isAffiliate:$('cmCueIsAff').checked
    })
    if(revision!==affRevision)return
    latestChatSnippet=p.chatSnippet||''
    copyBtn.hidden=!latestChatSnippet
    box.hidden=false
    box.replaceChildren()
    const head=document.createElement('div')
    head.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-family:Mono,monospace;font-size:11.5px'
    head.append(ico(p.compliant?'check':'alert',13),document.createTextNode(p.networkLabel+(p.tagInjected?' · Amazon tag auto-applied':'')+(p.disclosureBadge?' · '+p.disclosureBadge:'')))
    box.append(head)
    if(p.resolvedUrl&&p.tagInjected){
     const uLine=document.createElement('small');uLine.style.color='#7ef2c2';uLine.textContent='Resolved: '+p.resolvedUrl
     box.append(uLine)
    }
    if(p.warnings?.length){
     box.style.borderColor='#d0863a'
     for(const w of p.warnings){
      const wl=document.createElement('div');wl.style.color='#ffd09b';wl.textContent=w
      box.append(wl)
     }
    }else box.style.borderColor='#3c345c'
   }catch{if(revision===affRevision){box.hidden=true;copyBtn.hidden=true}}
  },200)
 }
 ;['cmCueUrl','cmCueTitle','cmCueNote'].forEach(id=>$(id).addEventListener('input',previewAffiliate))
 $('cmCueIsAff').addEventListener('change',previewAffiliate)
 $('cmCopyChatSnippet').onclick=async()=>{
  if(!latestChatSnippet)return
  try{await navigator.clipboard.writeText(latestChatSnippet);$('cmCueMsg').textContent='Copied FTC/Amazon-compliant chat message.'}
  catch{$('cmCueMsg').textContent=latestChatSnippet}
 }

 function sendChannelFile(file,review,progress){
  return new Promise((resolve,reject)=>{
   const request=new XMLHttpRequest()
   request.open('POST','/api/upload')
   request.setRequestHeader('X-247','1')
   request.setRequestHeader('X-Name',encodeURIComponent(file.name))
   request.setRequestHeader('X-Prepare','conform')
   if(review)request.setRequestHeader('X-First-Review',review)
   request.responseType='json'
   request.upload.onprogress=e=>{if(e.lengthComputable&&e.total)progress(Math.floor(100*e.loaded/e.total))}
   request.onerror=request.onabort=()=>reject(Error('Upload interrupted. Check your connection and try again.'))
   request.onload=()=>{
    if(request.status<200||request.status>=300||!request.response)return reject(Error(request.response?.error||'Upload failed. Choose the file again to retry.'))
    resolve({status:request.status,video:request.response})
   }
   request.send(file)
  })
 }
 async function uploadAutoConform(file,first=false,review=latest?.review){
  if(!file||roomUpload||!online)return
  if(first&&(firstStart||firstId))return
  if(first&&(welcome.hidden||!review||review!==latest?.review)){
   (welcome.hidden?$('cmNotice'):firstStatus).textContent='Your channel changed. No file was added. Review the control room before uploading.'
   return
  }
  if(file.size>10e9){
   if(first){firstStatus.textContent='Choose a video up to 10 GB, or skip to the control room for larger uploads.';return}
   addVideo()
   $('cmUploadStatus').textContent=file.size>100e9?'Split this recording into files under 100 GB.':'This file exceeds 10 GB. Use the Studio upload link above.'
   $('cmLargeUpload').focus()
   return
  }
  if(!checkSpace(file,latest)){
   if(first){firstStatus.textContent=uploadProblem.textContent;return}
   $('cmUploadStatus').textContent=$('cmMediaMsg').textContent=uploadProblem.textContent
   return
  }
  roomUpload=true
  if(first){
   firstStatus.textContent='Saving and checking '+file.name+'…'
   firstStart=true
  }
  if(latest)roomView(latest)
  $('cmUploadStatus').textContent='Uploading and checking your recording…'
  $('cmMediaMsg').textContent='Uploading & checking '+file.name+'…'
  try{
   const update=percent=>{
    const label=first&&!welcome.hidden?firstStatus:addDialog.open?$('cmUploadStatus'):$('cmMediaMsg')
    const verifying=percent===100
    window.uploadMeterState(label,verifying?null:percent)
    const text=verifying?'Upload received. Checking video…':'Uploading · '+percent+'%'
    if(label.textContent!==text)label.textContent=text
   }
   update(0)
   const {status,video:d}=await sendChannelFile(file,first?review:null,update)
   if(first)firstStatus.textContent=status===202?'Preparing your video. Keep this tab open to start the test.':'Checking your playlist…'
   $('cmMediaMsg').textContent=status===202?'Conforming '+file.name+' to channel format in background…':'Added '+file.name+' to the playlist.'
   addDialog.close()
   if(!first)notify(d.conforming?'Upload complete. Preparing video…':'Video added to the playlist',d.conforming?'info':'success')
   await refresh()
   schedulePoll()
   if(d.conforming)preparingId=d.id
   if(first){
    firstId=d.id||''
    firstStart=false
   }
  }catch(e){
   if(first){
    firstStart=false
    firstId=''
    firstStatus.textContent=e.message+(/channel changed/i.test(e.message)?'':' Try another MP4 or play the sample video.')
    if(welcome.hidden)$('cmNotice').textContent=e.message
   }
   $('cmUploadStatus').textContent=$('cmMediaMsg').textContent=e.message
  }finally{window.clearUploadMeter();roomUpload=false;if(latest)roomView(latest)}
 }

 $('cmFile').onchange=e=>{const f=e.target.files[0];e.target.value='';uploadAutoConform(f)}
 for(const drop of [$('playlist'),$('cmFilePick'),welcome,$('cmScreen')]){
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag')}
  drop.ondragleave=()=>drop.classList.remove('drag')
  drop.ondrop=e=>{
   e.preventDefault();drop.classList.remove('drag')
   if(drop===$('cmScreen')&&welcome.hidden)return
   const first=!welcome.hidden
   if(e.dataTransfer.files.length>1){(first?firstStatus:$('cmMediaMsg')).textContent='Choose one video at a time. No files were uploaded.';return}
   if(first&&localDemo&&/\.247demo$/i.test(e.dataTransfer.files[0]?.name)){
    reviewDemo(e.dataTransfer.files[0],'From this computer')
    return
   }
   if(!$('cmAdd').disabled)uploadAutoConform(e.dataTransfer.files[0],first)
  }
 }
 new MutationObserver(()=>{if(addDialog.open)$('cmUploadStatus').textContent=$('cmMediaMsg').textContent})
  .observe($('cmMediaMsg'),{childList:true})

 let pickedArchive
 function reviewArchive(video){
  pickedArchive=video
  $('cmTwitchUrl').value='https://www.twitch.tv/videos/'+video.id
  $('cmArchiveBrowser').open=false
  $('cmTwitchUrl').focus()
 }
 let browseRequest=0
 $('cmLogin').oninput=()=>{
  browseRequest++
  $('cmArchives').replaceChildren()
  $('cmBrowseStatus').textContent=''
  $('cmBrowseForm').querySelector('button').disabled=false
 }
 $('cmBrowseForm').onsubmit=async e=>{
  e.preventDefault()
  const box=$('cmArchives'),status=$('cmBrowseStatus'),button=e.currentTarget.querySelector('button')
  const request=++browseRequest,login=$('cmLogin').value.trim()
  button.disabled=true;box.replaceChildren();status.textContent='Checking Twitch…'
  try{
   const res=await fetch('/api/twitch/vods?login='+encodeURIComponent(login))
   const data=await res.json()
   if(request!==browseRequest)return
   if(!res.ok)throw Error(data.error||'Could not load Twitch archives.')
   status.textContent=data.videos.length?'Choose a replay from '+login+', then select Import VOD.':'No public archives found for '+login+'.'
   for(const video of data.videos){
    const row=document.createElement('div');row.className='cmClip'
    const meta=document.createElement('div'),name=document.createElement('strong'),detail=document.createElement('small')
    name.textContent=video.title||'Twitch VOD '+video.id
    detail.textContent=[video.airDate,video.duration].filter(Boolean).join(' · ')
    meta.append(name,detail)
    const choose=document.createElement('button')
    choose.type='button';choose.className='small'
    choose.disabled=latest?.videos?.some(v=>v.twitchId===video.id)
    choose.textContent=choose.disabled?'In library':'Choose'
    choose.onclick=()=>reviewArchive(video)
    row.append(meta,choose);box.append(row)
   }
  }catch(err){if(request===browseRequest)status.textContent=err.message}
  finally{if(request===browseRequest)button.disabled=false}
 }
 $('cmCancelImport').onclick=async()=>{
  try{await api('twitch/cancel');await sync()}catch(err){$('cmMediaMsg').textContent=err.message}
 }
 $('cmTwitchForm').onsubmit=async e=>{
  e.preventDefault()
  try{
   const url=$('cmTwitchUrl').value.trim()
   if(!confirm('I have permission to import and broadcast this Twitch recording. Add it to the playlist?'))return
   const airDate=url===pickedArchive?.url?pickedArchive.airDate:undefined
   await api('twitch',{url,authorized:true,airDate})
   pickedArchive=null
   $('cmTwitchUrl').value=''
   $('cmMediaMsg').textContent='Twitch import started. Check import details for progress.'
   addDialog.close()
   await sync()
  }catch(err){$('cmMediaMsg').textContent=err.message}
 }

 $('cmBumper').onclick=async()=>{
  try{
   $('cmMediaMsg').textContent='Creating your Up Next clip…'
   const d=await api('stinger',{})
   $('cmMediaMsg').textContent='Bumper created: '+d.name
   await sync()
  }catch(err){$('cmMediaMsg').textContent=err.message}
 }

 // Keep each row and its controls mounted between polls so focus and expanded
 // history survive while counters advance. Never interpolate output names into HTML.
 function makeOutputRow(id){
  const row=document.createElement('section')
  row.className='cmOutput'
  row.innerHTML=`<div class="cmRow"><strong></strong><span role="status"></span></div>
   <p class="cmSub cmSender"></p><p class="cmSub cmReceiver"></p><p class="cmCause"></p>
   <div class="cmRow cmActions"><button type="button">Retry now</button><button type="button">Check receiver</button></div>
   <details><summary></summary><p class="cmSub cmQueue"></p><ol></ol></details>`
  const [retry,verify]=row.querySelectorAll('button')
  const title=row.querySelector('strong'),status=row.querySelector('[role=status]')
  const sender=row.querySelector('.cmSender'),receiver=row.querySelector('.cmReceiver'),cause=row.querySelector('.cmCause')
  const actions=row.querySelector('.cmActions'),summary=row.querySelector('summary'),list=row.querySelector('ol'),queue=row.querySelector('.cmQueue')
  let pending=false,previous
  async function request(path){
   if(pending||!id)return
   pending=true;retry.disabled=verify.disabled=true
   $('cmOutMsg').textContent=''
   try{await api(path,{id})}
   catch(e){$('cmOutMsg').textContent=e.message}
   finally{pending=false;await sync()}
  }
  retry.onclick=()=>request('retry')
  verify.onclick=()=>request('verify')
  function update(j,now,checking){
   const age=at=>Math.max(0,Math.floor((now-at)/1000))
   const until=at=>Math.max(0,Math.ceil((at-now)/1000))
   const active=j.status==='running'
   const stale=active&&now-j.updated>=5000
   title.textContent=j.name
   const label=j.status==='retrying'?'Retry in '+until(j.nextRetry)+' s':
    !active?({starting:'Starting',failed:'Failed',stopping:'Stopping'}[j.status]||'Waiting'):
    stale?'Progress stalled':j.congested?'Congested':j.degraded?'Low frame rate':id?'Sending':'Playing locally'
   if(status.textContent!==label)status.textContent=label
   status.dataset.tone=stale||j.congested||j.degraded||['failed','retrying'].includes(j.status)?'warn':active?'ok':''
   sender.hidden=!active
   if(active){
    const fps=j.rate??j.fps
    const count=j.frame?j.frame.toLocaleString()+' frames'+(fps>0?' · '+fps+' fps':''):(j.outputUs/1e6).toFixed(1)+' s of media'
    sender.textContent='Sender · '+count+' · updated '+age(j.updated)+' s ago'
   }
   const monitored=j.delivery!=='unknown'
   receiver.hidden=!id
   if(id){
    const sampled=j.checked&&['confirmed','unconfirmed'].includes(j.delivery)
    const result=!monitored?'No playback URL configured':j.delivery==='checking'?'Checking playback…':
     j.delivery==='confirmed'?'Audio and video sampled':j.delivery==='unconfirmed'?'Playback unconfirmed':
     active&&j.awaitingReceiver?'Awaiting a new sample':'No current sample'
    receiver.textContent='Receiver · '+result+
     (sampled?' · '+age(j.checked)+' s ago'+(age(j.checked)>60?' (stale)':''):'')+
     (j.nextCheck?(j.nextCheck<=now?' · check queued':' · next check in '+until(j.nextCheck)+' s'):'')
   }
   cause.textContent=j.lastError||(
    j.congested?'Queue backed up for '+(j.queueMs/1000).toFixed(1)+' s. Check upload speed and CPU.':
    j.issues?.length?'Last sample detected '+j.issues.join(', ')+'. Check the platform preview.':
    j.delivery==='unconfirmed'?'Check the playback URL and platform preview.':
    j.degraded?'Check server load and upload speed.':'')
   cause.hidden=!cause.textContent
   retry.hidden=!id||j.status!=='retrying'
   verify.hidden=!id||!active||!monitored
   retry.setAttribute('aria-label','Retry now for '+j.name)
   verify.setAttribute('aria-label','Check receiver for '+j.name)
   retry.disabled=pending;verify.disabled=pending||checking
   actions.hidden=retry.hidden&&verify.hidden
   summary.textContent='Session history · '+j.retries+(j.retries===1?' retry':' retries')
   queue.hidden=!j.peakQueueBytes
   queue.textContent='Peak local queue '+(j.peakQueueBytes/1048576).toFixed(2)+' MiB · '+j.backpressureRestarts+(j.backpressureRestarts===1?' restart':' restarts')+' from congestion'
   const signature=JSON.stringify(j.history)
   if(previous!==signature){
    previous=signature
    list.replaceChildren(...(j.history||[]).map(event=>{
     const item=document.createElement('li')
     item.textContent=new Date(event.at).toLocaleTimeString()+' · '+event.message
     return item
    }))
   }
  }
  return {id,row,update}
 }
 const outputRows=[]
 function renderImport(s){
  $('cmArchiveBrowser').hidden=!s.canBrowseTwitch
  const download=s.importing?.twitchId?s.importing:null,last=s.lastTwitchImport
  const budget=Number.isFinite(s.freeBytes)?Math.max(0,Math.min(100,Math.floor((s.freeBytes-1e9)/1e8)/10)):null
  $('cmBudget').textContent=budget==null?'Up to 100 GB each.':budget?'Up to '+budget+' GB per VOD with 1 GB reserved.':'Free space is low. Keep 1 GB in reserve.'
  $('cmTwitchSubmit').disabled=!!s.importing||!s.twitch||!s.tools
  $('cmCancelImport').hidden=download?.phase!=='Downloading'
  $('cmReviewImport').hidden=!!s.importing||!last||last.added
  $('cmReviewImport').onclick=()=>reviewArchive(last)
  const status=download
   ?download.phase+' VOD '+download.twitchId+' · '+(download.bytes/1e9).toFixed(2)+' GB'+(download.limit?' · '+(download.limit/1e9).toFixed(1)+' GB limit':'')
   :!s.twitch?'Install yt-dlp and restart to import Twitch replays.'
   :last?(last.added?'Imported Twitch VOD '+last.id+'.':last.reason):''
  if($('cmTwitchStatus').textContent!==status)$('cmTwitchStatus').textContent=status
 }
 document.addEventListener('channelprogress',e=>{
  const previous=latest
  if(latest?.mode==='test'&&e.detail.mode!=='test')previewId=''
  latest=e.detail
  if($('cmPairDialog').open&&(
   JSON.stringify(previous?.pendingApprovals)!==JSON.stringify(latest.pendingApprovals)||
   JSON.stringify(previous?.pairedRemotes)!==JSON.stringify(latest.pairedRemotes)))renderPairingState()
  online=true
  $('cmRetry').hidden=true
  host.querySelector('.cmGrid').classList.remove('cmUnavailable')
  renderPlayback(e.detail)
  renderImport(e.detail)
  const {jobs,outputs,mode,serverTime}=e.detail
  const health=$('cmOutputHealth'),local=mode==='test',running=jobs.length>0
  if(running&&!previous?.jobs.length)$('cmOutMsg').textContent=''
  const sending=roomView(e.detail)
  if(running)$('cmConnectors').hidden=true
  $('cmOutputs').hidden=running
  $('cmOutTitle').textContent=running?(local?'Private playback':'Destination health'):'Destinations'
  if(running)$('cmOutHint').hidden=false
  if(running)$('cmOutHint').textContent=
   local?'This test stays on your server. No destinations receive video.':
   'Sending to '+sending+' of '+outputs.length+' destinations. Receiver checks sample playback separately.'
  health.hidden=!running
  while(outputRows.length>jobs.length)outputRows.pop().row.remove()
  const checking=jobs.some(j=>j.delivery==='checking')
  jobs.forEach((job,i)=>{
   const id=local?null:outputs[i]?.id
   if(!outputRows[i]||outputRows[i].id!==id){
    const next=makeOutputRow(id)
    if(outputRows[i])outputRows[i].row.replaceWith(next.row)
    else health.append(next.row)
    outputRows[i]=next
   }
   outputRows[i].update(job,serverTime,checking)
  })
 })

 function destinationSaved(){
  $('cmOutMsg').textContent=latest?.videos.length?'Destination saved. Review before going live.':'Destination saved. Add a video to continue.'
  if(location.hash==='#room')route()
  else location.hash='room'
 }
 document.addEventListener('customsaved',destinationSaved)
 host.querySelectorAll('[data-preset-form]').forEach(form=>{
  form.oninput=()=>$('cmConnectStatus').textContent=''
  form.onsubmit=async e=>{
   e.preventDefault()
   const platform=form.dataset.presetForm
   const input=form.querySelector('input')
   const save=form.querySelector('button')
   if(save.disabled)return
   save.disabled=true
   try{
    const streamKey=input.value.trim()
    if(/^\w+:\/\//.test(streamKey))throw Error('Paste only your stream key here. For a full stream URL, use Custom RTMP / SRT.')
    if(/\s/.test(streamKey)||streamKey.length<6||streamKey.length>200)throw Error('Check your stream key and paste it again without spaces.')
    const first=!latest.outputs.length
    await api('output/preset',{platform,streamKey})
    input.value=''
    const returnToRoom=first&&connectDialog.open
    connectDialog.close()
    notify('Destination saved. Review before going live.')
    await sync()
    if(returnToRoom)destinationSaved()
    else $('cmOutMsg').textContent='Destination saved. Review before going live.'
   }catch(err){$('cmConnectStatus').textContent=err.message;input.focus()}
   finally{save.disabled=false}
  }
 })

 $('cmSettingsForm').oninput=()=>$('cmSettingsStatus').textContent='Unsaved channel changes'
 $('cmSettingsForm').onsubmit=async e=>{
  e.preventDefault()
  const save=e.currentTarget.querySelector('button[type=submit]')
  if(save.disabled)return
  save.disabled=true
  const fields=[...e.currentTarget.querySelectorAll('input')]
  fields.forEach(field=>field.readOnly=true)
  $('cmSettingsStatus').textContent='Saving changes…'
  try{
   await api('settings',{
    channelName:$('cmName').value.trim(),
    mainChannelUrl:$('cmMainUrl').value.trim(),
    chatVotingChannel:$('cmChatLogin').value.trim(),
    kickChatChannel:$('cmKickLogin').value.trim(),
    youtubeLiveChatId:$('cmYtChatId').value.trim(),
    amazonTag:$('cmAmazonTag').value.trim(),
    amazonGeoTags:$('cmAmazonGeo').value.trim(),
    utmSource:$('cmUtmSource').value.trim()
   })
   $('cmSettingsStatus').textContent='Channel settings saved.'
   notify('Channel settings saved')
   await sync()
  }catch(err){$('cmSettingsStatus').textContent=err.message;notify(err.message,'error')}
  finally{save.disabled=false;fields.forEach(field=>field.readOnly=false)}
 }

 // Sponsor / Gear Rotator handlers
 $('cmTiming').oninput=()=>{$('cmTimingStatus').textContent='Unsaved timing changes'}
 $('cmTiming').onsubmit=async e=>{
  e.preventDefault()
  $('cmRotSave').disabled=true
  try{
   await api('sponsors/config',{
    enabled:$('cmRotEnabled').checked,
    intervalMinutes:Number($('cmRotMin').value||10),
    durationSec:Number($('cmRotSec').value||30)
   })
   $('cmTimingStatus').textContent='Rotation timing saved.'
   notify('Rotation timing saved')
   await sync()
  }catch(err){$('cmTimingStatus').textContent=err.message}
  finally{$('cmRotSave').disabled=false}
 }
 $('cmRotFire').onclick=async()=>{
  try{const d=await api('sponsors/trigger',{});$('cmRotMsg').textContent='Live on /watch & OBS: '+(d.activeCue?.title||'Sponsor slate');await sync()}
  catch(err){$('cmRotMsg').textContent=err.message}
 }
 $('cmRotForm').onsubmit=async e=>{
  e.preventDefault()
  const save=e.currentTarget.querySelector('button[type=submit]')
  if(save.disabled)return
  save.disabled=true
  try{
   await api('sponsors/slot',{
    brand:$('cmSpBrand').value.trim(),
    title:$('cmSpTitle').value.trim(),
    price:$('cmSpPrice').value.trim(),
    code:$('cmSpCode').value.trim(),
    url:$('cmSpUrl').value.trim()
   })
   $('cmRotForm').reset()
   $('cmRotMsg').textContent='Sponsor added to the rotation.'
   notify('Sponsor added to the rotation')
   await sync()
  }catch(err){$('cmRotMsg').textContent=err.message}
  finally{save.disabled=false}
 }

 // Feedback / Bug / Crash Reporter Modal
 const sharing=$('cmSharing'),shareUsage=$('cmShareUsage'),shareCrashes=$('cmShareCrashes')
 let savingSharing=false
 async function refreshSharing(change){
  if(savingSharing||!['127.0.0.1','localhost'].includes(location.hostname))return
  savingSharing=true
  shareUsage.disabled=shareCrashes.disabled=true
  $('cmShareText').textContent='Checking…'
  try{
   const response=change?null:await fetch('/api/sharing')
   if(response?.status===404){sharing.hidden=true;return}
   if(response&&!response.ok)throw Error()
   const data=change?await api('sharing',change):await response.json()
   shareUsage.checked=data.usage
   shareCrashes.checked=data.crashes
   $('cmShareState').textContent=data.usage&&data.crashes?'Both on':data.usage?'Feature counts on':data.crashes?'Crash summaries on':'Sharing off'
   $('cmShareText').textContent=data.pending.length?JSON.stringify(data.pending,null,2):'Nothing waiting to send.'
   $('cmShareStatus').textContent=data.failed?'Delivery paused. 247ctrl will retry automatically.':change?'Preference saved.':''
   sharing.hidden=false
   shareUsage.disabled=shareCrashes.disabled=false
  }catch{
   sharing.hidden=false
   $('cmShareState').textContent='Check settings'
   $('cmShareStatus').textContent='Could not confirm settings. Check storage and reopen Feedback before restarting.'
   $('cmShareText').textContent='Reports unavailable.'
  }finally{savingSharing=false}
 }
 shareUsage.onchange=()=>refreshSharing({kind:'usage',enabled:shareUsage.checked})
 shareCrashes.onchange=()=>refreshSharing({kind:'crashes',enabled:shareCrashes.checked})
 $('cmShareReview').ontoggle=()=>{if($('cmShareReview').open)refreshSharing()}
 $('cmFeedbackBtn').onclick=()=>{
  sharing.open=$('cmShareReview').open=false
  refreshSharing()
  $('cmReportReview').open=false
  $('cmReportText').textContent=''
  $('cmCopyCrash').disabled=true
  $('cmFbStatus').textContent=''
  $('cmFeedbackDialog').showModal()
 }
 $('cmFbClose').onclick=()=>$('cmFeedbackDialog').close()
 $('cmReportReview').ontoggle=async()=>{
  if(!$('cmReportReview').open)return
  $('cmCopyCrash').disabled=true
  $('cmReportText').textContent='Preparing report…'
  try{
   const r=await fetch('/api/crash-report')
   if(!r.ok)throw Error()
   $('cmReportText').textContent=JSON.stringify(await r.json(),null,2)
   $('cmCopyCrash').disabled=false
  }catch{$('cmReportText').textContent='Report unavailable. Reopen this section to try again.'}
 }
 $('cmCopyCrash').onclick=async()=>{
  try{
   await navigator.clipboard.writeText($('cmReportText').textContent)
   $('cmFbStatus').textContent='Copied. Paste it into a report only if you want to share it.'
  }catch{$('cmFbStatus').textContent='Could not copy crash bundle.'}
 }
 if($('cmFbForm'))$('cmFbForm').onsubmit=async e=>{
  e.preventDefault()
  try{
   let msg=$('cmFbMsg').value.trim()
   if($('cmFbAttach').checked){
    const r=await fetch('/api/crash-report')
    if(r.ok){
     const b=await r.json()
     const summary=`\n\n[Sanitized Diagnostics] v${b.version} · ${b.runtime.platform}/${b.runtime.arch} · Node ${b.runtime.node} · mode=${b.diagnostics.mode} · ffmpeg=${b.diagnostics.ready} · clips=${b.diagnostics.queued} · outputs=${b.diagnostics.configured}`
     msg=(msg+summary).slice(0,1500)
    }
   }
   const res=await api('feedback',{kind:$('cmFbKind').value,message:msg,email:$('cmFbEmail').value.trim()})
   $('cmFbForm').reset()
   $('cmFbStatus').textContent='Saved on this server. Reference '+res.id
  }catch(err){$('cmFbStatus').textContent=err.message}
 }

 // Keyboard Shortcuts Dialog & Global Hotkeys (disabled while typing in inputs)
 $('cmShortcutsBtn').onclick=()=>$('cmShortcutsDialog').showModal()
 $('cmShortClose').onclick=()=>$('cmShortcutsDialog').close()
 document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!e.altKey&&!e.shiftKey&&!document.querySelector('dialog[open]')){
   e.preventDefault()
   $('cmJump').click()
   return
  }
  if(e.metaKey||e.ctrlKey||e.altKey||e.repeat||document.querySelector('dialog[open]'))return
  const tag=document.activeElement?.tagName
  if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||document.activeElement?.isContentEditable)return
  if(e.key==='?'){e.preventDefault();$('cmShortcutsDialog').showModal()}
  else if(e.key==='c'||e.key==='C'){e.preventDefault();switcher.querySelector('[aria-pressed="false"]').click()}
  else if(e.key==='p'||e.key==='P'){e.preventDefault();$('cmPairPhone').click()}
  else if(e.key==='w'||e.key==='W'){e.preventDefault();window.open('/watch','_blank','noopener')}
 })

 const pollControls=[$('cmStartPoll'),$('cmApplyPoll'),$('cmClosePoll')]
 async function changePoll(action,body){
  for(const button of pollControls)button.disabled=true
  $('cmPollStatus').textContent=''
  try{
   const result=await api('audience/'+action,body)
   $('cmPollStatus').textContent=action==='close'?'Viewer vote closed.':result.message||''
   await sync()
  }catch(err){$('cmPollStatus').textContent=err.message}
  finally{for(const button of pollControls)button.disabled=false}
 }
 $('cmStartPoll').onclick=()=>changePoll('poll',{auto:true})
 $('cmApplyPoll').onclick=()=>changePoll('apply',{when:'end'})
 $('cmClosePoll').onclick=()=>changePoll('close',{})

 const pairDialog=$('cmPairDialog'),approval=$('cmReqApproval'),pairHint=$('cmPairHint')
 let pairBusy=false,expiryTimer
 function clearInvite(){
  clearTimeout(expiryTimer)
  $('cmPairQr').hidden=$('cmPairCode').hidden=true
  $('cmPairQr').replaceChildren()
  $('cmPairCode').textContent=''
 }
 $('cmPairClose').onclick=()=>pairDialog.close()
 pairDialog.onclose=clearInvite
 function lockPairing(busy){
  pairBusy=busy
  for(const button of pairDialog.querySelectorAll('button:not(#cmPairClose),input'))button.disabled=busy
 }
 async function pairingAction(action){
  if(pairBusy)return
  lockPairing(true)
  try{await action()}
  catch(err){pairHint.textContent=err.message}
  finally{lockPairing(false)}
 }
 async function updateDevice(path,data,message){
  await pairingAction(async()=>{
   await api(path,data)
   if(path==='remote/revoke')clearInvite()
   pairHint.textContent=message
   await sync()
  })
 }
 async function loadInvite(topology='auto'){
  clearInvite()
  pairHint.textContent='Checking how your phone can connect…'
  const inv=await api('remote/pair',{topology})
  if(!pairDialog.open)return
  const local=inv.loopbackOnly&&inv.topology!=='public'
  $('cmPairQr').hidden=$('cmPairCode').hidden=local
  $('cmPairQr').innerHTML=local?'':inv.qr
  $('cmPairCode').textContent=local?'':inv.code.slice(0,3)+' '+inv.code.slice(3)
  approval.checked=Boolean(inv.requireApproval)
  const topoRow=$('cmTopoRow');topoRow.replaceChildren()
  for(const t of inv.topologies||[]){
   const b=document.createElement('button')
   b.type='button';b.className='small'+(t.id===inv.topology?' primary':'')
   b.textContent=t.label
   b.setAttribute('aria-pressed',String(t.id===inv.topology))
   b.onclick=()=>pairingAction(()=>loadInvite(t.id))
   topoRow.append(b)
  }
  topoRow.hidden=topoRow.childElementCount<2
  pairHint.textContent=local
   ?'Only this computer can connect. To pair over Wi-Fi or Tailscale, stop playback first, then restart the server with 247 start --lan and reopen Pair phone.'
   :'Scan this QR code with your phone camera. The invitation expires in five minutes. Keep it private.'
  if(!local)expiryTimer=setTimeout(()=>{
   clearInvite()
   pairHint.textContent='Invitation expired. Reopen Pair phone for a new code.'
  },5*60*1000)
  renderPairingState()
 }
 function renderPairingState(){
  const pend=latest?.pendingApprovals||[]
  const code=$('cmPairCode').textContent.replace(/\s/g,'')
  if(code&&pend.some(request=>request.code===code)){
   clearInvite()
   pairHint.textContent='Check the code on your phone before approving the request.'
  }
  $('cmPendingBox').hidden=!pend.length
  const pList=$('cmPendingList');pList.replaceChildren()
  for(const a of pend){
   const row=document.createElement('div');row.className='cmClip'
   row.innerHTML='<div><strong></strong><small></small></div><div class="cmClipActions"></div>'
   row.querySelector('strong').textContent=a.label+' · Code '+a.code
   row.querySelector('small').textContent='Waiting for your approval ('+a.topology+')'
   const ok=document.createElement('button');ok.className='primary';ok.textContent='Approve'
   ok.onclick=()=>updateDevice('remote/approve',{id:a.id,allow:true},'Phone approved.')
   const no=document.createElement('button');no.textContent='Deny'
   no.onclick=()=>updateDevice('remote/approve',{id:a.id,allow:false},'Pairing request denied.')
   row.querySelector('.cmClipActions').append(ok,no)
   pList.append(row)
  }
  const devs=latest?.pairedRemotes||[]
  $('cmDevicesBox').hidden=!devs.length
  $('cmRevokePhones').hidden=!devs.length&&!pend.length
  const dList=$('cmDevicesList');dList.replaceChildren()
  for(const d of devs){
   const row=document.createElement('div');row.className='cmClip'
   row.innerHTML='<div><strong></strong><small></small></div><div class="cmClipActions"></div>'
   row.querySelector('strong').textContent=d.label+(d.paused?' (Paused)':'')
   row.querySelector('small').textContent=d.topology+' · active '+new Date(d.lastSeen).toLocaleTimeString()
   const pBtn=document.createElement('button');pBtn.textContent=d.paused?'Resume':'Pause'
   pBtn.onclick=()=>updateDevice('remote/device/toggle',{id:d.id},d.paused?'Phone resumed.':'Phone paused.')
   const rBtn=document.createElement('button');rBtn.textContent='Revoke'
   rBtn.onclick=()=>updateDevice('remote/device/revoke',{id:d.id},'Phone disconnected.')
   row.querySelector('.cmClipActions').append(pBtn,rBtn)
   dList.append(row)
  }
  if(pairBusy)lockPairing(true)
 }
 approval.onchange=()=>pairingAction(async()=>{
  const requested=approval.checked
  try{
   const result=await api('remote/settings',{requireApproval:requested})
   approval.checked=result.requireApproval
  }catch(err){
   approval.checked=!requested
   throw err
  }
  pairHint.textContent=approval.checked?'New phones need approval.':'New phones can connect with a valid invitation.'
  await sync()
 })
 $('cmPairPhone').onclick=()=>{
  if(pairDialog.open)return
  $('cmTopoRow').hidden=true
  approval.checked=Boolean(latest?.requireRemoteApproval)
  renderPairingState()
  pairDialog.showModal()
  return pairingAction(()=>loadInvite())
 }
 $('cmRevokePhones').onclick=()=>{
  if(!confirm('Disconnect all paired phones? They will need to pair again.'))return
  return updateDevice('remote/revoke',{},'All phones disconnected. Reopen Pair phone for a new code.')
 }

 // Post-Edit Enhance Episode Drawer (Shopping / Affiliate Drops / Chapters / Callouts)
 $('cmEnhClose').onclick=()=>$('cmEnhanceDialog').close()
 $('cmAirForm').onsubmit=async e=>{
  e.preventDefault()
  const id=editingVideoId,airDate=$('cmAirDate').value
  try{
   await api('air-date',{id,airDate})
   if(id===editingVideoId)$('cmAirMsg').textContent=airDate?'Original air date saved.':'Original air date removed.'
   await sync()
  }catch(err){$('cmAirMsg').textContent=err.message}
 }
 function renderCueList(){
  const list=$('cmCueList');list.replaceChildren()
  const cues=latest?.cues?.[editingVideoId]||[]
  if(!cues.length){
   const p=document.createElement('p');p.className='cmSub';p.textContent='No timed cues yet.'
   list.append(p);return
  }
  for(const c of cues){
   const row=document.createElement('div');row.className='cmClip'
   const info=document.createElement('div')
   const st=document.createElement('strong')
   const iconName=c.type==='product'?'bag':c.type==='chapter'?'pin':'message'
   st.append(ico(iconName,13),document.createTextNode(' '+c.title))
   const details=[
    'At '+c.atSec+'s for '+c.durationSec+'s',
    c.price,
    c.code?'CODE '+c.code:'',
    c.affiliate?.isAffiliate?c.affiliate.networkLabel:'',
    c.clicks?c.clicks+' click'+(c.clicks===1?'':'s'):''
   ].filter(Boolean)
   const sm=document.createElement('small');sm.textContent=details.join(' · ')
   info.append(st,sm)
   const acts=document.createElement('div');acts.className='cmClipActions'
   const pinBtn=document.createElement('button');pinBtn.textContent='Pin live now';pinBtn.className='primary'
   pinBtn.onclick=async()=>{
    try{await api('cues/pin',{cueId:c.id,seconds:120});$('cmCueMsg').textContent='Pinned “'+c.title+'” on the TV guide and OBS overlay.';await sync()}
    catch(e){$('cmCueMsg').textContent=e.message}
   }
   const delBtn=document.createElement('button');delBtn.textContent='Delete'
   delBtn.onclick=async()=>{
    const videoId=editingVideoId
    try{
     const res=await api('cues/delete',{videoId,cueId:c.id})
     await sync()
     if(res.removed)showUndo('Deleted cue “'+res.removed.title+'”',()=>api('cues/restore',{videoId,cue:res.removed}))
    }catch(e){$('cmCueMsg').textContent=e.message}
   }
   acts.append(pinBtn,delBtn)
   row.append(info,acts);list.append(row)
  }
 }
 $('cmCueForm').onsubmit=async e=>{
  e.preventDefault()
  const save=$('cmSaveCue')
  if(save.disabled)return
  const videoId=editingVideoId,type=$('cmCueType').value,product=type==='product'
  const cue={
   videoId,type,atSec:$('cmCueAt').valueAsNumber,durationSec:$('cmCueDur').valueAsNumber,
   title:$('cmCueTitle').value.trim(),note:$('cmCueNote').value.trim(),
   url:$('cmCueUrl').value.trim(),isAffiliate:$('cmCueIsAff').checked,
   price:product?$('cmCuePrice').value.trim():'',code:product?$('cmCueCode').value.trim():''
  }
  save.disabled=true
  try{
   $('cmCueMsg').textContent='Saving cue…'
   if(product){
    const tracked=await api('hotspots/track',{
     videoId,concept:$('cmCueConcept').value.trim(),point:{x:pinX,y:pinY},
     atSec:cue.atSec,durationSec:cue.durationSec
    })
    cue.hotspot=tracked.hotspot
   }
   const res=await api('cues',cue)
   if(videoId===editingVideoId){
    resetCue()
    $('cmCueMsg').textContent='Cue saved.'+(res.cue?.affiliate?.tagInjected?' Amazon tag applied.':'')
    $('cmCueDetails').querySelector('summary').focus()
   }
   await sync()
  }catch(err){if(videoId===editingVideoId)$('cmCueMsg').textContent=err.message}
  finally{save.disabled=false}
 }

 $('cmObsPreset').onchange=()=>$('cmOverlayStatus').textContent=''
 $('cmCopyOverlay').onclick=async()=>{
  const qs=$('cmObsPreset')?.value||'overlay=1&safe=twitch'
  const url=location.origin+'/watch?'+qs
  try{await navigator.clipboard.writeText(url);$('cmOverlayStatus').textContent='Copied the OBS Browser Source URL.'}
  catch{$('cmOverlayStatus').textContent='Copy this URL into OBS: '+url}
 }

 $('cmScanLib').onclick=async()=>{
  try{
   const r=await fetch('/api/library')
   const d=await r.json()
   if(!r.ok)throw Error(d.error||'Library unavailable')
   const box=$('cmLibFiles');box.replaceChildren()
   for(const f of d.files||[]){
    const row=document.createElement('div');row.className='cmClip'
    row.innerHTML='<div><strong></strong><small></small></div>'
    row.querySelector('strong').textContent=f.name
    row.querySelector('small').textContent=(f.size/1e6).toFixed(1)+' MB · '+Math.round(f.duration/60)+'m · '+(f.compatible?'Instant stream-copy':'Auto-Conform ready')
    const btn=document.createElement('button');btn.textContent='Attach';btn.className='small'
    btn.onclick=async()=>{
     try{
      const result=await api('library/attach',{relPath:f.relPath,rootIndex:0})
      $('cmMediaMsg').textContent=(result.conforming?'Preparing ':result.linked?'Linked ':'Copied ')+f.name
      await sync()
     }
     catch(err){$('cmMediaMsg').textContent=err.message}
    }
    row.append(btn);box.append(row)
   }
  }catch(err){$('cmMediaMsg').textContent=err.message}
 }

 $('cmSampleBtn').onclick=()=>$('sample')?.click()
 $('cmLocalTestBtn').onclick=()=>$('test')?.click()
 $('cmGoLiveBtn').onclick=()=>$('start')?.click()
 $('cmStopBtn').onclick=()=>$('stop')?.click()


 let savedSettings,savedTiming,clipRevision,clipControls
 function clipRow(v,busy,index){
   const item=document.createElement('div');item.className='cmClip'
   item.dataset.clip=v.id
   if(v.id===playingId)item.setAttribute('aria-current','true')
   const pos=document.createElement('span');pos.className='cmIndex'
   pos.textContent=String(index+1).padStart(2,'0')
   const meta=document.createElement('button')
   meta.className='cmTrack'
   meta.onclick=()=>preview(v)
   meta.title='Preview '+v.name
   meta.disabled=!!v.quarantined
   const strong=document.createElement('strong');strong.textContent=v.name
   const cueCount=(latest.cues?.[v.id]||[]).length
   const small=document.createElement('small')
   small.textContent=v.quarantined?'Unavailable · check library':clock(v.duration)+' · '+(v.size/1e6).toFixed(1)+' MB'+(cueCount?' · '+cueCount+' cue(s)':'')+(v.hasCaptions?' · CC':'')+(v.airDate?' · '+v.airDate:'')
   const fileInfo=v.lastAiredAt?'Last sent '+new Date(v.lastAiredAt).toLocaleString():'No broadcasts recorded'
   const rating=latest.ratings?.[v.id]
   if(rating)small.append(' · ',ico('starFill',10),' '+rating.avg.toFixed(1)+' ('+rating.count+')')
   const text=document.createElement('span')
   text.append(strong,small)
   meta.append(ico('play',16),text)
   const more=document.createElement('button')
   more.className='cmEllipsis'
   more.append(ico('more',19))
   more.setAttribute('aria-haspopup','dialog')
   more.setAttribute('aria-label','Options for '+v.name)
   const acts=document.createElement('div');acts.className='cmClipActions'
   const enhBtn=document.createElement('button')
   enhBtn.append(ico('sliders',17),document.createTextNode(' Edit episode'))
   enhBtn.title='Original air date, drops, cues and captions'
   enhBtn.onclick=()=>{
    $('cmAirDate').value=v.airDate||''
    $('cmAirDate').max=new Date().toISOString().slice(0,10)
    $('cmAirMsg').textContent='Shown on the TV guide and OBS overlay. Clear the date and save to remove it.'
    editingVideoId=v.id
    $('cmEnhTitle').textContent=v.name
    $('cmStageVideo').src='/video/'+v.id
    $('cmCueMsg').textContent=''
    $('cmCueAt').max=Math.max(0,Math.ceil(v.duration)-1)
    $('cmCueDur').defaultValue=Math.min(60,Math.max(5,Math.floor(v.duration)))
    resetCue()
    $('cmCcStatus').textContent=v.hasCaptions?'Captions · '+v.captionCount+(v.captionCount===1?' line':' lines'):'Captions · .vtt or .srt'
    renderCueList();$('cmEnhanceDialog').showModal()
   }
   const scanBtn=document.createElement('button');scanBtn.append(ico('pulse',17),'Scan for breaks');scanBtn.disabled=busy||latest.armed||!latest.tools
   scanBtn.title=scanBtn.disabled?'Stop playback, pause Autopilot and check FFmpeg first.':'Review silence and still pictures before trimming a copy.'
   scanBtn.onclick=()=>reviewRecording(v)
   const delBtn=document.createElement('button');delBtn.append(ico('remove',17),'Remove');delBtn.disabled=busy||!!latest.armed
   delBtn.onclick=async()=>{
    let res
    try{res=await api('remove',{id:v.id,soft:true})}
    catch(err){$('cmMediaMsg').textContent=err.message;return}
    await sync()
    if(res.undoId){
     const id=res.undoId
     showUndo('Removed “'+v.name+'”',()=>api('restore',{id}))
    }
   }
   const shift=(label,down)=>{
    const btn=document.createElement('button')
    btn.append(ico(down?'down':'up',17),label)
    const index=latest.videos.findIndex(x=>x.id===v.id)
    btn.disabled=studioLocks(latest,roomUpload).queueLocked||(down?index===latest.videos.length-1:index===0)
    btn.onclick=async()=>{
     try{await api('move',{id:v.id,down});await sync();notify('Playlist order updated');mounted(v.id)?.querySelector('.cmEllipsis').focus()}
     catch(err){$('cmMediaMsg').textContent=err.message}
    }
    return btn
   }
   more.onclick=()=>{
    $('cmActionsTitle').textContent=v.name
    $('cmFileInfo').textContent=fileInfo+(busy||latest.armed?' · Stop playback and pause Autopilot to scan or remove.':'')
    acts.replaceChildren(enhBtn,scanBtn,shift('Move up',false),shift('Move down',true),delBtn)
    $('cmActionList').replaceChildren(acts)
    $('cmActions').showModal()
   }
   acts.addEventListener('click',e=>{if(e.target.closest('button'))$('cmActions').close()},true)
   item.append(pos,meta,more)
   return item
 }

 function render(s){
  const running=s.jobs?.length>0
  const busy=running||!!s.importing
  $('cmLibBox').hidden=!s.libraryRoots?.length
  const settings=JSON.stringify(s.settings)
  if(savedSettings!==settings){
   savedSettings=settings
  if(document.activeElement!==$('cmName'))$('cmName').value=s.settings?.channelName||''
  if(document.activeElement!==$('cmMainUrl'))$('cmMainUrl').value=s.settings?.mainChannelUrl||''
  if(document.activeElement!==$('cmChatLogin'))$('cmChatLogin').value=s.settings?.chatVotingChannel||''
  if(document.activeElement!==$('cmKickLogin'))$('cmKickLogin').value=s.settings?.kickChatChannel||''
  if(document.activeElement!==$('cmYtChatId'))$('cmYtChatId').value=s.settings?.youtubeLiveChatId||''
  if(document.activeElement!==$('cmAmazonTag'))$('cmAmazonTag').value=s.settings?.amazonTag||''
  if(document.activeElement!==$('cmAmazonGeo')){
   const geo=s.settings?.amazonGeoTags||{}
   $('cmAmazonGeo').value=Object.entries(geo).map(([k,v])=>k+'='+v).join(', ')
  }
  if(document.activeElement!==$('cmUtmSource'))$('cmUtmSource').value=s.settings?.utmSource||''
  }
  const hubSt=s.chatHubStatus||{}
  const hubParts=Object.entries(hubSt).filter(([,v])=>v).map(([k,v])=>k.toUpperCase()+': '+v)
  $('cmChatHubStatus').textContent=hubParts.length?'Live chat listeners — '+hubParts.join(' · '):''

  // Render Sponsor & Affiliate Gear Rotator
  const rot=s.rotator||{enabled:false,intervalMinutes:10,durationSec:30,slots:[]}

  const timing=JSON.stringify([rot.enabled,rot.intervalMinutes,rot.durationSec])
  if(savedTiming!==timing){
   savedTiming=timing
   $('cmRotEnabled').checked=Boolean(rot.enabled)
   if(document.activeElement!==$('cmRotMin'))$('cmRotMin').value=rot.intervalMinutes||10
   if(document.activeElement!==$('cmRotSec'))$('cmRotSec').value=rot.durationSec||30
  }
  const rotList=$('cmRotList')
  $('cmRotFire').disabled=!rot.slots?.length
  if(!rot.slots?.length){
   const p=document.createElement('p');p.className='cmSub';p.textContent='Add a sponsor to show it here and track views and clicks.'
   rotList.replaceChildren(p)
  }else{
   // Update counters in place. Replacing a focused Show or Delete button
   // on every state change interrupts keyboard and pointer interaction.
   const ids=new Set(rot.slots.map(sl=>sl.id))
   for(const row of [...rotList.children])if(!ids.has(row.dataset.slot))row.remove()
   for(const [index,sl] of rot.slots.entries()){
    const imp=sl.impressions||0,clk=sl.clicks||0
    const ctr=imp>0?((clk/imp)*100).toFixed(1)+'%':'0.0%'
    const regStr=Object.entries(sl.clicksByRegion||{}).map(([r,c])=>r+':'+c).join(' ')
    const stats=[imp+' impression'+(imp===1?'':'s'),clk+' click'+(clk===1?'':'s'),ctr+' CTR',regStr?'Regions: '+regStr:'',sl.affiliate?.disclosureBadge].filter(Boolean).join(' · ')
    const current=rotList.children[index]
    if(current?.dataset.slot===sl.id){
     const counts=current.querySelector('small')
     if(counts.textContent!==stats)counts.textContent=stats
     continue
    }
    const row=document.createElement('div');row.className='cmClip';row.dataset.slot=sl.id
    const meta=document.createElement('div')
    const st=document.createElement('strong')
    st.append(ico('megaphone',13),document.createTextNode(' '+(sl.brand?sl.brand+' · ':'')+sl.title))
    const sm=document.createElement('small')
    sm.textContent=stats
    meta.append(st,sm)
    const acts=document.createElement('div');acts.className='cmClipActions'
    const fireBtn=document.createElement('button');fireBtn.className='primary';fireBtn.textContent='Show now'
    fireBtn.onclick=async()=>{
     try{await api('sponsors/trigger',{slotId:sl.id});$('cmRotMsg').textContent='Showing “'+sl.title+'” on the TV guide and OBS overlay.';await sync()}
     catch(err){$('cmRotMsg').textContent=err.message}
    }
    const delBtn=document.createElement('button');delBtn.textContent='Delete'
    delBtn.onclick=async()=>{
     let res
     try{res=await api('sponsors/delete',{id:sl.id})}
     catch(err){$('cmRotMsg').textContent=err.message;return}
     await sync()
     if(res.removed){
      const savedSlot=res.removed
      showUndo('Deleted sponsor slot “'+savedSlot.title+'”',()=>api('sponsors/restore',{slot:savedSlot}))
     }
    }
    acts.append(fireBtn,delBtn)
    row.append(meta,acts)
    rotList.insertBefore(row,current||null)
   }
   while(rotList.childElementCount>rot.slots.length)rotList.lastElementChild.remove()
  }

  const controls=JSON.stringify([busy,s.armed,s.tools])
  const delta=s.libraryDelta
  const partial=controls===clipControls&&delta&&delta.base===clipRevision&&!delta.order.length
  const rebuild=!partial&&(!s.libraryRevision||clipRevision!==s.libraryRevision||controls!==clipControls)
  if(rebuild||partial&&delta.videos.length){
   $('cmRotation').hidden=!s.videos?.length
   const {seconds,unplayed}=playlistTotals(s.videos)
   $('cmRotation').textContent=unplayed?unplayed+' never aired':'All aired'
   const n=s.videos.length
   $('cmCount').textContent=String(n)
   $('cmTotal').textContent=clock(seconds)+' loop'
   $('cmStats').hidden=!n
   $('cmDrop').hidden=!!n
   $('cmFilterWrap').hidden=n<5
   if(n<5)$('cmFilter').value=''
  }
  if(rebuild||partial){
   drawPlaylist(partial?delta:null)
   if($('cmActions').open)$('cmActions').close()
  }
  clipRevision=s.libraryRevision
  clipControls=controls

  const epgBox=$('cmEpgBlocks');epgBox.replaceChildren()
  for(const b of s.epg?.blocks||[]){
   const card=document.createElement('div');card.className='cmEpgBlock'
   card.style.setProperty('--accent',b.accent||'#b398ff')
   const st=document.createElement('strong');st.textContent=b.name
   const sm=document.createElement('small');sm.textContent=String(b.startHour).padStart(2,'0')+':00 – '+String(b.endHour).padStart(2,'0')+':00 · '+b.rule
   card.append(st,sm);epgBox.append(card)
  }

  const outs=$('cmOutputs');outs.replaceChildren()
  for(const o of s.outputs||[]){
   const pill=document.createElement('div');pill.className='cmPill'
   pill.append(ico('lock',12),document.createTextNode(' '+o.name))
   if(!busy&&!s.armed){
    const x=document.createElement('button');x.textContent='×';x.title='Remove '+o.name;x.setAttribute('aria-label',x.title)
    x.onclick=async()=>{if(!confirm('Remove '+o.name+' from your destinations? You’ll need its stream key to reconnect.'))return;try{await api('drop',{id:o.id});$('cmOutMsg').textContent='Destination removed.';await sync()}catch(e){$('cmOutMsg').textContent=e.message}}
    pill.append(x)
   }
   outs.append(pill)
  }

  if($('cmEnhanceDialog').open&&editingVideoId)renderCueList()
 }

 function renderPlayback(s){
  const running=s.jobs?.length>0
  const busy=running||!!s.importing
  const poll=s.audience?.poll
  $('cmStartPoll').hidden=!!poll
  $('cmApplyPoll').hidden=!poll
  $('cmClosePoll').hidden=!poll
  const tally=$('cmPollTally')
  tally.hidden=!poll
  if(poll){
   const [a,b]=poll.options
   const results='Live vote ('+poll.totalVotes+'): 1. '+a.name+' ('+a.pct+'%) vs 2. '+b.name+' ('+b.pct+'%)'+(poll.closes?' · closes '+new Date(poll.closes).toLocaleTimeString():'')+(s.chatVoterStatus?' · Chat · '+s.chatVoterStatus:'')
   if(tally.textContent!==results)tally.textContent=results
  }else if(tally.textContent)tally.textContent=''
  const hasVideo=!!s.videos?.length
  $('cmBumper').hidden=!hasVideo||busy
  $('cmSampleBtn').disabled=false
  $('cmSampleBtn').hidden=hasVideo||busy||s.armed||!s.tools
  $('cmLocalTestBtn').hidden=running||!hasVideo||s.armed
  $('cmGoLiveBtn').hidden=running||!hasVideo||!s.outputs?.length||s.armed
  $('cmLocalTestBtn').disabled=$('test').disabled
  $('cmGoLiveBtn').disabled=$('start').disabled
  $('cmStopBtn').hidden=!running&&!s.armed
  const failed=s.jobs?.some(j=>j.status==='failed')
  const testing=s.mode==='test'
  $('cmLiveHeadline').textContent=running?(failed?'Playback needs attention':testing?'Private test in progress':$('step').textContent):
   s.armed?'Autopilot armed':!s.tools?'FFmpeg required':s.importing?'Importing video':!hasVideo?'Your preview will appear here':!s.outputs?.length?'Ready for a private test':'Review your channel'
  $('cmLiveSub').textContent=s.youtubeWarning||((running&&!testing)||failed||!s.tools||s.armed?$('why').textContent:
   running?'Playing privately on this server. Stop the test to edit destinations or go live.':
   !hasVideo?'Add a video or play the sample before connecting a destination.':
   !s.outputs?.length?'Test your playlist privately or connect a destination to go live.':'Check your playlist and destinations before going live.')
 }


 async function sync(){await pollState()}
 document.addEventListener('channelstate',e=>render(e.detail))
 $('cmRetry').onclick=async()=>{
  $('cmRetry').disabled=true
  $('cmRetry').textContent='Connecting…'
  try{await sync()}finally{$('cmRetry').disabled=false;$('cmRetry').textContent='Retry connection'}
 }
 document.addEventListener('channeloffline',()=>{
  online=false
  $('cmRetry').hidden=false
  host.querySelector('.cmGrid').classList.add('cmUnavailable')
  if(latest)roomView(latest)
  else{
   $('cmServer').textContent='Reconnecting'
   $('cmServer').dataset.online='false'
   $('cmAir').textContent='Disconnected'
   $('cmAir').dataset.tone='warn'
  }
  const sending=latest?.mode==='broadcast'
  $('cmOutputHealth').hidden=true
  $('cmOutHint').hidden=false
  $('cmConnectors').hidden=true
  $('cmOutHint').textContent=sending?'Connection lost. Check delivery in each platform preview.':'Waiting for the server to reconnect.'
  $('cmLiveHeadline').textContent=latest?'Connection lost':'Server unavailable'
  $('cmLiveSub').textContent='Retrying automatically. '+(sending?'Check your platform preview for delivery.':'Check that 247ctrl is running and you can reach the server.')
  $('cmLocalTestBtn').disabled=$('cmGoLiveBtn').disabled=$('cmSampleBtn').disabled=true
 })
 new MutationObserver(()=>{$('cmNotice').textContent=$('info').textContent}).observe($('info'),{childList:true})
})()
