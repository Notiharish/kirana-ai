'use strict';

const offlineCache = 'kirana-offline-v2';
const offlinePath = '/offline.html';

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(offlineCache).then(cache=>cache.add(offlinePath)));
});

self.addEventListener('activate',event=>{
  event.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then(keys=>Promise.all(keys
      .filter(key=>key.startsWith('kirana-offline-') && key!==offlineCache)
      .map(key=>caches.delete(key)))),
  ]));
});

self.addEventListener('fetch',event=>{
  const url = new URL(event.request.url);
  if (event.request.method!=='GET' || event.request.mode!=='navigate' ||
      url.origin!==self.location.origin || !['/','/index.html'].includes(url.pathname)) return;
  event.respondWith(fetch(event.request).catch(async()=>{
    const page = await (await caches.open(offlineCache)).match(offlinePath);
    return page ?? Response.error();
  }));
});
