// Interactive zero-dependency logic for 247ctrl Free Creator Micro-Tools:
// 1. /tools/bandwidth-calculator
// 2. /tools/amazon-disclosure-checker
// 3. /tools/obs-safe-zone-preview
;(()=>{
 const $=id=>document.getElementById(id)
 function copyControl(button,source){
  const label=button.textContent
  const feedback=document.createElement('p')
  feedback.setAttribute('role','status')
  button.after(feedback)
  let timer
  button.onclick=async()=>{
   clearTimeout(timer)
   feedback.textContent=''
   try{
    await navigator.clipboard.writeText(source.textContent)
    button.textContent='Copied'
    timer=setTimeout(()=>{button.textContent=label},2000)
   }catch{
    button.textContent=label
    feedback.textContent='Couldn’t access the clipboard. Select the text above and copy it manually.'
   }
  }
  button.setAttribute('aria-live','polite')
 }

 // 1. Bandwidth & Storage Calculator
 if($('bwTool')){
  const costs=['bwManaged','bwBase','bwDisk','bwIncluded','bwOverage','bwPower','bwOther']
  const update=()=>{
   const hrs=Number($('bwHours').value)
   const vMbps=Number($('bwRate').value)
   const n=Number($('bwDest').value)
   const totalMbps=vMbps+Number($('bwAudio').value)/1000
   const gbPerHr=totalMbps*0.45
   const storageGb=gbPerHr*hrs
   const trafficTb=totalMbps*n*0.324
   const budgetTb=trafficTb*1.10
   $('bwHoursOut').textContent=hrs+(hrs===1?' hr':' hrs')
   $('bwRateOut').textContent=vMbps.toFixed(1)+' Mbps'
   $('bwDestOut').textContent=String(n)
   $('bwStorage').textContent=storageGb>=1000?(storageGb/1000).toFixed(2)+' TB':storageGb.toFixed(1)+' GB'
   $('bwPerHr').textContent=gbPerHr.toFixed(2)+' GB per hour'
   $('bwTraffic').textContent=trafficTb.toFixed(2)+' TB'
   $('bwBudget').textContent=budgetTb.toFixed(2)+' TB with 10% headroom'
   $('bwMbps').textContent=(totalMbps*n).toFixed(2)+' Mbps'

   const values=costs.map(id=>{
    const input=$(id),raw=input.value.trim()
    const valid=raw===''||/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)&&Number(raw)<=1e6
    input.setAttribute('aria-invalid',String(!valid))
    if(!valid)return NaN
    return raw===''?null:Number(raw)
   })
   const result=$('bwSave')
   if(values.some(Number.isNaN)){
    result.textContent='Use amounts from 0 to 1000000 with a decimal point and no currency signs or separators.'
    return
   }
   const [managed,base,disk,included,rate,power,other]=values
   if(managed===null||base===null){
    result.textContent='Enter the managed plan and server costs to compare.'
    return
   }
   // Round the monthly bill to cents before comparing twelve monthly bills.
   const cents=amount=>Math.round((amount+amount*Number.EPSILON)*100)
   const format=new Intl.NumberFormat('en',{style:'currency',currency:$('bwCurrency').value})
   const money=amount=>format.format(amount/100)
   const transfer=cents(Math.max(0,budgetTb-(included??0))*(rate??0))
   const own=cents(base+(disk??0)+(power??0)+(other??0))+transfer
   const delta=(cents(managed)-own)*12
   const annual=delta===0?'Both cost the same per year.':'Self-hosting costs '+money(Math.abs(delta))+(delta>0?' less':' more')+' per year.'
   result.textContent='Self-hosting costs '+money(own)+'/month including '+money(transfer)+' in transfer overages. '+annual
  }
  for(const id of ['bwHours','bwRate','bwAudio','bwDest','bwCurrency',...costs])$(id).addEventListener('input',update)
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
     warnings.push('Try neutral wording such as "Check the current price on Amazon" instead of asking viewers to support the stream.')
     break
    }
   }
   if(/\b(100%|guaranteed|lowest price|best price)\b/i.test(note)){
    warnings.push('Amazon prices change frequently. Avoid fixed prices and guarantees.')
   }
   const v=$('afVerdict')
   if(warnings.length){
    v.className='tVerdict warn'
    v.textContent=warnings.join(' ')
   }else{
    v.className='tVerdict ok'
    v.textContent='No matching phrases found. Review the disclosure and link before posting.'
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
    const d=document.createElement('div');d.textContent='Paste an Amazon product link containing /dp/ to preview regional links.'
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
  copyControl($('afCopyBtn'),$('afSnippet'))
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
  copyControl($('szCopy'),$('szUrl'))
  paint()
 }
})()
