// Service Worker 的註冊與更新（P19 第 2 階段）。
// 兩支 Service Worker：/sw.js 是最小版（只為了可安裝，不快取、不攔截）；/sw-app.js 是離線外殼版。
// 除了 LINE 內建瀏覽器（LIFF 的 WebView 對 Service Worker 支援不穩，且離線不可能進入），所有瀏覽器與 App 模式都註冊離線外殼版。
const APP_SW = '/sw-app.js'
const BASIC_SW = '/sw.js'

export const isLineBrowser = (ua = '') => /\bLine\//i.test(ua)

/** 註冊（失敗不影響使用）：LINE 內建瀏覽器用最小版，其餘用離線外殼版 */
export const registerServiceWorker = async () => {
  if (!('serviceWorker' in navigator)) return
  try {
    await navigator.serviceWorker.register(isLineBrowser(navigator.userAgent) ? BASIC_SW : APP_SW)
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
