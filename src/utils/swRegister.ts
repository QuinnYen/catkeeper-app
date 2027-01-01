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

const APPLY_TIMEOUT_MS = 8000

// 請瀏覽器現在就檢查並裝好新版 Service Worker（版本檢查發現新版時，裝好才跳提示，按下去不用再等下載）；
// 沒有註冊、沒有新版或裝失敗回傳 null
export const installNewWorker = async (): Promise<ServiceWorker | null> => {
  const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined)
  if (!reg) return null
  await reg.update().catch(() => {})
  if (reg.waiting) return reg.waiting
  const installing = reg.installing
  if (!installing) return null
  return new Promise((resolve) => {
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed') resolve(reg.waiting ?? installing)
      else if (installing.state === 'redundant') resolve(null)
    })
  })
}

/**
 * 「立即更新」：先讓新版 Service Worker 接手，接手後才重新載入。
 * 沒有等待中的新版時（提示是版本檢查觸發的、新版 worker 還沒裝好），先請瀏覽器檢查並裝好再接手；
 * 只重新載入的話，頁面程式碼是新的、外殼卻還是舊 worker，新 worker 稍後裝好又會再跳一次提示。
 * 沒有新 worker 可接手就直接重新載入；最多等 8 秒，超過一律重新載入（網路差時不卡住）
 */
export const applyUpdate = async (waiting: ServiceWorker | null) => {
  if (!('serviceWorker' in navigator)) { window.location.reload(); return }
  let timer: ReturnType<typeof setTimeout> | undefined
  const reload = () => { clearTimeout(timer); window.location.reload() }
  timer = setTimeout(reload, APPLY_TIMEOUT_MS)
  navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true })
  const worker = waiting ?? await installNewWorker()
  if (!worker) { reload(); return }
  worker.postMessage({ type: 'SKIP_WAITING' })
}

/** App 退到背景時，讓等待中的新版先接手（不重新載入），下次開啟（含離線）就是新版外殼 */
export const prepareUpdateInBackground = (waiting: ServiceWorker | null) => {
  waiting?.postMessage({ type: 'SKIP_WAITING' })
}
