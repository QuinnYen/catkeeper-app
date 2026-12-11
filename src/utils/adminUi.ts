// 管理員「邀請碼」頁的畫面用工具：到期日與毫秒互轉、邀請碼狀態、伺服器錯誤代碼 → i18n key。

/** <input type="date"> 的值（YYYY-MM-DD，本地時區）→ 當天 23:59:59 的毫秒；空字串回傳 null（讓伺服器用預設） */
export const dateToExpireMs = (value: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59).getTime() : null
}

/** 毫秒 → <input type="date"> 的值（本地時區） */
export const expireMsToDate = (ms: unknown) => {
  if (typeof ms !== 'number') return ''
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** 邀請碼目前的狀態：用完優先於過期（用完後到期日會縮短到一天後，兩者都成立時顯示「已用完」比較貼近實際原因） */
export const codeStatus = (c: { usedCount?: number; maxUses: number; expireAtMs?: number }, nowMs: number) => {
  if ((c.usedCount || 0) >= c.maxUses) return 'usedUp'
  if (typeof c.expireAtMs === 'number' && c.expireAtMs <= nowMs) return 'expired'
  return 'active'
}

const KIND_BY_CODE: Record<string, string> = {
  forbidden: 'forbidden',
  unauthenticated: 'forbidden',
  invalid_request: 'invalid',
  max_uses_too_low: 'maxUsesLow',
  code_not_found: 'notFound',
  cannot_change_admin: 'cannotChangeAdmin',
  network: 'network',
  timeout: 'network',
}

const INVALID_FIELDS = ['role', 'count', 'maxUses', 'note', 'expire', 'code', 'uid']

// field：伺服器回報哪個輸入不合法（invalid_request 才有），有的話顯示具體訊息
export const adminErrorKey = (code: string, field?: string) => (code === 'invalid_request' && INVALID_FIELDS.includes(field as string) ? `admin.err.invalid.${field}` : `admin.err.${KIND_BY_CODE[code] ?? 'generic'}`)
