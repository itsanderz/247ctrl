const modal=document.getElementById('agents')
const choice=document.getElementById('agentName'),goalChoice=document.getElementById('agentGoal'),promptBox=document.getElementById('instruction'),statusBox=document.getElementById('copied')
const baseSetupPrompt=promptBox?promptBox.value:''
const directions={
 'Claude Code':'Open Claude Code in your project folder. Paste the prompt and review each command before approving.',
 'ChatGPT / Codex':'Open a local workspace in Codex (or attach /openapi.json to ChatGPT). Paste this prompt into a new task.',
 'Cursor':'Open Cursor Agent in your workspace folder. Paste this prompt and review its proposed steps.',
 'Gemini CLI':'Start Gemini CLI in a local folder. Paste this prompt and review its proposed actions.',
 'Antigravity':'Open a local workspace in Antigravity. Paste this prompt in the agent panel and review the plan.',
 'Windsurf / Cline / OpenCode':'Open your coding agent in the 247ctrl folder. It automatically reads AGENTS.md and skills/*/SKILL.md.',
 'Local LLM / Ollama / Any AI':'Paste this prompt into any LLM—it references plain-text /llms.txt, /openapi.json, and zero-dependency SDKs.'
}
const goalPrompts={
 '1. Install & Private 60s Test':baseSetupPrompt,
 '2. Launch 24/7 Twitch + YouTube Channel':'Read skills/operate-247/SKILL.md and /openapi.json on my local 247ctrl server (http://127.0.0.1:3247). Verify /api/health, walk me step-by-step through adding my first Twitch VOD or MP4 with Auto-Conform, setting up Encore live yield and [Rerun] disclosure, and running a private Local Test before I add my Twitch or YouTube stream keys in Mission Control. Never ask for my stream keys in chat.',
 '3. Set Up Amazon Affiliate Drops & Sponsor Rotator':'Read skills/operate-247/SKILL.md and /openapi.json on my local 247ctrl server. Help me configure my Amazon US + international geo tags (UK/DE/CA), create my first FTC-compliant Live Shopping QR drop using POST /api/affiliate/preview to lint for Amazon TOS traps, and schedule a rotating Sponsor / Gear lower-third with Brand CSV tracking.',
 '4. Pair Pocket Remote & Twitch/YouTube OBS Overlays':'Help me start 247ctrl with zero-trust LAN or Tailscale pairing (`node bin/247.mjs start --lan` and `node bin/247.mjs pair`), enable Stream-Safe Host Approval mode, and give me the exact Twitch Safe or YouTube Safe OBS Browser Source URL (`/watch?overlay=1&safe=youtube&scale=1.25&cc=1`) plus instructions to upload .srt/.vtt closed captions.',
 '5. Debug a Stream Drop / Generate Crash Report':'Check read-only MCP tool `channel_health` and `output_status` (or fetch GET /api/crash-report and GET /known-issues) on my local 247ctrl instance. Never include stream keys or private filenames. Explain what caused any retry or stall and format a clean sanitized GitHub issue report I can paste into /community or GitHub.'
}
if(choice){
 for(const key of Object.keys(directions))choice.add(new Option(key,key))
}
if(goalChoice){
 for(const key of Object.keys(goalPrompts))goalChoice.add(new Option(key,key))
}
function syncPrompt(){
 if(choice)document.getElementById('agentHint').textContent=directions[choice.value]||''
 if(goalChoice&&promptBox)promptBox.value=goalPrompts[goalChoice.value]||baseSetupPrompt
 if(statusBox)statusBox.textContent=''
}
if(choice)choice.onchange=syncPrompt
if(goalChoice)goalChoice.onchange=syncPrompt
syncPrompt()
for(const b of document.querySelectorAll('[data-open="agents"]'))b.onclick=()=>{
 for(const other of document.querySelectorAll('dialog[open]'))other.close()
 modal?.showModal()
}
document.getElementById('copyAgent')?.addEventListener('click',async()=>{
 try{await navigator.clipboard.writeText(promptBox.value);statusBox.textContent='Copied. Paste into '+(choice?.value||'your AI assistant')+' to begin.'}
 catch{promptBox.focus();promptBox.select();statusBox.textContent='Prompt selected. Use Copy on your device.'}
})
