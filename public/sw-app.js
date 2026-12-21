/* global __PRECACHE_URLS__ */
// 離線外殼 Service Worker（P19 第 2 階段）：除了 LINE 內建瀏覽器，所有瀏覽器與 App 模式都註冊，見 src/utils/swRegister.ts。
// __SW_VERSION__ 與 __PRECACHE_URLS__ 由 vite.config.js 的 swPrecache 外掛在建置時換掉（dist/sw-app.js）；
// 直接用 public/ 這份（開發模式）沒有換，不會被註冊（只有正式環境才註冊）。
// 規則：
// 1. install：把清單全部抓進 catkeeper-shell-{版本}，任何一個失敗整個安裝失敗（舊版繼續用，下次再試）。
//    不自動接管：等頁面（UpdateBanner）按「立即更新」傳來 SKIP_WAITING 才換版，免得使用者填資料到一半被重新載入。
// 2. activate：刪掉其他版本的快取，接管目前的頁面。
// 3. fetch：開頁面（navigate）網路優先，逾時或失敗退回快取的 index.html；/assets 與清單內的檔案快取優先；
//    其他（API、Firestore、第三方、/.well-known、/auth 登入導回、說明網站）完全不攔截。
const VERSION = '__SW_VERSION__'
const PRECACHE = __PRECACHE_URLS__
const CACHE_PREFIX = 'catkeeper-shell-'
const CACHE = CACHE_PREFIX + VERSION
const NAV_TIMEOUT_MS = 3000
const PRECACHED = new Set(PRECACHE)
// 開頁面但不是 App 本體的路徑：不攔截
const NOT_APP = [/^\/learn(\/|$)/, /^\/\.well-known\//, /^\/auth\//, /^\/privacy\.html$/, /^\/terms\.html$/, /^\/sw(-app)?\.js$/]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.all(PRECACHE.map((url) => cache.add(new Request(url, { cache: 'reload' }))))),
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const withTimeout = (promise, ms) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('timeout')), ms)
  promise.then((v) => { clearTimeout(t); resolve(v) }, (e) => { clearTimeout(t); reject(e) })
})

const navigate = async (request) => {
  try {
    return await withTimeout(fetch(request), NAV_TIMEOUT_MS)
  } catch {
    const cache = await caches.open(CACHE)
    return (await cache.match('/index.html')) || Response.error()
  }
}

const staticFile = async (request, url) => {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(url.pathname, { ignoreSearch: true })
  if (hit) return hit
  const res = await fetch(request)
  // 清單以外的 /assets 檔（例如新版的懶載入檔）抓到就存起來，之後離線也有
  if (res.ok && url.pathname.startsWith('/assets/')) cache.put(request, res.clone())
  return res
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || request.cache === 'no-store' || request.cache === 'reload') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (NOT_APP.some((re) => re.test(url.pathname))) return
  if (request.mode === 'navigate') {
    event.respondWith(navigate(request))
    return
  }
  if (url.pathname.startsWith('/assets/') || PRECACHED.has(url.pathname)) event.respondWith(staticFile(request, url))
})
