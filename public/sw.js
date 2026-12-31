// 247ctrl Pocket Remote Service Worker
// Caches the mobile PWA shell (network-first with offline fallback) so Home Screen
// launches work instantaneously even during brief Wi-Fi dead zones.
const CACHE='247ctrl-remote-v1'
const SHELL=[
 '/remote',
 '/remote.css',
 '/remote.js',
 '/state.js',
 '/icons.js',
 '/mark.svg',
 '/manifest.webmanifest',
 '/geist.woff2',
 '/geist-mono.woff2'
]

self.addEventListener('install',e=>{
 e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).catch(()=>{}))
 self.skipWaiting()
})

self.addEventListener('activate',e=>{
 e.waitUntil(
  caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))
 )
 self.clients.claim()
})

self.addEventListener('fetch',e=>{
 const req=e.request
 if(req.method!=='GET')return
 const url=new URL(req.url)
 if(url.origin!==self.location.origin)return
 if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/video/'))return
 e.respondWith(
  fetch(req)
   .then(res=>{
    if(res.ok&&SHELL.includes(url.pathname)){
     const copy=res.clone()
     caches.open(CACHE).then(c=>c.put(req,copy)).catch(()=>{})
    }
    return res
   })
   .catch(()=>caches.match(req).then(m=>m||caches.match('/remote')))
 )
})
