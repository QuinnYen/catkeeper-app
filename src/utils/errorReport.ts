// 前端錯誤回報：ErrorBoundary 與全域 error／unhandledrejection 呼叫，用 sendBeacon 送到雲端函式 clientErrorReport（只寫進 Cloud Logging）。
// 本機開發沒有網址就不送。同一個工作階段最多送 5 則、相同訊息只送一次，避免錯誤迴圈洗版。
const URL_ = import.meta.env.VITE_TOKEN_EXCHANGE_URL?.replace('/lineLogin', '/clientErrorReport')
const MAX_PER_SESSION = 5
const seen = new Set<string>()

export type ErrorKind = 'boundary' | 'error' | 'rejection'

export const reportError = (kind: ErrorKind, err: unknown) => {
  const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : 'non-error thrown')
  console.error(e)
  if (!URL_ || seen.size >= MAX_PER_SESSION || seen.has(e.message)) return
  seen.add(e.message)
  try {
    // text/plain 是簡單請求，不會觸發 CORS 預檢
    navigator.sendBeacon(URL_, new Blob([JSON.stringify({ kind, message: e.message, stack: e.stack, page: location.origin + location.pathname, ua: navigator.userAgent })], { type: 'text/plain' }))
  } catch { /* 回報失敗不能再造成錯誤 */ }
}

export const installGlobalErrorReport = () => {
  window.addEventListener('error', (ev) => reportError('error', ev.error ?? ev.message))
  window.addEventListener('unhandledrejection', (ev) => reportError('rejection', ev.reason))
}
