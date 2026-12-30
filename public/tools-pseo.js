// Interactive zero-dependency logic for 247ctrl Free Creator Micro-Tools:
// 1. /tools/bandwidth-calculator
// 2. /tools/amazon-disclosure-checker
// 3. /tools/obs-safe-zone-preview
;(()=>{
 const $=id=>document.getElementById(id)

 // 1. Bandwidth & Storage Calculator
 if($('bwTool')){
  const update=()=>{
   const hrs=Number($('bwHours').value||120)
   const vMbps=Number($('bwRate').value||6)
   const aKbps=Number($('bwAudio').value||160)
   const n=Number($('bwDest').value||2)
   const totalMbps=vMbps+(aKbps/1000)
   const gbPerHr=totalMbps*0.45
   const storageGb=gbPerHr*hrs
   const egressTb=totalMbps*0.324*n*1.10
   $('bwHoursOut').textContent=hrs+' hrs'
   $('bwRateOut').textContent=vMbps.toFixed(1)+' Mbps'
   $('bwAudioOut').textContent=aKbps+' kbps'
   $('bwDestOut').textContent=n+(n===1?' destination':' destinations')
   $('bwStorage').textContent=storageGb>=1000?(storageGb/1000).toFixed(2)+' TB':storageGb.toFixed(1)+' GB'
   $('bwPerHr').textContent=gbPerHr.toFixed(2)+' GB / hour'
   $('bwTraffic').textContent=egressTb.toFixed(2)+' TB'
   $('bwMbps').textContent=(totalMbps*n).toFixed(2)+' Mbps total outbound'
   $('bwHost').textContent=egressTb<=2?'DigitalOcean / Railway / Hetzner':egressTb<=8?'Hostinger KVM (8 TB) or Hetzner (20 TB)':'Hetzner Cloud (20 TB EU included)'
   const saasLow=storageGb>200||n>2?40:20,saasHigh=storageGb>400?100:60
   const vpsEst=storageGb>400?14:6
   $('bwSave').textContent='Saves ~$'+((saasLow-vpsEst)*12)+'–$'+((saasHigh-vpsEst)*12)+'/yr vs hosted SaaS'
  }
  ;['bwHours','bwRate','bwAudio','bwDest'].forEach(id=>$(id).addEventListener('input',update))
  update()
 }

 // 2. Amazon Associates & FTC Livestream Disclosure Checker
 if($('affTool')){
  const STORES={US:'www.amazon.com',UK:'www.amazon.co.uk',DE:'www.amazon.de',CA:'www.amazon.ca',JP:'www.amazon.co.jp',FR:'www.amazon.fr',IT:'www.amazon.it',ES:'www.amazon.es',AU:'www.amazon.com.au'}
  const RISKY=[
   /\bsupport\s+(?:the\s+|my\s+)?(?:stream|channel|show|creator)\b/i,
   /\bno\s+extra\s+cost\b/i,
   /\bhelp\s+(?:support|fund)\b/i,
   /\btip\s+me\s+by\b/i,
   /\bdonate\s+(?:by|through|via)\b/i
  ]
  const check=()=>{
   const title=$('afTitle').value.trim()||'Featured Item'
   const rawUrl=$('afUrl').value.trim()
   const tag=$('afTag').value.trim()
   const geoRaw=$('afGeo').value.trim()
   const note=$('afNote').value.trim()
   const warnings=[]
   for(const rx of RISKY){
    if(rx.test(note+' '+title)){
     warnings.push('Amazon Associates TOS Trap Detected: Avoid framing affiliate links as "support the stream" or "at no extra cost". Use neutral phrasing like "Check current price on Amazon".')
     break
    }
   }
   if(/\b(100%|guaranteed|lowest price|best price)\b/i.test(note)){
    warnings.push('Avoid static price claims or guarantees; Amazon prices change frequently.')
   }
   const v=$('afVerdict')
   if(warnings.length){
    v.className='tVerdict warn'
    v.textContent=warnings.join(' ')
   }else{
    v.className='tVerdict ok'
    v.textContent='Pass — No common Amazon Associates TOS traps detected. Pair with the proximate #ad badge and statutory statement below.'
   }
   const asinMatch=/\/(?:dp|gp\/product|gp\/aw\/d|product)\/([A-Z0-9]{10})(?:[/?#]|$)/i.exec(rawUrl)
   const asin=asinMatch?asinMatch[1].toUpperCase():''
   const cleanLink=asin&&tag?`https://www.amazon.com/dp/${asin}?tag=${encodeURIComponent(tag)}`:rawUrl
   $('afSnippet').textContent=`#ad ${title} — ${cleanLink||'https://your-guide/watch'} (Paid link · As an Amazon Associate I earn from qualifying purchases.)`

   const regBox=$('afRegions');regBox.replaceChildren()
   const pairs=[]
   if(tag)pairs.push(['US',tag])
   for(const part of geoRaw.split(/[,;\n]+/)){
    const [k,val]=part.split(/[:=]/).map(s=>s?.trim())
    const code=(k||'').toUpperCase()==='GB'?'UK':(k||'').toUpperCase()
    if(STORES[code]&&val)pairs.push([code,val])
   }
   if(!asin){
    const d=document.createElement('div');d.textContent='Paste a standard Amazon /dp/<ASIN> URL above to preview automatic 9-region OneLink routing.'
    regBox.append(d)
   }else{
    for(const [code,t] of pairs){
     const d=document.createElement('div')
     d.textContent=`${code}: https://${STORES[code]}/dp/${asin}?tag=${t}`
     regBox.append(d)
    }
   }
  }
  ;['afTitle','afUrl','afTag','afGeo','afNote'].forEach(id=>$(id).addEventListener('input',check))
  $('afCopyBtn').onclick=async()=>{
   try{await navigator.clipboard.writeText($('afSnippet').textContent);$('afCopyBtn').textContent='Copied';setTimeout(()=>{$('afCopyBtn').textContent='Copy compliant snippet'},1800)}catch{}
  }
  check()
 }

 // 3. OBS Safe-Zone Visualizer
 if($('safeTool')){
  let mode='twitch'
  const labels={
   twitch:'Twitch bottom hover controls & player bar (84px safe margin)',
   youtube:'YouTube bottom seek bar, chapters & fullscreen bar (96px safe margin)',
   both:'Dual Twitch + YouTube 10% broadcast title-safe zone (108px safe margin)'
  }
  const paint=()=>{
   const sc=$('szScale').value
   const cc=$('szCc').checked
   $('szCanvas').dataset.safe=mode
   $('szChromeLabel').textContent=labels[mode]
   $('szCcBar').hidden=!cc
   const q=['overlay=1','safe='+mode,...(sc!=='1'?['scale='+sc]:[]),...(cc?['cc=1']:[])].join('&')
   $('szUrl').textContent=location.origin+'/watch?'+q
  }
  document.querySelectorAll('[data-safe]').forEach(btn=>btn.onclick=()=>{
   mode=btn.dataset.safe
   document.querySelectorAll('[data-safe]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)))
   paint()
  })
  $('szScale').onchange=paint
  $('szCc').onchange=paint
  $('szCopy').onclick=async()=>{
   try{await navigator.clipboard.writeText($('szUrl').textContent);$('szCopy').textContent='Copied';setTimeout(()=>{$('szCopy').textContent='Copy OBS URL'},1800)}catch{}
  }
  paint()
 }
})()
