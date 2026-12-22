// Cache only the generic app shell. Account data and recordings live in a
// separate per-user IndexedDB, never in the shared HTTP cache.
const VERSION = "grove-shell-2"
const files = [
  "/",
  "/favicon.svg",
  "/manifest.webmanifest",
  "/dm.woff2",
  "/kai/kaiyuan-kai-sc.css",
  "/kai/fonts/KaiyuanKaiSC-400-001.woff2",
  "/kai/fonts/KaiyuanKaiSC-400-002.woff2",
  "/kai/fonts/KaiyuanKaiSC-400-003.woff2",
  "/kai/fonts/KaiyuanKaiSC-400-004.woff2",
  "/kai/fonts/KaiyuanKaiSC-400-005.woff2",
  "/kai/fonts/KaiyuanKaiSC-400-009.woff2",
  "/kai/fonts/KaiyuanKaiSC-400-011.woff2",
  "/kai/fonts/KaiyuanKaiSC-400-015.woff2",

  "/landscape.webp",
  "/phone.webp",
  "/hanzi-template.csv",
  "/icon-192.png",
  "/icon-512.png",
  "/mask-512.png",
  ...Array.from({ length: 10 }, (_, i) => "/audio/" + i + ".mp3"),
]
const known = (url) =>
  url.origin === location.origin &&
  (files.includes(url.pathname) || /^\/(assets|_next\/static|kai\/fonts)\//.test(url.pathname))
async function keep(url) {
  const resp = await fetch(url, { credentials: "include" })
  if (resp.ok && !resp.redirected && resp.status === 200) {
    const cache = await caches.open(VERSION)
    await cache.put(url, resp.clone()).catch(() => {})
  }
  return resp
}
self.addEventListener("install", (e) =>
  e.waitUntil(Promise.allSettled(files.map(keep)).then(() => self.skipWaiting())),
)
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      await Promise.all(
        (await caches.keys())
          .filter((k) => k.startsWith("grove-shell-") && k !== VERSION)
          .map((k) => caches.delete(k)),
      )
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener("message", (e) => {
  if (Array.isArray(e.data?.assets))
    e.waitUntil(
      Promise.allSettled(e.data.assets.filter((f) => known(new URL(f, location.href))).map(keep)),
    )
})
self.addEventListener("fetch", (e) => {
  const req = e.request,
    url = new URL(req.url)
  if (req.method !== "GET" || !known(url) || req.headers.has("RSC") || url.searchParams.has("_rsc"))
    return
  if (req.mode === "navigate" && url.pathname === "/") {
    e.respondWith(keep("/").catch(async () => (await caches.match("/")) || Response.error()))
  } else if (url.pathname !== "/") {
    e.respondWith((async () => (await caches.match(req, { ignoreVary: true })) || keep(req))())
  }
})
