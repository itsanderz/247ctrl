const modal=document.getElementById('agents')
const choice=document.getElementById('agentName'),promptBox=document.getElementById('instruction'),statusBox=document.getElementById('copied')
const directions={
 'Claude Code':'Open Claude Code in the folder where you want the app. Paste the prompt and review its actions.',
 'Codex':'Open a local workspace in Codex. Paste this prompt into a new task.',
 'Gemini CLI':'Start Gemini CLI in a local project folder. Paste the prompt and review its proposed commands.',
 'Antigravity':'Open a local workspace in Antigravity. Paste the prompt in the agent panel and review the setup plan.',
 'Other assistant':'Use an assistant with access to your computer or ask it for manual instructions.'
}
for(const key of Object.keys(directions))choice.add(new Option(key,key))
choice.onchange=()=>{document.getElementById('agentHint').textContent=directions[choice.value];statusBox.textContent=''}
choice.onchange()
for(const b of document.querySelectorAll('[data-open="agents"]'))b.onclick=()=>{
 for(const other of document.querySelectorAll('dialog[open]'))other.close()
 modal.showModal()
}
document.getElementById('copyAgent').onclick=async()=>{
 try{await navigator.clipboard.writeText(promptBox.value);statusBox.textContent='Copied. Paste into '+choice.value+' to begin.'}
 catch{promptBox.focus();promptBox.select();statusBox.textContent='Prompt selected. Use Copy on your device.'}
}
