// 247ctrl Custom Precision SVG Icon Registry (zero emojis, 1.75px broadcast stroke)
;(()=>{
 const PATHS={
  bag:'<path d="M6 8h12l-1 12H7L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  tag:'<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V4h9l8.6 8.6a1.1 1.1 0 0 1 0 .8z"/><circle cx="7.5" cy="8.5" r="1.2" fill="currentColor" stroke="none"/>',
  pin:'<path d="M12 17v5"/><path d="M8 3h8l-1 5 3 3v2H6v-2l3-3-1-5z"/>',
  message:'<path d="M21 14a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2z"/>',
  target:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  spark:'<path d="M12 3l2.2 5.3L19.5 10.5l-5.3 2.2L12 18l-2.2-5.3L4.5 10.5l5.3-2.2L12 3z"/><path d="M19 3v3M17.5 4.5h3"/>',
  star:'<polygon points="12 2.8 14.9 8.7 21.4 9.6 16.7 14.2 17.8 20.7 12 17.6 6.2 20.7 7.3 14.2 2.6 9.6 9.1 8.7 12 2.8"/>',
  starFill:'<polygon fill="currentColor" stroke="none" points="12 2.6 15 8.6 21.6 9.6 16.8 14.3 17.9 20.9 12 17.8 6.1 20.9 7.2 14.3 2.4 9.6 9 8.6 12 2.6"/>',
  flame:'<path d="M12 2.5c2.2 3.1 6 5.6 6 10.3a6 6 0 1 1-12 0c0-2.5 1.3-4.7 2.8-6.3.2 1.6 1.1 2.6 2.2 3.1-.3-2.4.1-4.8 1-7.1z"/>',
  bolt:'<polygon points="13 2.5 4.5 13.5 11.5 13.5 10.5 21.5 19.5 10.5 12.5 10.5 13 2.5"/>',
  heart:'<path d="M12 20.4l-7.2-6.8A4.7 4.7 0 0 1 11.5 7l.5.6.5-.6a4.7 4.7 0 0 1 6.7 6.6L12 20.4z"/>',
  smile:'<circle cx="12" cy="12" r="9"/><path d="M8.5 14.2a4.2 4.2 0 0 0 7 0"/><circle cx="9.2" cy="9.8" r=".9" fill="currentColor" stroke="none"/><circle cx="14.8" cy="9.8" r=".9" fill="currentColor" stroke="none"/>',
  lock:'<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  shield:'<path d="M12 2.5l8 3.2v5.8c0 5-3.4 8.7-8 10-4.6-1.3-8-5-8-10V5.7l8-3.2z"/><path d="M8.8 12.2l2.2 2.2 4.4-4.6"/>',
  phone:'<rect x="6.5" y="2.5" width="11" height="19" rx="2.4"/><line x1="10.5" y1="18" x2="13.5" y2="18"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/>',
  play:'<polygon fill="currentColor" stroke="none" points="6.5 4.5 19.5 12 6.5 19.5"/>',
  pause:'<rect fill="currentColor" stroke="none" x="6" y="4.5" width="4" height="15" rx="1"/><rect fill="currentColor" stroke="none" x="14" y="4.5" width="4" height="15" rx="1"/>',
  copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  check:'<polyline points="20 6 9 17 4 12"/>',
  alert:'<path d="M12 3L2.5 19.5h19L12 3z"/><line x1="12" y1="9.5" x2="12" y2="14"/><circle cx="12" cy="16.8" r=".8" fill="currentColor" stroke="none"/>',
  click:'<path d="M5 4l6.5 16 2.5-6 6-2.5L5 4z"/><path d="M14.5 14.5l4.5 4.5"/>',
  link:'<path d="M10 14a4.5 4.5 0 0 0 6.4 0l2.6-2.6a4.5 4.5 0 0 0-6.4-6.4L11 6.5"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0L5 12.6a4.5 4.5 0 0 0 6.4 6.4L13 17.5"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/>',
  megaphone:'<path d="M3 11v2a1 1 0 0 0 1 1h2l4 5h2l-2-5h3l7 3V7l-7 3H4a1 1 0 0 0-1 1z"/>',
  download:'<path d="M12 3v12m0 0l-4-4m4 4l4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  keyboard:'<rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/>',
  wifiOff:'<path d="M2 2l20 20"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M2 8.8a15 15 0 0 1 4.2-2.6M10.7 5.1a15 15 0 0 1 11.3 3.7"/>',
  cc:'<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M10.5 9.8a2.2 2.2 0 1 0 0 4.4M16.5 9.8a2.2 2.2 0 1 0 0 4.4"/>',
  contrast:'<circle cx="12" cy="12" r="9"/><path fill="currentColor" stroke="none" d="M12 3a9 9 0 0 1 0 18V3z"/>',
  undo:'<path d="M9 14L4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/>',
  shapeCircle:'<circle cx="12" cy="12" r="6" fill="currentColor" stroke="none"/>',
  shapeDiamond:'<polygon points="12 4 20 12 12 20 4 12" fill="currentColor" stroke="none"/>',
  shapeTriangle:'<polygon points="12 4 21 19 3 19" fill="currentColor" stroke="none"/>',
  shapeSquare:'<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.6"/><circle cx="12" cy="17.2" r=".7" fill="currentColor" stroke="none"/>',
  bug:'<rect x="7" y="8" width="10" height="11" rx="5"/><path d="M9 8V6a3 3 0 0 1 6 0v2M4 11h3M17 11h3M4 16h3M17 16h3M5 7l2.5 2M19 7l-2.5 2"/>'
 }

 function svg(name,size=14,cls=''){
  const body=PATHS[name]||PATHS.spark
  return `<svg class="sIco${cls?' '+cls:''}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:inline-block;vertical-align:-0.16em;flex:none">${body}</svg>`
 }
 function el(name,size=14,cls=''){
  const span=document.createElement('span')
  span.style.cssText='display:inline-flex;align-items:center;flex:none'
  span.innerHTML=svg(name,size,cls)
  return span.firstElementChild
 }
 function hydrate(root=document){
  root.querySelectorAll('[data-sico]').forEach(node=>{
   if(node.querySelector('.sIco'))return
   const name=node.dataset.sico
   const size=Number(node.dataset.sicoSize||14)
   node.insertAdjacentHTML('afterbegin',svg(name,size)+' ')
  })
 }
 window.Ico={svg,el,hydrate}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>hydrate())
 else hydrate()
})()
