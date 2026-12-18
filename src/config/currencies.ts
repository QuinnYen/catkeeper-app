// 支援的貨幣（匯率來源 open.er-api.com 皆有資料）。
// symbol：畫面上金額前面的符號，和別的貨幣撞號的加前綴或直接用代碼（日圓 ¥、人民幣 CN¥）。
// decimals：實務上慣用的小數位數（日圓、韓元、越南盾、印尼盾沒有小數），用來決定金額四捨五入到哪一位。
// country：國旗的國碼（小寫，對應 public/flags/<country>.svg；歐元用 eu），貨幣選單顯示用。
// 名稱不放字典，用 currencyName() 依語言由瀏覽器產生。順序即「全部貨幣」清單的順序。
import { crossRate, loadRateTable, readStoredRates } from './rateStore.ts'
import type { LoadedRates, StoredRates } from './rateStore.ts'

export interface Currency {
  code: string
  symbol: string
  decimals: number
  country: string
}

export const CURRENCIES: Currency[] = [
  { code: 'TWD', symbol: 'NT$', decimals: 0, country: 'tw' },
  { code: 'JPY', symbol: '¥', decimals: 0, country: 'jp' },
  { code: 'USD', symbol: '$', decimals: 2, country: 'us' },
  { code: 'EUR', symbol: '€', decimals: 2, country: 'eu' },
  { code: 'CNY', symbol: 'CN¥', decimals: 2, country: 'cn' },
  { code: 'HKD', symbol: 'HK$', decimals: 2, country: 'hk' },
  { code: 'KRW', symbol: '₩', decimals: 0, country: 'kr' },
  { code: 'GBP', symbol: '£', decimals: 2, country: 'gb' },
  { code: 'AUD', symbol: 'A$', decimals: 2, country: 'au' },
  { code: 'CAD', symbol: 'C$', decimals: 2, country: 'ca' },
  { code: 'SGD', symbol: 'S$', decimals: 2, country: 'sg' },
  { code: 'THB', symbol: '฿', decimals: 2, country: 'th' },
  { code: 'VND', symbol: '₫', decimals: 0, country: 'vn' },
  { code: 'MYR', symbol: 'RM', decimals: 2, country: 'my' },
  { code: 'PHP', symbol: '₱', decimals: 2, country: 'ph' },
  { code: 'IDR', symbol: 'Rp', decimals: 0, country: 'id' },
  { code: 'INR', symbol: '₹', decimals: 2, country: 'in' },
  { code: 'NZD', symbol: 'NZ$', decimals: 2, country: 'nz' },
  { code: 'CHF', symbol: 'CHF', decimals: 2, country: 'ch' },
  { code: 'MOP', symbol: 'MOP$', decimals: 2, country: 'mo' },
  { code: 'SEK', symbol: 'SEK', decimals: 2, country: 'se' },
  { code: 'NOK', symbol: 'NOK', decimals: 2, country: 'no' },
  { code: 'DKK', symbol: 'DKK', decimals: 2, country: 'dk' },
  { code: 'TRY', symbol: '₺', decimals: 2, country: 'tr' },
  { code: 'AED', symbol: 'AED', decimals: 2, country: 'ae' },
  { code: 'PLN', symbol: 'zł', decimals: 2, country: 'pl' },
  { code: 'CZK', symbol: 'Kč', decimals: 2, country: 'cz' },
  { code: 'MXN', symbol: 'MX$', decimals: 2, country: 'mx' },
  { code: 'BRL', symbol: 'R$', decimals: 2, country: 'br' },
]

// 選貨幣清單最前面的「常用」（再加上使用者最近選過的）
export const PINNED_CURRENCIES = ['TWD', 'JPY', 'USD', 'EUR']

// 找不到的代碼（舊資料、外部帶入）退回第一個，和原本行為一致
export const getCurrency = (code: string | null | undefined): Currency =>
  CURRENCIES.find(c => c.code === code) ?? CURRENCIES[0]!

// 貨幣名稱（中文「日圓」、英文「Japanese Yen」），依語言由瀏覽器產生；不支援時退回代碼
const nameFormatters: Record<string, Intl.DisplayNames> = {}
export const currencyName = (code: string, lang: string) => {
  const locale = lang === 'en' ? 'en' : 'zh-Hant'
  try {
    nameFormatters[locale] ??= new Intl.DisplayNames([locale], { type: 'currency' })
    return nameFormatters[locale].of(code) || code
  } catch {
    return code
  }
}

