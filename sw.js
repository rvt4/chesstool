// Offline support. Online: always fetch the latest site files (so your GitHub
// updates show up) and keep a copy. Offline: serve the saved copy.
const CACHE='chesstool-offline-v1';
const SITE=['./','index.html','styles.css','manifest.webmanifest','icon.png',
  'js/core.js','js/app.js','js/calc.js','js/cmplan.js',
  'data/arrows.js','data/mygames.js','data/plans.js','data/positional.js','data/puzzles.js',
  'data/repertoire.js','data/repertoire_v233.js','data/slav.js'];
const ENGINE='https://cdn.jsdelivr.net/npm/stockfish.js@10.0.2/stockfish.js';
// Outside files that never change once published: saved copy first.
const STATIC_HOSTS=['cdn.jsdelivr.net','fonts.googleapis.com','fonts.gstatic.com'];

self.addEventListener('install',e=>{
  e.waitUntil(caches.open(CACHE).then(async c=>{
    // one missing file must not stop the rest from being saved
    await Promise.all([...SITE,ENGINE].map(u=>c.add(new Request(u,{cache:'reload'})).catch(()=>{})));
    await self.skipWaiting();
  }));
});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));

async function save(req,res){
  if(res&&(res.ok||res.type==='opaque')){const c=await caches.open(CACHE);await c.put(req,res.clone());}
  return res;
}
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(STATIC_HOSTS.includes(url.hostname)){
    e.respondWith(caches.match(req).then(hit=>hit||fetch(req).then(r=>save(req,r))));
  }else if(url.origin===self.location.origin){
    e.respondWith(fetch(req,{cache:'no-cache'}).then(r=>save(req,r)).catch(async()=>
      (await caches.match(req))||(await caches.match(req,{ignoreSearch:true}))||Response.error()));
  }
  // everything else (e.g. chess.com imports) goes straight to the network
});
