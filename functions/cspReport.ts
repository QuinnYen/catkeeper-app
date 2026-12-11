// CSP 違規報告：瀏覽器在違反政策時 POST 到 report-uri（index.html 與 sharePage 的 Report-Only 標頭）。
// 沒有登入、任何人都能送，所以：限制大小、只留幾個欄位、網址去掉查詢字串與 # 後面（可能帶 OAuth 授權碼、群組 id 等）、
// 每個 IP 限制次數（index.ts），只寫進 Cloud Logging（搜尋 csp-violation），不存資料庫。

const MAX_BODY_BYTES = 8 * 1024
const clip = (v: unknown, n = 200) => (typeof v === 'string' ? v.slice(0, n) : undefined)

// 網址只留「協定://主機/路徑」；不是網址（例如 inline、eval、data、blob 這類關鍵字）原樣保留
const stripUrl = (v: unknown) => {
  if (typeof v !== 'string') return undefined
  const cut = v.search(/[?#]/)
  return clip(cut === -1 ? v : v.slice(0, cut))
}

/**
 * 把瀏覽器送來的報告整理成小物件；不是違規報告回傳 null。
 * 支援舊格式（report-uri：{ 'csp-report': {...} }）與新格式（Reporting API：[{ type: 'csp-violation', body: {...} }]）。
 */
export const summarizeCspReport = (raw: unknown) => {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_BODY_BYTES) return null
  let json: unknown
  try { json = JSON.parse(raw) } catch { return null }
  const parsed = json as { 'csp-report'?: unknown } | { type?: string; body?: unknown }[] | null
  const body = (Array.isArray(parsed) ? parsed.find((r) => r?.type === 'csp-violation')?.body : parsed?.['csp-report']) as Record<string, unknown> | null | undefined
  if (!body || typeof body !== 'object') return null
  const pick = (a: string, b: string) => body[a] ?? body[b]
  return {
    directive: clip(pick('effective-directive', 'effectiveDirective') ?? pick('violated-directive', 'violatedDirective'), 60),
    blocked: stripUrl(pick('blocked-uri', 'blockedURL')),
    document: stripUrl(pick('document-uri', 'documentURL')),
    source: stripUrl(pick('source-file', 'sourceFile')),
    line: Number.isInteger(pick('line-number', 'lineNumber')) ? (pick('line-number', 'lineNumber') as number) : undefined,
    disposition: clip(body.disposition, 20),
  }
}

export const CSP_REPORT_MAX_BYTES = MAX_BODY_BYTES
