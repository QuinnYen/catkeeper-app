// 匯率表的本機落地快取（localStorage）：離線或 API 失敗時還有上次的表可用，冷啟動也能第一幀就有數字。
// 純函式，storage 與 fetch 由呼叫端傳入（currencies.ts 傳 localStorage 與 fetch），方便測試。
// 每份表是「1 from = X 各幣別」，存 { at: 抓到的時間（毫秒）, rates }；open.er-api.com 一天才更新一次，所以舊表最多差一天左右
// 匯率表：{ 幣別代碼: 匯率 }
export type RateTable = Record<string, number>
export interface StoredRates {
  rates: RateTable
  fetchedAt: number
}
export interface LoadedRates extends StoredRates {
  stale: boolean
}
interface RateStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const RATE_STORE_PREFIX = 'catsplit_rates_v1_'
// 新鮮期：這段時間內直接用本機的表，不打 API。open.er-api.com 一天才更新一次，6 小時重抓一次就夠；離線時用上次的表
export const RATE_FRESH_MS = 6 * 60 * 60 * 1000
// 超過這麼久的表視為「可能已過期」，記帳時提醒使用者（不阻擋）
export const RATE_EXPIRED_MS = 7 * 24 * 60 * 60 * 1000

// 只留正的有限數字，壞資料（手改、版本差異）整筆當沒有
const cleanRates = (rates: unknown): RateTable | null => {
  if (!rates || typeof rates !== 'object') return null
  const out: RateTable = {}
  for (const [code, rate] of Object.entries(rates)) {
    if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) out[code] = rate
  }
  return Object.keys(out).length > 0 ? out : null
}

export const readStoredRates = (storage: RateStorage, from: string): StoredRates | null => {
  try {
    const c = JSON.parse(storage.getItem(RATE_STORE_PREFIX + from) as string)
    const rates = cleanRates(c?.rates)
    if (!rates || typeof c.at !== 'number' || !Number.isFinite(c.at)) return null
    return { rates, fetchedAt: c.at }
  } catch {
    return null
  }
}

export const writeStoredRates = (storage: RateStorage, from: string, rates: RateTable, now: number) => {
  try {
    storage.setItem(RATE_STORE_PREFIX + from, JSON.stringify({ at: now, rates }))
  } catch { /* 存不了（容量滿、無痕模式）就只留在記憶體 */ }
}

// 新鮮：抓到的時間在新鮮期內（時鐘被往回調、抓到「未來」的表視為不新鮮，下次重抓）
export const isFresh = (entry: StoredRates | null | undefined, now: number, ttl = RATE_FRESH_MS) => !!entry && now >= entry.fetchedAt && now - entry.fetchedAt < ttl

/**
 * 載入 from 的匯率表，回傳 { rates, fetchedAt, stale }：
 * 本機的表還新鮮就直接用（不連網）；否則連網抓並存起來；抓不到時退回舊表（stale: true），連舊表都沒有才丟出錯誤。
 * fetchJson(from) 回傳 API 的 JSON（含 rates）。
 */
export const loadRateTable = async (from: string, { storage, fetchJson, now = Date.now() }: { storage?: RateStorage | null; fetchJson: (from: string) => Promise<{ rates?: unknown }>; now?: number }): Promise<LoadedRates> => {
  const stored = storage ? readStoredRates(storage, from) : null
  if (stored && isFresh(stored, now)) return { rates: stored.rates, fetchedAt: stored.fetchedAt, stale: false }
  try {
    const data = await fetchJson(from)
    const rates = cleanRates(data?.rates)
    if (!rates) throw new Error('Failed to fetch exchange rate')
    if (storage) writeStoredRates(storage, from, rates, now)
    return { rates, fetchedAt: now, stale: false }
  } catch (err) {
    if (stored) return { rates: stored.rates, fetchedAt: stored.fetchedAt, stale: true }
    throw err
  }
}

// 從匯率表挑出 codes 要用的幣別，回傳 { rates（含 USD: 1，以 USD 為 1 的表才有意義）, missing（有幣別不在表裡）}
export const pickRates = (table: RateTable | null | undefined, codes: (string | null | undefined)[]) => {
  const rates: RateTable = { USD: 1 }
  let missing = false
  for (const code of codes) {
    if (!code || code === 'USD') continue
    if (table && table[code]! > 0) rates[code] = table[code]!
    else missing = true
  }
  return { rates, missing }
}

export const isExpired = (fetchedAt: number, now: number) => now - fetchedAt >= RATE_EXPIRED_MS

// 交叉匯率：從以 USD 為 1 的表算出「1 from = ? to」；任一幣別不在表裡回傳 null。
// 只存一份 USD 表就能算出任兩種幣別，離線時只要有過一次上線，所有幣別組合都算得出來
export const crossRate = (table: RateTable | null | undefined, from: string, to: string): number | null => {
  if (from === to) return 1
  const f = from === 'USD' ? 1 : table?.[from]
  const t = to === 'USD' ? 1 : table?.[to]
  return f && t && f > 0 && t > 0 ? t / f : null
}
