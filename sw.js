/**
 * PizuGrafika service worker — scripts/pwa.mjs copies it into the build as /sw.js and puts the
 * build's file list in place of __BUILD__; never deploy this file as is.
 *
 * - On install: every page (/, /kod-qr/ …) and every file the app needs (/assets with the
 *   HEIC, WebP and AVIF encoders, icons…) goes into one cache per version, each checked against
 *   its SHA-256 from the build — a half-copied deployment fails the install and the previous
 *   version stays.
 * - The multithreaded AVIF encoder runs only on cross-origin isolated pages, which this site is
 *   not: cached the first time a browser fetches it, if ever (one cache per content revision).
 * - Images shared to the installed app (Android „Udostępnij”, manifest share_target) are kept
 *   in their own cache until the page takes them (lib/pwa.ts).
 * - A new version installs in the background and waits; the page shows „Jest nowa wersja”
 *   (lib/pwa.ts) and switches only when the visitor clicks „Odśwież” (or closes every tab).
 */
const BUILD = {"app":"0.9.1","version":"41f45395f96b","hashLength":16,"base":"/grafika/","pages":["/grafika/","/grafika/kadruj-zdjecie/","/grafika/kod-qr/","/grafika/konwertuj-zdjecia/","/grafika/zaslon-i-znak-wodny/"],"offlinePage":"/grafika/404.html","precache":[["/grafika/","47852410a98b0bcf"],["/grafika/kadruj-zdjecie/","86e9b12c1555ec84"],["/grafika/kod-qr/","34181d34051f9cfe"],["/grafika/konwertuj-zdjecia/","987e9f08164f0e59"],["/grafika/zaslon-i-znak-wodny/","ca7c30465b7fc639"],["/grafika/favicon.svg","3187206ad882a731"],["/grafika/settings-init.js","b3bd50946d6543d8"],["/grafika/fonts.css","9b10bc1296daea20"],["/grafika/fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2","18b2a1a39a2fa298"],["/grafika/fonts/atkinson-hyperlegible-next-latin-ext-wght-normal.woff2","7dae0c6c66af1aec"],["/grafika/404.html","8d4086f4c671e437"],["/grafika/404.css","3c181cf453dbda73"],["/grafika/manifest.webmanifest","7193153fefd397c6"],["/grafika/icon-192.png","fcc3189a34a48e40"],["/grafika/icon-512.png","354e5890b37fff91"],["/grafika/icon-maskable-512.png","3276eca901ad3be0"],["/grafika/apple-touch-icon.png","9a3cc75c02ac51c9"],["/grafika/assets/ConvertImages-C26oogNV.js","b5612cfed2f461f5"],["/grafika/assets/CropResize-CVzRRlYb.js","dd53a178ee897ffd"],["/grafika/assets/QrCode-C0jSR1Ho.js","5e6b7a0dd9412eed"],["/grafika/assets/RedactWatermark-B29skr7F.js","995ca8aa6636a289"],["/grafika/assets/avif_enc-B3-f0xkY.js","c5f826192ad41c67"],["/grafika/assets/avif_enc-Co4TcJko.wasm","d9f2a95164362af4"],["/grafika/assets/crop-MqmGbkpt.js","00d86cd96a79a2aa"],["/grafika/assets/encode-D1V32o0e.js","6da95ab7e17c72c9"],["/grafika/assets/encode-DSKK0i4X.js","3adad45addcf2033"],["/grafika/assets/encode.worker-CMC1DkQC.js","972160524d230ba7"],["/grafika/assets/esm-mZAPAzZp.js","8e98ae64583369ad"],["/grafika/assets/files-Cr1imKNp.js","1dfa900d804b3d58"],["/grafika/assets/full.esm-BoelnZXV.js","fbad3586a6c26a12"],["/grafika/assets/heic.worker-L1Y982FS.js","fb683da40d4a1f68"],["/grafika/assets/index-BSl9Q0SP.js","e2c9233cf08f2023"],["/grafika/assets/index-BbC8zn-k.css","dfa49a1dc8afe892"],["/grafika/assets/libheif-BfiPCEgt.wasm","184d3d20f8323877"],["/grafika/assets/licenses-B5DDOber.js","607ce933256b4636"],["/grafika/assets/metadata-Do2n2TED.js","5fc3689532c6c39a"],["/grafika/assets/triangle-alert-CQNY63R7.js","9486f80d59951c4c"],["/grafika/assets/webp_enc-BpZvKflB.wasm","b6085bb6702f144e"],["/grafika/assets/webp_enc-DBWorT4o.js","20f7eeca1101d76e"],["/grafika/assets/webp_enc_simd-CFvKQ_80.wasm","39c279269ec1163b"],["/grafika/assets/webp_enc_simd-PhpcE9Fp.js","955610c3c774538a"]],"lazy":[{"cache":"pizugrafika-avif-mt-63c3064fa6be","prefix":"/grafika/assets/avif_enc_mt"},{"cache":"pizugrafika-opendyslexic-6783e5182b1f","prefix":"/grafika/fonts/opendyslexic-"}],"shareAction":"/grafika/udostepnij","shareField":"images"}
const APP_CACHE = `pizugrafika-app-${BUILD.version}`
const SHARE_CACHE = 'pizugrafika-share'
const PRECACHED = new Set(BUILD.precache.map(([path]) => path))
const PAGES = new Set(BUILD.pages)

