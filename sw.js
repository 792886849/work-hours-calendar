const CACHE = 'work-hours-pwa-v9';
const FILES = ['./','./index.html','./style.css?v=9','./lunar.js?v=9','./holidays.js?v=9','./app.js?v=9','./manifest.webmanifest','./icon.png'];
self.addEventListener('install',(event)=>event.waitUntil(caches.open(CACHE).then((cache)=>cache.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',(event)=>event.waitUntil(caches.keys().then((keys)=>Promise.all(keys.filter((key)=>key!==CACHE).map((key)=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',(event)=>{
  const request=event.request;
  if(request.method!=='GET'||new URL(request.url).origin!==self.location.origin)return;
  event.respondWith(fetch(request).then((response)=>{
    if(response&&response.ok){const copy=response.clone();caches.open(CACHE).then((cache)=>cache.put(request,copy));}
    return response;
  }).catch(()=>caches.match(request).then((cached)=>{
    if(cached)return cached;
    if(request.mode==='navigate')return caches.match('./index.html');
    return Response.error();
  })));
});
