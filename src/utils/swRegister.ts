// Service Worker 的註冊與更新（P19 第 2 階段）。
// 兩支 Service Worker：/sw.js 是最小版（只為了可安裝，不快取、不攔截）；/sw-app.js 是離線外殼版。
// 只有「App 模式」（已安裝的 PWA、Android TWA）或手動開啟（localStorage cs_offline_shell=1，測試與先行使用者用）才註冊離線外殼版；
// LINE 內建瀏覽器永遠不啟用。同一個網域在同一個瀏覽器只有一個註冊：離線外殼版註冊過後，一般分頁也沿用它，不會被最小版蓋回去。
export const OFFLINE_SHELL_FLAG = 'cs_offline_shell'
const TWA_KEY = 'cs_twa'
const APP_SW = '/sw-app.js'
const BASIC_SW = '/sw.js'

interface Env {
  matchMedia?: (q: string) => { matches: boolean }
  navigatorStandalone?: boolean
  referrer?: string
  userAgent?: string
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
  session?: Pick<Storage, 'getItem' | 'setItem'> | null
}

const browserEnv = (): Env => {
  const safe = <T,>(f: () => T): T | null => { try { return f() } catch { return null } }
  return {
    matchMedia: (q) => window.matchMedia(q),
    navigatorStandalone: (navigator as Navigator & { standalone?: boolean }).standalone,
    referrer: document.referrer,
    userAgent: navigator.userAgent,
    storage: safe(() => localStorage),
    session: safe(() => sessionStorage),
  }
}

export const isLineBrowser = (ua = '') => /\bLine\//i.test(ua)

/** App 模式：已安裝的 PWA（display-mode）、iOS 主畫面、Android TWA（第一次載入的 referrer 是 android-app://，記進 sessionStorage 供之後的頁面用） */
export const isAppMode = (env: Env = browserEnv()): boolean => {
  const mm = env.matchMedia
  if (mm && ['standalone', 'fullscreen', 'minimal-ui'].some((m) => mm(`(display-mode: ${m})`).matches)) return true
  if (env.navigatorStandalone === true) return true
  if (env.referrer?.startsWith('android-app://')) {
    try { env.session?.setItem(TWA_KEY, '1') } catch { /* 存不了就只算這一次 */ }
    return true
  }
  try { return env.session?.getItem(TWA_KEY) === '1' } catch { return false }
}

/** 要不要啟用離線外殼版 */
export const wantsOfflineShell = (env: Env = browserEnv()): boolean => {
  if (isLineBrowser(env.userAgent)) return false
  if (isAppMode(env)) return true
  try { return env.storage?.getItem(OFFLINE_SHELL_FLAG) === '1' } catch { return false }
}

const scriptOf = (reg: ServiceWorkerRegistration | undefined) => (reg?.active ?? reg?.waiting ?? reg?.installing)?.scriptURL ?? ''

/** 註冊（失敗不影響使用）。要用哪一支：App 模式或手動開啟用離線外殼版；已經註冊過離線外殼版就繼續用它（LINE 內建瀏覽器除外）；否則最小版 */
export const registerServiceWorker = async () => {
  if (!('serviceWorker' in navigator)) return
  try {
    const existing = await navigator.serviceWorker.getRegistration()
    const line = isLineBrowser(navigator.userAgent)
    const app = !line && (wantsOfflineShell() || scriptOf(existing).endsWith(APP_SW))
    await navigator.serviceWorker.register(app ? APP_SW : BASIC_SW)
  } catch (e) {
    console.warn('service worker register failed', e)
  }
}

/** 有沒有等著接手的新版 Service Worker（已安裝完成、等使用者按更新） */
export const getWaitingWorker = async (): Promise<ServiceWorker | null> => {
  if (!('serviceWorker' in navigator)) return null
  try { return (await navigator.serviceWorker.getRegistration())?.waiting ?? null } catch { return null }
}

/** 新版裝好時通知（頁面載入後才出現的新版，以及載入當下就已經在等的）；回傳取消訂閱 */
export const onWaitingWorker = (cb: (w: ServiceWorker) => void): (() => void) => {
  if (!('serviceWorker' in navigator)) return () => {}
  let cancelled = false
  const watch = (reg: ServiceWorkerRegistration) => {
    if (reg.waiting && navigator.serviceWorker.controller) cb(reg.waiting)
    reg.addEventListener('updatefound', () => {
      const w = reg.installing
      w?.addEventListener('statechange', () => {
        // 有舊版在控制頁面時，新版 installed 就是「等待中」；第一次安裝（沒有 controller）不用提示
        if (w.state === 'installed' && navigator.serviceWorker.controller && !cancelled) cb(w)
      })
    })
  }
  navigator.serviceWorker.getRegistration().then((reg) => { if (reg && !cancelled) watch(reg) }).catch(() => {})
  return () => { cancelled = true }
}

/** 向瀏覽器要求檢查新版 Service Worker（失敗不處理） */
export const checkForWorkerUpdate = () => {
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {})
}

/** 「立即更新」：有等待中的新版就叫它接手，接手後重新載入；沒有（或 3 秒內沒換）就直接重新載入 */
export const applyUpdate = (waiting: ServiceWorker | null) => {
  if (!waiting || !('serviceWorker' in navigator)) { window.location.reload(); return }
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true })
  waiting.postMessage({ type: 'SKIP_WAITING' })
  setTimeout(() => window.location.reload(), 3000)
}

const EARLY_MS = 15000 // 載入後這段時間內發現的新版視為「剛啟動」，自動換版（還沒輸入東西）
const AUTO_GUARD_KEY = 'cs_sw_auto_applied'
const AUTO_GUARD_MS = 60000 // 自動換版後一分鐘內不再自動換，避免重新載入迴圈

/** 剛啟動時自動換新版：現在發現的新版若在載入後 EARLY_MS 內，直接接手並重新載入；回傳 true 表示已處理（不用再顯示提示） */
export const autoApplyIfEarly = (waiting: ServiceWorker): boolean => {
  if (performance.now() > EARLY_MS) return false
  try {
    const last = Number(sessionStorage.getItem(AUTO_GUARD_KEY) ?? 0)
    if (Date.now() - last < AUTO_GUARD_MS) return false
    sessionStorage.setItem(AUTO_GUARD_KEY, String(Date.now()))
  } catch { return false }
  applyUpdate(waiting)
  return true
}

/** App 退到背景時，讓等待中的新版先接手（不重新載入），下次開啟（含離線）就是新版外殼 */
export const prepareUpdateInBackground = (waiting: ServiceWorker | null) => {
  waiting?.postMessage({ type: 'SKIP_WAITING' })
}