async function sha256(body) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', body))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, BUILD.hashLength)
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(APP_CACHE)
      await Promise.all(
        BUILD.precache.map(async ([path, hash]) => {
          // a hashed name never changes its content, so the HTTP cache may answer; the rest is revalidated
          const response = await fetch(path, { cache: path.startsWith(BUILD.base + 'assets/') ? 'default' : 'no-cache' })
          if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
          const body = await response.clone().arrayBuffer()
          if ((await sha256(body)) !== hash) throw new Error(`${path}: treść inna niż w wersji ${BUILD.version}`)
          // a redirected response cannot answer a navigation — store a plain copy
          await cache.put(path, response.redirected ? new Response(body, response) : response)
        })
      )
    })()
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const current = new Set([APP_CACHE, SHARE_CACHE, ...BUILD.lazy.map((group) => group.cache)])
      for (const name of await caches.keys()) {
        if (name.startsWith('pizugrafika-') && !current.has(name)) await caches.delete(name)
      }
      // The first install takes over the page that registered it, so files a tool fetches
      // during that first visit are cached too. Later versions get here only after „Odśwież”.
      await self.clients.claim()
    })()
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  const path = url.pathname
  if (request.method === 'POST' && path === BUILD.shareAction) return event.respondWith(receiveShare(request))
  if (request.method !== 'GET' || request.headers.has('range')) return
  if (request.mode === 'navigate') {
    event.respondWith(page(path, url, request))
  } else if (PRECACHED.has(path)) {
    event.respondWith(fromCache(path, request))
  } else {
    const group = BUILD.lazy.find((entry) => path.startsWith(entry.prefix))
    if (group) event.respondWith(onFirstUse(event, group.cache, path, request))
  }
  // anything else (sitemap.xml, og-image.png …) goes to the server as usual
})

// Query strings (?utm_source=…) do not change a page, so /?x and / share one copy
async function fromCache(path, request) {
  return (await caches.match(path, { cacheName: APP_CACHE })) ?? fetch(request)
}

async function page(path, url, request) {
  if (PAGES.has(path)) return fromCache(path, request)
  // /kod-qr → /kod-qr/, as the server does — offline too
  if (PAGES.has(`${path}/`)) return Response.redirect(`${url.origin}${path}/${url.search}`, 301)
  try {
    return await fetch(request)
  } catch {
    return (await caches.match(BUILD.offlinePage, { cacheName: APP_CACHE })) ?? Response.error()
  }
}

async function onFirstUse(event, cacheName, path, request) {
  const cache = await caches.open(cacheName)
  const hit = await cache.match(path)
  if (hit) return hit
  const response = await fetch(request)
  if (response.status === 200 && response.type === 'basic') event.waitUntil(cache.put(path, response.clone()))
  return response
}

// The images go into SHARE_CACHE (replacing anything never taken), then the app opens with
// ?udostepnione and lib/pwa.ts takes them out. Never an error page: at worst the app opens empty.
async function receiveShare(request) {
  try {
    const form = await request.formData()
    const files = form.getAll(BUILD.shareField).filter((entry) => typeof entry !== 'string')
    await caches.delete(SHARE_CACHE)
    const cache = await caches.open(SHARE_CACHE)
    await Promise.all(
      files.map((file, i) =>
        cache.put(`${BUILD.base}udostepnione/${i}`, new Response(file, {
          headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) },
        }))
      )
    )
  } catch (error) {
    console.error('PizuGrafika: nie udało się przyjąć udostępnionych zdjęć', error)
  }
  return Response.redirect(`${self.location.origin}${BUILD.base}?udostepnione`, 303)
}
