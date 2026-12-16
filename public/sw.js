// Cache only the editor shell and immutable app bundles, never project content or RSC responses.
const cacheName = 'html-viewer-shell-v2'
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil((async () => {
  await caches.delete('html-viewer-shell-v1')
  await self.clients.claim()
})()))
self.addEventListener('message', event => {
  if (!Array.isArray(event.data)) return
  const files = event.data.filter(path => typeof path==='string' && path.startsWith('/_next/static/'))
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(['/', '/viewer.webp','/manifest.webmanifest','/icon-48.png',...new Set(files)])))
})
self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin) return
  if (request.mode==='navigate' && url.pathname==='/') {
    event.respondWith(fetch(request).catch(()=>caches.match('/')))
  } else if(url.pathname.startsWith('/_next/static/')) {
    event.respondWith((async()=>{
      const cache = await caches.open(cacheName)
      const hit = await cache.match(request)
      if(hit) return hit
      const response = await fetch(request)
      if(response.ok) await cache.put(request,response.clone()).catch(()=>{})
      return response
    })())
  } else if (['/viewer.webp','/manifest.webmanifest','/icon-48.png'].includes(url.pathname)){
    event.respondWith(fetch(request).catch(()=>caches.match(request)))
  }
})
