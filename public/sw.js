const CACHE = 'skylance-pwa-v45'
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
]

// Broadcast install/caching progress to all open tabs so the loading screen shows real %
async function broadcast(msg) {
  try {
    const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })
    for (const c of clients) c.postMessage(msg)
  } catch {}
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      let done = 0
      const total = CORE_ASSETS.length
      for (const url of CORE_ASSETS) {
        try {
          const res = await fetch(url, { cache: 'no-cache' })
          if (res && res.ok) await cache.put(url, res)
        } catch {}
        done++
        const pct = Math.round((done / total) * 100)
        await broadcast({ type: 'CACHE_PROGRESS', done, total, pct, asset: url })
      }
      await broadcast({ type: 'OFFLINE_READY', pct: 100, cache: CACHE })
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => broadcast({ type: 'OFFLINE_READY', pct: 100, cache: CACHE })),
  )
})

function isCacheableAsset(url) {
  return (
    /\.(glb|gltf|wasm|woff2?|jpg|jpeg|png|webp|svg|css|js|webmanifest)(\?.*)?$/i.test(url.pathname) ||
    url.hostname === 'threejs.org' ||
    url.hostname === 'www.gstatic.com'
  )
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return
  const url = new URL(e.request.url)

  // Cache-first for immutable models, WASM, fonts, and official Three.js textures/assets
  if (isCacheableAsset(url) && !/index\.html$/i.test(url.pathname)) {
    e.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(e.request)
        if (hit) return hit
        try {
          const res = await fetch(e.request)
          if (res && (res.status === 200 || res.type === 'opaque')) {
            cache.put(e.request, res.clone()).catch(() => {})
          }
          return res
        } catch {
          return hit || Response.error()
        }
      }),
    )
    return
  }

  // Network-first with offline cache fallback for HTML app shell
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone()
          caches.open(CACHE).then((cache) => cache.put(e.request, copy)).catch(() => {})
        }
        return res
      })
      .catch(() => caches.match(e.request).then((hit) => hit || caches.match('./index.html'))),
  )
})
