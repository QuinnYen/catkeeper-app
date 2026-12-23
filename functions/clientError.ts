// 前端錯誤回報：App 的 ErrorBoundary 與全域 error／unhandledrejection 用 sendBeacon 送來（src/utils/errorReport.ts）。
// 沒有登入、任何人都能送，所以和 CSP 報告一樣：限制大小、只留幾個欄位、網址去掉查詢字串與 #、每個 IP 限制次數（index.ts），
// 只寫進 Cloud Logging（搜尋 client-error），不存資料庫。

const MAX_BODY_BYTES = 8 * 1024
const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined)

const KINDS = new Set(['boundary', 'error', 'rejection'])

// 網址只留「協定://主機/路徑」，查詢字串與 # 後面可能帶 OAuth 授權碼、群組 id
const stripUrl = (v: unknown) => {
  if (typeof v !== 'string') return undefined
  const cut = v.search(/[?#]/)
  return (cut === -1 ? v : v.slice(0, cut)).slice(0, 200)
}

/** 把瀏覽器送來的錯誤整理成小物件；格式不對回傳 null。 */
export const summarizeClientError = (raw: unknown) => {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_BODY_BYTES) return null
  let json: unknown
  try { json = JSON.parse(raw) } catch { return null }
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null
  const b = json as Record<string, unknown>
  if (typeof b.message !== 'string' || b.message.length === 0) return null
  return {
    kind: typeof b.kind === 'string' && KINDS.has(b.kind) ? b.kind : 'error',
    message: clip(b.message, 300)!,
    stack: clip(b.stack, 2000),
    page: stripUrl(b.page),
    ua: clip(b.ua, 200),
  }
}

export const CLIENT_ERROR_MAX_BYTES = MAX_BODY_BYTES
