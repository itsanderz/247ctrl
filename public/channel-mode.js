;(()=>{
 const host=document.getElementById('channelMode')
 const switcher=document.getElementById('modeSwitch')
 if(!host||!switcher)return

 const svg=(name,size=14)=>window.Ico?window.Ico.svg(name,size):''
 const ico=(name,size=13)=>window.Ico?window.Ico.el(name,size):document.createTextNode('')

 const stored=localStorage.getItem('247_ui_mode')
 const startChannel=stored?stored==='channel':true
 function setMode(channel){
  document.body.classList.toggle('channelMode',channel)
  switcher.querySelector('[data-uimode="channel"]').ariaPressed=String(channel)
  switcher.querySelector('[data-uimode="studio"]').ariaPressed=String(!channel)
  localStorage.setItem('247_ui_mode',channel?'channel':'studio')
 }
 function route(){
  const target=document.getElementById(location.hash.slice(1))
  if(!target)return
  if(target.closest('#canvas,#pilot,#history,#samples,.plans')){
   setMode(false)
   target.scrollIntoView()
  }
 }
 switcher.querySelectorAll('button').forEach(b=>b.onclick=()=>{
  if(location.hash)history.replaceState(null,'',location.pathname+location.search)
  setMode(b.dataset.uimode==='channel')
 })
 window.addEventListener('hashchange',route)
 setMode(startChannel)
 route()

 host.innerHTML=`
 <section class="cmCard cmControl">
  <div class="cmRow" style="justify-content:space-between">
   <div><h3 id="cmLiveHeadline">Ready for your first channel</h3><p class="cmSub" id="cmLiveSub">Start with a private test—nothing goes public until you review and confirm.</p></div>
   <div class="cmRow">
    <button type="button" id="cmSampleBtn" class="primary" hidden>Try private demo</button>
    <button type="button" id="cmLocalTestBtn">Test privately</button>
    <button type="button" id="cmGoLiveBtn" class="primary">Review stream</button>
    <button type="button" id="cmStopBtn" hidden style="background:#ffad99;color:#260800">Stop stream</button>
   </div>
  </div>

  <p id="cmNotice" class="cmStatus" role="status"></p>
 </section>
 <div class="cmGrid">
  <section class="cmCard">

   <h3>1 · Add videos</h3>
   <p class="cmSub">Build your loop from your own files or public Twitch replays.</p>
   <div class="cmDrop" id="cmDrop">
    <strong>Drop a video here</strong>
    <div class="cmRow">
     <label class="button primary" style="margin:0;height:40px">Choose video<input type="file" id="cmFile" accept="video/*" hidden></label>
    </div>
   </div>
   <form id="cmTwitchForm" class="cmRow">
    <input type="url" id="cmTwitchUrl" aria-label="Twitch replay URL" placeholder="Twitch replay URL" required>
    <button type="submit">Import VOD</button>
   </form>
   <div id="cmLibBox" hidden>
    <div class="cmRow"><strong style="font-size:13px">Mounted local library</strong><button type="button" id="cmScanLib" class="small">Scan folder</button></div>
    <div id="cmLibFiles" class="cmClips" style="margin-top:8px"></div>
   </div>
   <div id="cmClips" class="cmClips"></div>
   <p class="cmStatus" id="cmMediaMsg" role="status"></p>
     <button id="cmBumper" type="button">+ Generate “Up Next” bumper</button>
  </section>

   <section class="cmCard">

    <h3>2 · Choose where to stream</h3>
    <p class="cmSub">Connect one or both channels. You’ll review before sending video.</p>
    <div class="cmPlatGrid">
     <form class="cmPlat" data-preset-form="twitch">
      <div class="cmPlatHead"><svg viewBox="0 0 24 24" fill="none"><path fill="#9146FF" d="M4.2 2L2 5.7v14.1h5.1V23l3.2-3.2h4.1L22 12.2V2H4.2z"/><path fill="#fff" d="M6.4 4.1h13.5v7.1l-3.4 3.4h-4.9l-2.9 2.9v-2.9H6.4V4.1z"/><path fill="#9146FF" d="M11.7 7.2h1.8v4.8h-1.8zm4.5 0H18v4.8h-1.8z"/></svg>Twitch 24/7</div>
      <input type="password" autocomplete="off" aria-label="Twitch stream key" placeholder="Paste Twitch stream key" required>
      <button type="submit">Connect Twitch</button>
     </form>
     <form class="cmPlat" data-preset-form="youtube">
      <div class="cmPlatHead"><svg viewBox="0 0 24 24" fill="none"><rect y="4" width="24" height="16" rx="4.5" fill="#FF0935"/><path fill="#fff" d="M9.8 8.3v7.4l6.5-3.7-6.5-3.7z"/></svg>YouTube Live</div>
      <input type="password" autocomplete="off" aria-label="YouTube stream key" placeholder="Paste YouTube stream key" required>
      <button type="submit">Connect YouTube</button>
     </form>
    </div>
    <div class="cmPills" id="cmOutputs"></div>
    <p class="cmStatus" id="cmOutMsg" role="status"></p>
   </section>
 </div>

 <div class="cmTools">
<details class="cmTool"><summary>Channel identity, chat &amp; affiliate links</summary><div class="cmPanel">    <form id="cmSettingsForm" style="display:grid;gap:10px">
     <div class="cmRow">
      <input id="cmName" maxlength="60" placeholder="Channel name (e.g. After Hours)">
      <input id="cmMainUrl" type="url" maxlength="160" placeholder="Main live URL (https://twitch.tv/you)">
     </div>
     <div class="cmRow">
      <input id="cmChatLogin" maxlength="25" placeholder="Twitch chat (!vote, !rate 1-5)">
      <input id="cmKickLogin" maxlength="36" placeholder="Kick slug or chatroom ID">
     </div>
     <div class="cmRow">
      <input id="cmYtChatId" maxlength="140" placeholder="YouTube Video ID or Live Chat ID">
      <input id="cmAmazonTag" maxlength="40" placeholder="Amazon US tag (e.g. mychannel-20)">
     </div>
     <div class="cmRow">
      <input id="cmAmazonGeo" maxlength="180" placeholder="Geo Amazon tags (e.g. UK=tag-21, DE=tag-21, CA=tag-20)">
      <input id="cmUtmSource" maxlength="32" placeholder="UTM source (e.g. 247ctrl)" style="max-width:160px">
      <button type="submit">Save channel</button>
     </div>
    </form>
    <p class="cmStatus" id="cmSettingsStatus" role="status"></p>
    <p class="cmStatus" id="cmChatHubStatus" role="status"></p>
</div></details>
<details class="cmTool"><summary>Viewer votes &amp; OBS overlays</summary><div class="cmPanel">    <div class="cmRow">
     <button type="button" id="cmStartPoll">Open viewer vote</button>
     <button type="button" id="cmApplyPoll" hidden>Apply vote winner</button>
     <button type="button" id="cmClosePoll" hidden>Close vote</button>
    </div>
    <p class="cmStatus" id="cmPollStatus" role="status"></p>
    <div class="cmLinks">
     <a class="button" href="/watch" target="_blank">Live TV Guide &amp; EPG ↗</a>
     <select id="cmObsPreset" aria-label="OBS Overlay safe-zone preset" style="height:36px;padding:0 10px;border-radius:9px;background:#15141e;border:1px solid #353344;color:#fff;font-size:12.5px">
      <option value="overlay=1&safe=twitch">OBS: Twitch Safe</option>
      <option value="overlay=1&safe=youtube">OBS: YouTube Safe</option>
      <option value="overlay=1&safe=both&scale=1.25&cc=1">OBS: Dual 4K + CC</option>
      <option value="overlay=1">OBS: Standard</option>
     </select>
     <button type="button" id="cmCopyOverlay" title="Safe-zone presets clear Twitch hover bars and YouTube seek bars">Copy OBS URL</button>
    </div>
</div></details>
<details class="cmTool"><summary>24-hour schedule &amp; TV guide</summary><div class="cmPanel">  <div class="cmEpgRow" id="cmEpgBlocks"></div>
<div class="cmLinks">     <a class="button" href="/epg.xml" target="_blank">XMLTV feed ↗</a>
     <a class="button" href="/api/manifest" download="channel.247.json">Export manifest ↓</a>
</div></div></details>
<details class="cmTool"><summary>Sponsors &amp; rotation timing</summary><div class="cmPanel">   <div class="cmRow">
    <label style="display:inline-flex;align-items:center;gap:6px;font-size:13px;color:#d2cde4;cursor:pointer">
     <input type="checkbox" id="cmRotEnabled" style="flex:none;min-width:0;width:16px;height:16px;margin:0;accent-color:#b398ff">Auto-rotate every
    </label>
    <input id="cmRotMin" type="number" min="1" max="60" value="10" aria-label="Rotation interval in minutes" style="max-width:74px;height:36px">
    <span style="font-size:12.5px;color:#a8a4bc">min for</span>
    <input id="cmRotSec" type="number" min="10" max="180" value="30" aria-label="Display duration in seconds" style="max-width:74px;height:36px">
    <span style="font-size:12.5px;color:#a8a4bc">s</span>
    <button type="button" id="cmRotSave" class="small">Save timing</button>
    <button type="button" id="cmRotFire" class="small primary">Fire next now</button>
    <a class="button small" href="/api/sponsors/report.csv" download="247-brand-report.csv">${svg('download',13)} Brand CSV</a>
   </div>
  <form id="cmRotForm" class="cmRow" style="margin-top:10px">
   <input id="cmSpBrand" maxlength="60" placeholder="Brand (e.g. Elgato)">
   <input id="cmSpTitle" required maxlength="80" placeholder="Offer or gear title (e.g. Key Light Air)">
   <input id="cmSpPrice" maxlength="24" placeholder="Price ($129)" style="max-width:110px">
   <input id="cmSpCode" maxlength="32" placeholder="Code" style="max-width:110px">
   <input id="cmSpUrl" type="url" maxlength="240" placeholder="https://amazon.com/dp/... or sponsor link">
   <button type="submit" class="primary">Add slot</button>
  </form>
  <div id="cmRotList" class="cmClips" style="margin-top:10px"></div>
  <p class="cmStatus" id="cmRotMsg" role="status"></p>
</div></details>

 </div>
 <div class="cmRow cmUtilities">
     <button type="button" id="cmPairPhone">${svg('phone',14)} Pair phone</button>
     <button type="button" id="cmDaylightBtn" aria-pressed="false" title="Toggle Daylight High-Contrast Mode">${svg('contrast',14)} Daylight</button>
     <button type="button" id="cmShortcutsBtn" title="Keyboard shortcuts (?)">${svg('keyboard',14)} Shortcuts</button>
     <button type="button" id="cmFeedbackBtn" title="Send feedback or report a bug/crash">${svg('bug',14)} Feedback / Bug</button>
     <a class="button" href="/community" target="_blank">Updates ↗</a>
</div>
 <dialog id="cmFeedbackDialog" aria-labelledby="cmFbTitle" style="width:min(540px,94vw);padding-bottom:28px">
  <button class="close icon" type="button" id="cmFbClose" aria-label="Close">×</button>
  <div class="eyebrow">Community · Feedback &amp; Crash Reporter</div>
  <h2 id="cmFbTitle">Send Feedback or Report a Bug</h2>
  <p class="cmSub">All diagnostic bundles are 100% sanitized (zero stream keys, passwords, or private filenames).</p>
  <form id="cmFbForm" style="display:grid;gap:10px;margin-top:12px">
   <div class="cmRow">
    <select id="cmFbKind" style="height:40px;line-height:1.2;background:#111116;border:1px solid #353344;border-radius:9px;color:#fff;padding:0 12px;width:auto;min-width:190px">
     <option value="Bug">Bug / Crash Report</option>
     <option value="Idea">Feature Request</option>
     <option value="Feedback">General Feedback</option>
     <option value="Sponsorship">Sponsorship</option>
    </select>
    <input id="cmFbEmail" type="email" maxlength="254" placeholder="Optional email for reply">
   </div>
   <textarea id="cmFbMsg" required minlength="8" maxlength="1500" rows="3" placeholder="Describe what happened, what you expected, or what would make 247ctrl 10x better…" style="width:100%;padding:10px 12px;border-radius:10px;background:#111116;border:1px solid #353344;color:#fff;font:inherit"></textarea>
   <label style="display:inline-flex;align-items:center;gap:8px;font-size:13px;color:#c9c5dc;cursor:pointer">
    <input type="checkbox" id="cmFbAttach" checked style="flex:none;min-width:0;width:16px;height:16px;margin:0;accent-color:#b398ff">Include sanitized system diagnostics (zero secrets)
   </label>
   <div class="cmRow" style="justify-content:space-between">
    <button type="submit" class="primary">Submit Report</button>
    <div class="cmRow">
     <button type="button" id="cmCopyCrash" class="small">${svg('copy',12)} Copy Crash Bundle</button>
     <a class="button small" href="https://github.com/itsanderz/247ctrl/issues/new?template=crash.yml" target="_blank" rel="noopener">GitHub Crash Issue ↗</a>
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
  <div class="eyebrow">Keyboard Navigation</div>
  <h2 id="cmShortTitle">Studio Shortcuts</h2>
  <div class="cmCueList" style="margin-top:10px">
   <div class="cmClip"><div><strong>Toggle Channel / Studio mode</strong></div><kbd style="font:600 12px Mono,monospace;padding:3px 8px;border-radius:6px;background:#222030;border:1px solid #3c3852">C</kbd></div>
   <div class="cmClip"><div><strong>Open Phone Remote QR Pairing</strong></div><kbd style="font:600 12px Mono,monospace;padding:3px 8px;border-radius:6px;background:#222030;border:1px solid #3c3852">P</kbd></div>
   <div class="cmClip"><div><strong>Fire next Sponsor / Gear Slate</strong></div><kbd style="font:600 12px Mono,monospace;padding:3px 8px;border-radius:6px;background:#222030;border:1px solid #3c3852">R</kbd></div>
   <div class="cmClip"><div><strong>Open Live TV Guide (/watch)</strong></div><kbd style="font:600 12px Mono,monospace;padding:3px 8px;border-radius:6px;background:#222030;border:1px solid #3c3852">W</kbd></div>
   <div class="cmClip"><div><strong>Show this shortcuts guide</strong></div><kbd style="font:600 12px Mono,monospace;padding:3px 8px;border-radius:6px;background:#222030;border:1px solid #3c3852">?</kbd></div>
  </div>
 </dialog>


 <dialog id="cmPairDialog" aria-labelledby="cmPairTitle" style="width:min(540px,94vw)">
  <button class="close icon" type="button" id="cmPairClose" aria-label="Close">×</button>
  <div class="eyebrow">Sharing &amp; Access · Fragment-Safe Zero-Trust Pairing</div>
  <h2 id="cmPairTitle">Pair your phone in 5 seconds</h2>
  <p class="cmSub">Secrets stay in the URL fragment (never in proxy logs). Unpaired devices on Wi-Fi are blocked automatically.</p>
  <div class="cmRow" id="cmTopoRow" style="margin-top:10px"></div>
  <div style="text-align:center"><div class="cmQrBox" id="cmPairQr"></div></div>
  <div class="cmCode" id="cmPairCode"></div>
  <p class="cmSub" id="cmPairHint" style="text-align:center"></p>
  <label style="display:flex;align-items:center;gap:9px;margin-top:12px;padding:10px 12px;border-radius:10px;background:#171522;border:1px solid #332e48;font-size:13.5px;cursor:pointer">
   <input type="checkbox" id="cmReqApproval" style="flex:none;min-width:0;width:16px;height:16px;margin:0;accent-color:#b398ff">
   <span><strong>${svg('shield',14)} Stream-Safe Mode:</strong> Require my approval before any new phone connects</span>
  </label>
  <div id="cmPendingBox" hidden style="margin-top:12px"><strong style="font-size:12px;font-family:Mono,monospace;color:#ffcb94">PENDING APPROVAL</strong><div id="cmPendingList" class="cmCueList"></div></div>
  <div id="cmDevicesBox" hidden style="margin-top:12px"><strong style="font-size:12px;font-family:Mono,monospace;color:#c9b6ff">PAIRED DEVICES</strong><div id="cmDevicesList" class="cmCueList"></div></div>
  <div class="cmRow" style="justify-content:space-between;margin-top:16px">
   <a class="button primary" href="/remote" target="_blank">Open Remote here ↗</a>
   <button type="button" id="cmRevokePhones">Revoke all</button>
  </div>
 </dialog>

 <dialog id="cmEnhanceDialog" aria-labelledby="cmEnhTitle" style="width:min(640px,94vw)">
  <button class="close icon" type="button" id="cmEnhClose" aria-label="Close">×</button>
  <div class="eyebrow">Post-Edit Rerun · Affiliate Commerce · SAM 3.1 Ready</div>
  <h2 id="cmEnhTitle">Enhance episode</h2>
  <p class="cmSub">Click directly on an item in the video frame (or enter a SAM 3.1 concept) to attach a live spatial hotspot, Amazon/Shopify affiliate link, and FTC-compliant QR drop.</p>
  <div id="cmStageBox" style="position:relative;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:#0a0a0f;border:1px solid #3c3554;margin-top:12px;cursor:crosshair">
   <video id="cmStageVideo" muted playsinline style="width:100%;height:100%;object-fit:contain;display:block;pointer-events:none"></video>
   <i id="cmStagePin" style="position:absolute;left:50%;top:50%;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;border:2px solid #fff;background:#b398ff88;box-shadow:0 0 0 6px #b398ff33;pointer-events:none"></i>
   <span id="cmStageCoord" style="position:absolute;left:10px;bottom:8px;font:11px Mono,monospace;background:#0c0a15cc;padding:3px 7px;border-radius:5px;color:#dfd2ff">Click item on frame · (50%, 50%)</span>
  </div>
  <form id="cmCueForm" style="display:grid;gap:10px;margin-top:12px">
   <div class="cmRow">
    <select id="cmCueType" style="height:42px;background:#111116;border:1px solid #353344;border-radius:9px;color:#fff;padding:0 10px">
     <option value="product">Live Shopping / Affiliate Drop</option>
     <option value="chapter">Episode Chapter</option>
     <option value="callout">Community Callout</option>
    </select>
    <input id="cmCueAt" type="number" min="0" step="1" value="0" placeholder="Start sec" style="max-width:100px">
    <input id="cmCueDur" type="number" min="5" max="300" step="5" value="60" placeholder="Duration s" style="max-width:100px">
   </div>
   <div class="cmRow">
    <input id="cmCueTitle" required maxlength="80" placeholder="Product or chapter title (e.g. Shure SM7B Microphone)">
    <input id="cmCueConcept" maxlength="60" placeholder="SAM 3.1 prompt (e.g. studio microphone)">
   </div>
   <div class="cmRow">
    <input id="cmCuePrice" maxlength="24" placeholder="Price (e.g. $399)">
    <input id="cmCueCode" maxlength="32" placeholder="Promo code (e.g. RERUN15)">
   </div>
   <input id="cmCueNote" maxlength="160" placeholder="Optional note (e.g. Check current price on Amazon)">
   <input id="cmCueUrl" type="url" maxlength="240" placeholder="https://amazon.com/dp/... or shop URL (auto-injects your Amazon tag + QR)">
   <div class="cmRow" style="justify-content:space-between">
    <label style="display:inline-flex;align-items:center;gap:8px;font-size:13px;color:#c9c5dc;cursor:pointer">
     <input type="checkbox" id="cmCueIsAff" style="flex:none;min-width:0;width:16px;height:16px;margin:0;accent-color:#b398ff">Paid affiliate link (auto-adds FTC #ad badge)
    </label>
    <button type="button" id="cmCopyChatSnippet" class="small" hidden>${svg('copy',12)} Copy compliant chat snippet</button>
   </div>
   <div id="cmAffBox" hidden style="padding:10px 12px;border-radius:10px;background:#161422;border:1px solid #3c345c;font-size:12.5px;color:#d8d2ea;display:grid;gap:4px"></div>
   <button type="submit" class="primary">${svg('spark',14)} Track Hotspot &amp; Save Drop</button>
  </form>
  <div class="cmRow" style="justify-content:space-between;margin-top:12px;padding-top:12px;border-top:1px solid #ffffff14">
   <span id="cmCcStatus" style="font-size:12.5px;color:#b8b3cb">${svg('cc',14)} Closed Captions (.vtt / .srt): none loaded</span>
   <label class="button small" style="margin:0;cursor:pointer">Upload .vtt / .srt<input type="file" id="cmCcFile" accept=".vtt,.srt,text/vtt,text/plain" hidden></label>
  </div>
  <div class="cmCueList" id="cmCueList"></div>
  <p class="cmStatus" id="cmCueMsg" role="status"></p>
 </dialog>
 <div class="cmUndoToast" id="cmUndoToast" hidden role="status" aria-live="polite" aria-atomic="true">
  <span id="cmUndoText"></span>
  <button type="button" id="cmUndoAction">${svg('undo',13)} Undo</button>
 </div>`

 const $=id=>document.getElementById(id)
 let latest=null,editingVideoId=null,pinX=0.5,pinY=0.5,latestChatSnippet='',undoTimer=null,undoHandler=null

 // 6-Second Soft-Delete Undo Toast (zero jarring confirm() popups)
 function showUndo(message,onUndo){
  const box=$('cmUndoToast')
  $('cmUndoText').textContent=message
  undoHandler=onUndo
  box.hidden=false
  clearTimeout(undoTimer)
  undoTimer=setTimeout(()=>{box.hidden=true;undoHandler=null},6500)
 }
 $('cmUndoAction').onclick=async()=>{
  if(!undoHandler)return
  const fn=undoHandler;undoHandler=null
  clearTimeout(undoTimer);$('cmUndoToast').hidden=true
  try{await fn();await sync()}catch(e){$('cmMediaMsg').textContent=e.message}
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
 $('cmCcFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value=''
  if(!f||!editingVideoId)return
  try{
   $('cmCueMsg').textContent='Uploading captions…'
   const txt=await f.text()
   const r=await fetch('/api/captions',{method:'POST',headers:{'X-247':'1','X-Video-Id':editingVideoId,'Content-Type':'text/plain'},body:txt})
   const d=await r.json()
   if(!r.ok)throw Error(d.error||'Caption upload failed')
   $('cmCcStatus').textContent='Closed Captions: '+d.count+' line(s) active on /watch & OBS CC'
   $('cmCueMsg').textContent='Loaded '+d.count+' closed-caption lines!'
   await sync()
  }catch(err){$('cmCueMsg').textContent=err.message}
 }
 $('cmStageBox').onclick=e=>{
  const r=$('cmStageBox').getBoundingClientRect()
  pinX=Math.min(0.95,Math.max(0.05,(e.clientX-r.left)/r.width))
  pinY=Math.min(0.92,Math.max(0.08,(e.clientY-r.top)/r.height))
  $('cmStagePin').style.left=(pinX*100).toFixed(1)+'%'
  $('cmStagePin').style.top=(pinY*100).toFixed(1)+'%'
  $('cmStageCoord').textContent='Hotspot pinned · ('+Math.round(pinX*100)+'%, '+Math.round(pinY*100)+'%)'
 }

 async function api(path,body){
  const r=await fetch('/api/'+path,{method:'POST',headers:{'X-247':'1','Content-Type':'application/json'},body:JSON.stringify(body||{})})
  const d=await r.json()
  if(!r.ok)throw Error(d.error||'Action failed')
  return d
 }

 // Real-time affiliate detection & FTC / Amazon Associates compliance linter
 let affTimer=null
 function previewAffiliate(){
  clearTimeout(affTimer)
  affTimer=setTimeout(async()=>{
   const url=$('cmCueUrl').value.trim(),box=$('cmAffBox'),copyBtn=$('cmCopyChatSnippet')
   if(!url&&!$('cmCueIsAff').checked){box.hidden=true;copyBtn.hidden=true;latestChatSnippet='';return}
   try{
    const p=await api('affiliate/preview',{
     url,title:$('cmCueTitle').value.trim(),note:$('cmCueNote').value.trim(),isAffiliate:$('cmCueIsAff').checked
    })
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
   }catch{box.hidden=true;copyBtn.hidden=true}
  },200)
 }
 ;['cmCueUrl','cmCueTitle','cmCueNote'].forEach(id=>$(id).addEventListener('input',previewAffiliate))
 $('cmCueIsAff').addEventListener('change',previewAffiliate)
 $('cmCopyChatSnippet').onclick=async()=>{
  if(!latestChatSnippet)return
  try{await navigator.clipboard.writeText(latestChatSnippet);$('cmCueMsg').textContent='Copied FTC/Amazon-compliant chat message.'}
  catch{$('cmCueMsg').textContent=latestChatSnippet}
 }

 async function uploadAutoConform(file){
  if(!file)return
  $('cmMediaMsg').textContent='Uploading & checking '+file.name+'…'
  try{
   const r=await fetch('/api/upload',{
    method:'POST',
    headers:{'X-247':'1','X-Name':encodeURIComponent(file.name),'X-Prepare':'conform'},
    body:file
   })
   const d=await r.json()
   if(!r.ok)throw Error(d.error||'Upload failed')
   $('cmMediaMsg').textContent=r.status===202?'Conforming '+file.name+' to channel format in background…':'Added '+file.name+' to the playlist.'
   await sync()
  }catch(e){$('cmMediaMsg').textContent=e.message}
 }

 $('cmFile').onchange=e=>{const f=e.target.files[0];e.target.value='';uploadAutoConform(f)}
 const drop=$('cmDrop')
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag')}
 drop.ondragleave=()=>drop.classList.remove('drag')
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');uploadAutoConform(e.dataTransfer.files[0])}

 $('cmTwitchForm').onsubmit=async e=>{
  e.preventDefault()
  try{
   await api('twitch',{url:$('cmTwitchUrl').value.trim(),authorized:true})
   $('cmTwitchUrl').value=''
   $('cmMediaMsg').textContent='Importing Twitch VOD in background…'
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

 host.querySelectorAll('[data-preset-form]').forEach(form=>{
  form.onsubmit=async e=>{
   e.preventDefault()
   const platform=form.dataset.presetForm
   const input=form.querySelector('input')
   try{
    await api('output/preset',{platform,streamKey:input.value})
    input.value=''
    $('cmOutMsg').textContent='Connected '+platform.toUpperCase()+' (encrypted in vault).'
    await sync()
   }catch(err){$('cmOutMsg').textContent=err.message}
  }
 })

 $('cmSettingsForm').onsubmit=async e=>{
  e.preventDefault()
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
   await sync()
  }catch(err){$('cmSettingsStatus').textContent=err.message}
 }

 // Sponsor / Gear Rotator handlers
 $('cmRotSave').onclick=async()=>{
  try{
   await api('sponsors/config',{
    enabled:$('cmRotEnabled').checked,
    intervalMinutes:Number($('cmRotMin').value||10),
    durationSec:Number($('cmRotSec').value||30)
   })
   $('cmRotMsg').textContent='Sponsor rotator schedule saved.'
   await sync()
  }catch(err){$('cmRotMsg').textContent=err.message}
 }
 $('cmRotEnabled').onchange=()=>$('cmRotSave').click()
 $('cmRotFire').onclick=async()=>{
  try{const d=await api('sponsors/trigger',{});$('cmRotMsg').textContent='Live on /watch & OBS: '+(d.activeCue?.title||'Sponsor slate');await sync()}
  catch(err){$('cmRotMsg').textContent=err.message}
 }
 $('cmRotForm').onsubmit=async e=>{
  e.preventDefault()
  try{
   await api('sponsors/slot',{
    brand:$('cmSpBrand').value.trim(),
    title:$('cmSpTitle').value.trim(),
    price:$('cmSpPrice').value.trim(),
    code:$('cmSpCode').value.trim(),
    url:$('cmSpUrl').value.trim()
   })
   $('cmRotForm').reset()
   $('cmRotMsg').textContent='Sponsor / gear slot added to rotator.'
   await sync()
  }catch(err){$('cmRotMsg').textContent=err.message}
 }

 // Feedback / Bug / Crash Reporter Modal
 $('cmFeedbackBtn').onclick=()=>{$('cmFbStatus').textContent='';$('cmFeedbackDialog').showModal()}
 $('cmFbClose').onclick=()=>$('cmFeedbackDialog').close()
 $('cmCopyCrash').onclick=async()=>{
  try{
   const r=await fetch('/api/crash-report')
   const d=await r.json()
   await navigator.clipboard.writeText(JSON.stringify(d,null,2))
   $('cmFbStatus').textContent='Copied sanitized crash bundle (zero secrets) — paste directly into GitHub Issues.'
  }catch{$('cmFbStatus').textContent='Could not copy crash bundle.'}
 }
 $('cmFbForm').onsubmit=async e=>{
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
   $('cmFbStatus').textContent='Saved! Reference ID: '+res.id+' — you can also paste a crash bundle on GitHub Issues.'
  }catch(err){$('cmFbStatus').textContent=err.message}
 }

 // Keyboard Shortcuts Dialog & Global Hotkeys (disabled while typing in inputs)
 $('cmShortcutsBtn').onclick=()=>$('cmShortcutsDialog').showModal()
 $('cmShortClose').onclick=()=>$('cmShortcutsDialog').close()
 document.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey)return
  const tag=document.activeElement?.tagName
  if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||document.activeElement?.isContentEditable)return
  if(e.key==='?'){e.preventDefault();$('cmShortcutsDialog').showModal()}
  else if(e.key==='c'||e.key==='C'){e.preventDefault();setMode(!document.body.classList.contains('channelMode'))}
  else if(e.key==='p'||e.key==='P'){e.preventDefault();$('cmPairPhone').click()}
  else if(e.key==='r'||e.key==='R'){e.preventDefault();$('cmRotFire').click()}
  else if(e.key==='w'||e.key==='W'){e.preventDefault();window.open('/watch','_blank','noopener')}
 })

 $('cmStartPoll').onclick=async()=>{
  try{await api('audience/poll',{auto:true});$('cmPollStatus').textContent='Viewer vote is live on /watch and Twitch chat!';await sync()}
  catch(err){$('cmPollStatus').textContent=err.message}
 }
 $('cmApplyPoll').onclick=async()=>{
  try{const d=await api('audience/apply',{when:'end'});$('cmPollStatus').textContent=d.message||'Winner queued!';await sync()}
  catch(err){$('cmPollStatus').textContent=err.message}
 }
 $('cmClosePoll').onclick=async()=>{
  try{await api('audience/close',{});$('cmPollStatus').textContent='Viewer poll closed.';await sync()}
  catch(err){$('cmPollStatus').textContent=err.message}
 }

 // 1-Scan QR Phone Remote Pairing (T3-style Multi-Topology + Stream-Safe Approval + Per-Device Control)
 $('cmPairClose').onclick=()=>$('cmPairDialog').close()
 async function loadInvite(topology='auto'){
  const inv=await api('remote/pair',{topology})
  $('cmPairQr').innerHTML=inv.qr
  $('cmPairCode').textContent=inv.code.slice(0,3)+' '+inv.code.slice(3)
  $('cmReqApproval').checked=Boolean(inv.requireApproval)
  const topoRow=$('cmTopoRow');topoRow.replaceChildren()
  for(const t of inv.topologies||[]){
   const b=document.createElement('button')
   b.type='button';b.className='small'+(t.id===inv.topology?' primary':'')
   b.textContent=t.label
   b.onclick=()=>loadInvite(t.id)
   topoRow.append(b)
  }
  $('cmPairHint').textContent=inv.loopbackOnly&&inv.topology!=='public'
   ?'Currently bound to localhost. Run `247 start --lan` for zero-trust Wi-Fi/Tailscale scanning'+(inv.lanHint?' ('+inv.lanHint+')':'')+'.'
   :'Fragment-safe QR ready ('+inv.topology+') · expires in 5 min.'
  renderPairingState()
 }
 function renderPairingState(){
  const pend=latest?.pendingApprovals||[]
  $('cmPendingBox').hidden=!pend.length
  const pList=$('cmPendingList');pList.replaceChildren()
  for(const a of pend){
   const row=document.createElement('div');row.className='cmClip'
   row.innerHTML='<div><strong></strong><small></small></div><div class="cmClipActions"></div>'
   row.querySelector('strong').textContent=a.label+' · Code '+a.code
   row.querySelector('small').textContent='Waiting for your approval ('+a.topology+')'
   const ok=document.createElement('button');ok.className='primary';ok.textContent='Approve'
   ok.onclick=async()=>{await api('remote/approve',{id:a.id,allow:true});await sync();renderPairingState()}
   const no=document.createElement('button');no.textContent='Deny'
   no.onclick=async()=>{await api('remote/approve',{id:a.id,allow:false});await sync();renderPairingState()}
   row.querySelector('.cmClipActions').append(ok,no)
   pList.append(row)
  }
  const devs=latest?.pairedRemotes||[]
  $('cmDevicesBox').hidden=!devs.length
  const dList=$('cmDevicesList');dList.replaceChildren()
  for(const d of devs){
   const row=document.createElement('div');row.className='cmClip'
   row.innerHTML='<div><strong></strong><small></small></div><div class="cmClipActions"></div>'
   row.querySelector('strong').textContent=d.label+(d.paused?' (Paused)':'')
   row.querySelector('small').textContent=d.topology+' · active '+new Date(d.lastSeen).toLocaleTimeString()
   const pBtn=document.createElement('button');pBtn.textContent=d.paused?'Resume':'Pause'
   pBtn.onclick=async()=>{await api('remote/device/toggle',{id:d.id});await sync();renderPairingState()}
   const rBtn=document.createElement('button');rBtn.textContent='Revoke'
   rBtn.onclick=async()=>{await api('remote/device/revoke',{id:d.id});await sync();renderPairingState()}
   row.querySelector('.cmClipActions').append(pBtn,rBtn)
   dList.append(row)
  }
 }
 $('cmReqApproval').onchange=async()=>{
  await api('remote/settings',{requireApproval:$('cmReqApproval').checked})
  await sync()
 }
 $('cmPairPhone').onclick=async()=>{
  try{await loadInvite('auto');$('cmPairDialog').showModal()}
  catch(err){$('cmNotice').textContent=err.message}
 }
 $('cmRevokePhones').onclick=async()=>{
  try{await api('remote/revoke',{});$('cmPairHint').textContent='All paired mobile remotes revoked.';await sync();renderPairingState()}
  catch(err){$('cmPairHint').textContent=err.message}
 }

 // Post-Edit Enhance Episode Drawer (Shopping / Affiliate Drops / Chapters / Callouts)
 $('cmEnhClose').onclick=()=>$('cmEnhanceDialog').close()
 function renderCueList(){
  const list=$('cmCueList');list.replaceChildren()
  const cues=latest?.cues?.[editingVideoId]||[]
  if(!cues.length){
   const p=document.createElement('p');p.className='cmSub';p.textContent='No timed cues yet. Add an affiliate shopping drop or chapter above.'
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
    try{await api('cues/pin',{cueId:c.id,seconds:120});$('cmCueMsg').textContent='Pinned “'+c.title+'” live on /watch and OBS overlay!';await sync()}
    catch(e){$('cmCueMsg').textContent=e.message}
   }
   const delBtn=document.createElement('button');delBtn.textContent='Delete'
   delBtn.onclick=async()=>{
    const res=await api('cues/delete',{videoId:editingVideoId,cueId:c.id})
    await sync();renderCueList()
    if(res.removed){
     const vid=editingVideoId,savedCue=res.removed
     showUndo('Deleted cue “'+savedCue.title+'”',async()=>{await api('cues/restore',{videoId:vid,cue:savedCue});if($('cmEnhanceDialog').open)renderCueList()})
    }
   }
   acts.append(pinBtn,delBtn)
   row.append(info,acts);list.append(row)
  }
 }
 $('cmCueForm').onsubmit=async e=>{
  e.preventDefault()
  try{
   $('cmCueMsg').textContent='Tracking hotspot…'
   const tracked=await api('hotspots/track',{
    videoId:editingVideoId,
    concept:$('cmCueConcept').value.trim(),
    point:{x:pinX,y:pinY},
    atSec:Number($('cmCueAt').value||0),
    durationSec:Number($('cmCueDur').value||60)
   })
   const res=await api('cues',{
    videoId:editingVideoId,
    type:$('cmCueType').value,
    atSec:Number($('cmCueAt').value||0),
    durationSec:Number($('cmCueDur').value||60),
    title:$('cmCueTitle').value.trim(),
    price:$('cmCuePrice').value.trim(),
    code:$('cmCueCode').value.trim(),
    note:$('cmCueNote').value.trim(),
    url:$('cmCueUrl').value.trim(),
    isAffiliate:$('cmCueIsAff').checked,
    hotspot:tracked.hotspot
   })
   $('cmCueForm').reset();$('cmAffBox').hidden=true;$('cmCopyChatSnippet').hidden=true
   const affNote=res.cue?.affiliate?.tagInjected?' · Amazon Associate tag auto-applied':''
   $('cmCueMsg').textContent='Spatial hotspot ('+tracked.hotspot.tracker+') saved'+affNote+'! Click Pin live now to preview on /watch & OBS overlay.'
   await sync();renderCueList()
  }catch(err){$('cmCueMsg').textContent=err.message}
 }

 $('cmCopyOverlay').onclick=async()=>{
  const qs=$('cmObsPreset')?.value||'overlay=1&safe=twitch'
  const url=location.origin+'/watch?'+qs
  try{await navigator.clipboard.writeText(url);$('cmPollStatus').textContent='Copied OBS Browser Source URL: '+url}
  catch{$('cmPollStatus').textContent='OBS Browser Source URL: '+url}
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


 let savedSettings,savedTiming
 function render(s){
  latest=s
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
  const rotList=$('cmRotList');rotList.replaceChildren()
  if(!rot.slots?.length){
   const p=document.createElement('p');p.className='cmSub';p.textContent='No rotating sponsor or gear slots yet. Add your first slot above to run automated lower-thirds and export brand CSV reports.'
   rotList.append(p)
  }else{
   for(const sl of rot.slots){
    const imp=sl.impressions||0,clk=sl.clicks||0
    const ctr=imp>0?((clk/imp)*100).toFixed(1)+'%':'0.0%'
    const regStr=Object.entries(sl.clicksByRegion||{}).map(([r,c])=>r+':'+c).join(' ')
    const row=document.createElement('div');row.className='cmClip'
    const meta=document.createElement('div')
    const st=document.createElement('strong')
    st.append(ico('megaphone',13),document.createTextNode(' '+(sl.brand?sl.brand+' · ':'')+sl.title))
    const sm=document.createElement('small')
    sm.textContent=[imp+' imp',clk+' click'+(clk===1?'':'s'),ctr+' CTR',regStr?'Regions: '+regStr:'',sl.affiliate?.disclosureBadge].filter(Boolean).join(' · ')
    meta.append(st,sm)
    const acts=document.createElement('div');acts.className='cmClipActions'
    const fireBtn=document.createElement('button');fireBtn.className='primary';fireBtn.textContent='Fire now'
    fireBtn.onclick=async()=>{await api('sponsors/trigger',{slotId:sl.id});$('cmRotMsg').textContent='Live on /watch & OBS: '+sl.title;await sync()}
    const delBtn=document.createElement('button');delBtn.textContent='Delete'
    delBtn.onclick=async()=>{
     const res=await api('sponsors/delete',{id:sl.id})
     await sync()
     if(res.removed){
      const savedSlot=res.removed
      showUndo('Deleted sponsor slot “'+savedSlot.title+'”',()=>api('sponsors/restore',{slot:savedSlot}))
     }
    }
    acts.append(fireBtn,delBtn)
    row.append(meta,acts)
    rotList.append(row)
   }
  }

  const clips=$('cmClips');clips.replaceChildren()
  if(s.videos?.length){
   for(const v of s.videos){
    const item=document.createElement('div');item.className='cmClip'
    const meta=document.createElement('div')
    const strong=document.createElement('strong');strong.textContent=v.name
    const cueCount=(s.cues?.[v.id]||[]).length
    const small=document.createElement('small')
    small.append(document.createTextNode(Math.round(v.duration)+'s · '+(v.size/1e6).toFixed(1)+' MB'+(cueCount?' · '+cueCount+' cue(s)':'')+(v.hasCaptions?' · CC ('+(v.captionCount||0)+')':'')))
    if(s.ratings?.[v.id])small.append(document.createTextNode(' · '),ico('starFill',10),document.createTextNode(' '+s.ratings[v.id].avg.toFixed(1)+' ('+s.ratings[v.id].count+')'))
    meta.append(strong,small)
    const acts=document.createElement('div');acts.className='cmClipActions'
    const enhBtn=document.createElement('button')
    enhBtn.append(ico('bag',13),document.createTextNode(' Drops & Cues'))
    enhBtn.onclick=()=>{
     editingVideoId=v.id;$('cmEnhTitle').textContent='Enhance · '+v.name;$('cmStageVideo').src='/video/'+v.id;$('cmCueMsg').textContent='';$('cmAffBox').hidden=true
     $('cmCcStatus').textContent=v.hasCaptions?('Closed Captions: '+(v.captionCount||0)+' line(s) active on /watch & OBS CC'):'Closed Captions (.vtt / .srt): none loaded'
     renderCueList();$('cmEnhanceDialog').showModal()
    }
    const scanBtn=document.createElement('button');scanBtn.textContent='Scan dead air';scanBtn.disabled=busy
    scanBtn.onclick=async()=>{
     try{
      $('cmMediaMsg').textContent='Scanning '+v.name+' for long AFK/silence pauses…'
      const res=await api('analyze',{id:v.id})
      if(!res.silences.length){$('cmMediaMsg').textContent='Clean! No long dead-air pauses found in '+v.name+'.';return}
      $('cmMediaMsg').textContent='Found '+res.silences.length+' silent pause(s) ('+Math.round(res.totalSilenceSeconds)+'s total). Open Studio Mode → click clip to apply lossless trim.'
     }catch(err){$('cmMediaMsg').textContent=err.message}
    }
    const delBtn=document.createElement('button');delBtn.textContent='Remove';delBtn.disabled=busy
    delBtn.onclick=async()=>{
     const res=await api('remove',{id:v.id,soft:true})
     await sync()
     if(res.undoId){
      const id=res.undoId
      showUndo('Removed “'+v.name+'”',()=>api('restore',{id}))
     }
    }
    acts.append(enhBtn,scanBtn,delBtn)
    item.append(meta,acts)
    clips.append(item)
   }
  }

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
   const pill=document.createElement('span');pill.className='cmPill'
   pill.append(ico('lock',12),document.createTextNode(' '+o.name))
   if(!busy){
    const x=document.createElement('button');x.textContent='×';x.title='Remove '+o.name
    x.onclick=async()=>{try{await api('drop',{id:o.id});await sync()}catch(e){$('cmOutMsg').textContent=e.message}}
    pill.append(x)
   }
   outs.append(pill)
  }

  const poll=s.audience?.poll
  $('cmApplyPoll').hidden=!poll
  $('cmClosePoll').hidden=!poll
  if(poll){
   const [a,b]=poll.options
   $('cmPollStatus').textContent='Live vote ('+poll.totalVotes+'): 1. '+a.name+' ('+a.pct+'%) vs 2. '+b.name+' ('+b.pct+'%)'+(s.chatVoterStatus?' · Twitch chat: '+s.chatVoterStatus:'')
  }


  if(!poll&&$('cmPollStatus').textContent.startsWith('Live vote ('))$('cmPollStatus').textContent=''
  const hasVideo=!!s.videos?.length
  $('cmBumper').hidden=!hasVideo||busy
  $('cmSampleBtn').disabled=false
  $('cmSampleBtn').hidden=hasVideo||busy||s.armed||!s.tools
  $('cmLocalTestBtn').hidden=running||!hasVideo||s.armed
  $('cmGoLiveBtn').hidden=running||!hasVideo||!s.outputs?.length||s.armed
  $('cmLocalTestBtn').disabled=$('test').disabled
  $('cmGoLiveBtn').disabled=$('start').disabled
  $('cmStopBtn').textContent=$('stop').textContent
  $('cmStopBtn').hidden=!running&&!s.armed
  const failed=s.jobs?.some(j=>j.status==='failed')
  const testing=s.mode==='test'
  $('cmLiveHeadline').textContent=running?(failed?'Playback needs attention':testing?'Private test in progress':$('step').textContent):
   s.armed?'Autopilot armed':!s.tools?'FFmpeg required':s.importing?'Importing video':!hasVideo?'Build your 24/7 channel':!s.outputs?.length?'Ready for a private test':'Review your channel'
  $('cmLiveSub').textContent=s.youtubeWarning||((running&&!testing)||failed||!s.tools||s.armed?$('why').textContent:
   running?'Playback is private. Nothing is being sent to your destinations.':
   !hasVideo?'Start with a sample or add your own video. No stream key needed to test.':
   !s.outputs?.length?'Test your playlist now or connect a destination below.':'Check your playlist and destinations before going live.')
  if($('cmEnhanceDialog').open&&editingVideoId)renderCueList()
  if($('cmPairDialog').open)renderPairingState()
 }


 async function sync(){await pollState()}
 document.addEventListener('channelstate',e=>render(e.detail))
 document.addEventListener('channeloffline',()=>{
  $('cmLiveHeadline').textContent='Connection lost'
  $('cmLiveSub').textContent='Checking the server again automatically. Check your platform preview for delivery.'
  $('cmLocalTestBtn').disabled=$('cmGoLiveBtn').disabled=$('cmSampleBtn').disabled=true
 })
 new MutationObserver(()=>{$('cmNotice').textContent=$('info').textContent}).observe($('info'),{childList:true})
})()
