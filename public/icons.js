// 247ctrl Custom Precision SVG Icon Registry (zero emojis, 1.75px broadcast stroke)
;(()=>{
 const PATHS={
  progress:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="9" pathLength="3" transform="rotate(-90 12 12)"/>',
  remove:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13m-8 4v5m4-5v5"/>',
  archive:'<path d="M3 4h18v5H3zM5 9v11h14V9m-9 4h4"/>',
  fullscreen:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  up:'<path d="M12 20V4m-7 7 7-7 7 7"/>',
  down:'<path d="M12 4v16m-7-7 7 7 7-7"/>',
  room:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  playlist:'<path d="M3 5h18M3 11h10M3 17h6"/><path d="M15 14l6 3.5-6 3.5z"/>',
  signal:'<circle cx="12" cy="12" r="2"/><path d="M7.6 7.6a6.2 6.2 0 0 0 0 8.8m8.8-8.8a6.2 6.2 0 0 1 0 8.8M4.7 4.7a10.3 10.3 0 0 0 0 14.6M19.3 4.7a10.3 10.3 0 0 1 0 14.6"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M7 14h2m4 0h3m-9 3h2"/>',
  pulse:'<path d="M2 12h5l3-8 4 16 3-8h5"/>',
  sliders:'<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
  upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  monitor:'<rect x="2" y="4" width="20" height="14" rx="3"/><path d="M12 18v3m-4 0h8M10 8l5 3-5 3z"/>',
  stack:'<path d="M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',
  bars:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  more:'<g stroke-width="3.5"><path d="M5 12h.01M12 12h.01M19 12h.01"/></g>',
  right:'<path d="M9 6l6 6-6 6"/>',
  external:'<path d="M6 18L18 6M6 6h12v12"/>',
  close:'<path d="M6 6l12 12M6 18 18 6"/>',
  loop:'<path d="M21 11V9a3 3 0 0 0-3-3H4m3-3L4 6l3 3m-4 4v2a3 3 0 0 0 3 3h14m-3-3 3 3-3 3"/>',
  time:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  book:'<path d="M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14"/>',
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
 // The off-air illustration is replaced by a recording when available.
 function landscape(){
  let seed=247
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  const range=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
  const ridge=(points,color,rough=1)=>{
   let d='M0 420'
   for(let i=1;i<points.length;i++){
    const [a,b]=points[i-1],[x,y]=points[i]
    for(let p=a;p<x;p+=4)d+='L'+p+' '+Math.round(b+(y-b)*(p-a)/(x-a)+rough*(rand()-.5))
   }
   return '<path fill="'+color+'" d="'+d+'L802 420Z"/>'
  }
  const pines=(x,y,size)=>'<path d="M0 -60l-6 20h3l-6 14h4l-8 18h7l-10 15h32L6-8h6L5-26h4L3-40h3Z" transform="translate('+x+' '+y+') scale('+size+')"/>'
  return `<svg class="cmArt" viewBox="0 0 800 410" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
   <rect width="800" height="410" fill="#282050"/>
   <circle cx="477" cy="238" r="388" fill="#352968"/>
   <circle cx="477" cy="238" r="312" fill="#47347e"/>
   <circle cx="477" cy="238" r="242" fill="#62479b"/>
   <circle cx="477" cy="238" r="190" fill="#8057b4"/>
   <circle cx="477" cy="238" r="150" fill="#b072bd"/>
   ${range(100,()=>'<circle fill="#f9e9ff" cx="'+Math.round(rand()*800)+'" cy="'+Math.round(rand()*200)+'" r="'+(rand()+.3).toFixed(1)+'" opacity="'+(.3+rand()*.65).toFixed(2)+'"/>')}
   <path d="M166 121l69-35-65 36zm412-55 26-14-24 14z" fill="#ead8ff"/>
   <g class="cmSun"><circle cx="477" cy="199" r="82" fill="#ffbd9b"/>
   <path fill="#ffd9ab" d="M397 181a82 82 0 0 1 160 0z"/></g>
   <path class="cmCloud" fill="#ef9db4" d="M591 217h175l-48-9h-69l-18 4h-19zM260 168h152l-23-4-65-2-22 3zM500 194h129l-11-4-31-1-17 3h-52Z"/>
   ${ridge([[0,175],[130,201],[216,154],[286,190],[342,172],[410,215],[444,205],[497,223],[565,193],[625,151],[687,195],[805,122]],'#8456a4',7)}
   ${ridge([[0,188],[122,113],[247,201],[292,199],[404,242],[475,228],[510,235],[660,159],[703,178],[805,129]],'#573d8a',9)}
   <path fill="#a878c8" d="M118 113l62 43-24-9 35 28-61-31 8 1zm542 46-37 28 25-10-9 10 34-20z"/>
   ${ridge([[0,125],[66,155],[156,208],[209,215],[275,235],[357,254],[599,255],[687,207],[805,176]],'#392866',6)}
   <path d="M0 249h800v161H0z" fill="#8155a0"/>
   <path class="cmReflection" d="M350 249h234l-46 7h-78l45 3-111 5h-77l95-11zm-21 39 104-8h-93l166-8-79 6h85l-143 10zm-25 26 52-8 106-4-81 8z" fill="#f99fb6"/>
   ${range(85,()=>'<path d="M'+Math.round(rand()*800)+' '+Math.round(250+rand()*108)+'h'+Math.round(5+rand()*89)+'" stroke="#e0a8ec" opacity=".45"/>')}
   ${ridge([[0,161],[50,201],[119,226],[273,266],[326,275],[0,276]],'#231d4f',5).replace('L802 420Z','L335 276H0Z')}
   <path fill="#261f51" d="M800 173 706 214 622 236 573 258 495 268 800 274Z"/>
   <g fill="#261f51">${range(90,i=>pines(590+i*2.5,257-i*.87,(.21+rand()*.6).toFixed(2)))}</g>
   ${ridge([[0,252],[61,301],[152,344],[319,386],[443,371],[525,350],[681,314],[803,249]],'#1a1838',5)}
   <g fill="#15142e">${range(100,i=>pines(i*3,260+Math.sqrt(i)*14,(.2+rand()*(1.5-i*.012)).toFixed(2)))}
   ${range(105,i=>pines(485+i*3,389-i*.98,(.3+rand()*(.4+i*.011)).toFixed(2)))}
   ${pines(37,316,3.1)}${pines(89,341,2.35)}${pines(763,327,2.7)}${pines(692,336,1.9)}</g>
   <path class="cmBirds" d="M365 133q9-3 14 4 4-8 14-7-9 2-13 11-6-7-15-8m-35-18q7-2 11 3 4-5 11-5-7 2-11 9-3-6-11-7" fill="#211838"/>
  </svg>`
 }
 window.Ico={svg,el,hydrate,landscape}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>hydrate())
 else hydrate()
})()