// 金額四捨五入到該貨幣慣用的小數位數
export const roundToCurrency = (amount: number, code: string | null | undefined) => {
  const f = 10 ** getCurrency(code).decimals
  return Math.round(amount * f) / f
}

// 匯率顯示用：保留 4 位有效數字（0.0012 不會被截成 0.0012 以下、40.61 也不會多餘小數）
export const formatRate = (rate: unknown) => parseFloat(Number(rate).toPrecision(4))

// open.er-api.com: 免費、無需 key，一天更新一次
// 回傳 1 from = X to
// 同一種來源幣別的整份匯率表有兩層快取：記憶體 1 小時（同一頁面內換列、換幣別不重抓），
// 加 localStorage 落地（rateStore.ts：冷啟動、離線時用上次的表）。失敗不留在記憶體快取，下次會重試
const RATE_CACHE_MS = 60 * 60 * 1000
const rateCache = new Map<string, { at: number; promise: Promise<LoadedRates> }>() // from -> { at, promise }
const rateStorage = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null } }
const fetchRateJson = (from: string): Promise<{ rates?: unknown }> => fetch(`https://open.er-api.com/v6/latest/${from}`).then((res) => {
  if (!res.ok) throw new Error('Failed to fetch exchange rate')
  return res.json()
})

// 抓不到而用舊表時，記憶體裡只留這麼久，之後的呼叫會再試一次（離線時不要每個畫面都重打一次 API）
const STALE_RETRY_MS = 30 * 1000

// 匯率表 { rates: { TWD: 32.1, ... }, fetchedAt, stale }；stale 為真表示這次抓不到、用的是 fetchedAt 那時的舊表（離線）。
// force：不看記憶體快取，重新走一次（使用者按「重試」）；本機還新鮮的表仍然直接用
export const fetchRateTable = (from: string, { force = false }: { force?: boolean } = {}): Promise<LoadedRates> => {
  const hit = rateCache.get(from)
  if (!force && hit && Date.now() - hit.at < RATE_CACHE_MS) return hit.promise
  const promise = loadRateTable(from, { storage: rateStorage(), fetchJson: fetchRateJson })
    .then((table) => {
      // 舊表不算「抓到了」：把記憶體快取的時間往前推，只再有效 STALE_RETRY_MS（比較時需 Date.now() - at < RATE_CACHE_MS）
      if (table.stale && rateCache.get(from)?.promise === promise) rateCache.set(from, { at: Date.now() - RATE_CACHE_MS + STALE_RETRY_MS, promise })
      return table
    })
    .catch((err) => {
      rateCache.delete(from)
      throw err
    })
  rateCache.set(from, { at: Date.now(), promise })
  return promise
}

// 本機上次存的表（同步讀取，不連網）：計算機第一幀就能有數字；沒有回傳 null
export const peekStoredRates = (from: string): StoredRates | null => { const storage = rateStorage(); return storage ? readStoredRates(storage, from) : null }

// 預先抓 USD 表（計算機用的就是這份），不等畫面；失敗不處理，用到時會再試
export const prefetchRates = () => { fetchRateTable('USD').catch(() => {}) }

// 「1 from = ? to」連同資料來源：rate、表的抓取時間 fetchedAt、stale（這次抓不到、用的是舊表，例如離線）。
// 一律用 USD 表算交叉匯率（rateStore.ts 的 crossRate）：只要上線過一次，離線時任兩種幣別都算得出來；
// USD 表抓不到又沒有舊表時，退回 from 自己的表（舊版存下來的）
export const fetchExchangeRateInfo = async (from: string, to: string): Promise<{ rate: number; fetchedAt: number; stale: boolean }> => {
  if (from === to) return { rate: 1, fetchedAt: Date.now(), stale: false }
  try {
    const { rates, fetchedAt, stale } = await fetchRateTable('USD')
    const rate = crossRate(rates, from, to)
    if (rate) return { rate, fetchedAt, stale }
    throw new Error(`Exchange rate not found: ${to}`)
  } catch (err) {
    const { rates, fetchedAt, stale } = await fetchRateTable(from).catch(() => { throw err })
    const rate = rates?.[to]
    if (!rate) throw err
    return { rate, fetchedAt, stale }
  }
}

export const fetchExchangeRate = async (from: string, to: string): Promise<number> => (await fetchExchangeRateInfo(from, to)).rate

// 上線時更新 USD 表：本機的表還在新鮮期（6 小時）就不連網。App 啟動、回到前景、離線轉上線時呼叫（useRateRefresh）
export const refreshRates = () => { if (typeof navigator === 'undefined' || navigator.onLine) prefetchRates() }
