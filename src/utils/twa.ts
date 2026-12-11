// 是否在 Google Play 的 TWA（Trusted Web Activity）裡開啟：TWA 啟動時 document.referrer 是 android-app://套件名稱。
// 只有第一次載入看得到 referrer，站內導覽後會消失，所以偵測到就記在 sessionStorage，之後直接用記錄。
// 純判斷（detectTwa）與讀寫分開，方便單元測試。
const KEY = 'cs-twa'

export const detectTwa = ({ referrer = '', stored = null }: { referrer?: string; stored?: string | null } = {}) => {
  if (typeof referrer === 'string' && referrer.startsWith('android-app://')) return true
  return stored === '1'
}

export const isTwa = () => {
  try {
    const hit = detectTwa({ referrer: document.referrer, stored: sessionStorage.getItem(KEY) })
    if (hit) sessionStorage.setItem(KEY, '1')
    return hit
  } catch {
    return detectTwa({ referrer: typeof document === 'undefined' ? '' : document.referrer })
  }
}
