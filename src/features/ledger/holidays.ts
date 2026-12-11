import type { StorageLike } from '../../types/merge.ts'

export interface HolidayDay { holiday: boolean; name: string }
/** 'YYYY-MM-DD' → 當天資料 */
export type HolidayYear = Map<string, HolidayDay>
/** 年份字串 → 該年資料；null 表示這年沒有資料（退回週末） */
export type HolidayYears = Map<string, HolidayYear | null>
// 台灣國定假日資料（給固定收支的「假日調整」用）。來源是開源資料集 ruyut/TaiwanCalendar 的整年 JSON，
// 每天一筆（date 'YYYYMMDD'、isHoliday、description 假日或補班的名稱），已包含週末、補假與補班日（補班的週六 isHoliday 是 false）。
// 月曆用它把假日標成紅色並在當日標題顯示名稱，固定收支的「假日調整」也用它。
// 這不是官方 API：某年份沒有資料、抓不到或格式不對時，該年退回「週六、週日是假日」，固定收支不會因此壞掉。
export const holidayUrls = (year: string | number) => [
  `https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/${year}.json`,
  `https://raw.githubusercontent.com/ruyut/TaiwanCalendar/master/data/${year}.json`,
]

const CACHE_PREFIX = 'cs-holidays2:' // v2：每天多存名稱
const DAY_MS = 24 * 60 * 60 * 1000
const FOUND_TTL_MS = 30 * DAY_MS // 抓到的資料快取 30 天（官方偶爾會調整放假）
const MISSING_TTL_MS = 1 * DAY_MS // 沒有資料的年份一天後再試

// 整年 JSON → Map('YYYY-MM-DD' → { holiday, name })；格式不對（不是整年的陣列）回 null
export const parseHolidayYear = (json: unknown): HolidayYear | null => {
  if (!Array.isArray(json) || json.length < 360) return null
  const map: HolidayYear = new Map()
  for (const e of json as { date?: unknown; isHoliday?: unknown; description?: unknown }[]) {
    if (typeof e?.date !== 'string' || !/^\d{8}$/.test(e.date) || typeof e.isHoliday !== 'boolean') return null
    map.set(`${e.date.slice(0, 4)}-${e.date.slice(4, 6)}-${e.date.slice(6)}`, { holiday: e.isHoliday, name: typeof e.description === 'string' ? e.description.slice(0, 30) : '' })
  }
  return map
}

export const isWeekend = (dateStr: string) => {
  const [y, m, d] = dateStr.split('-').map(Number)
  const w = new Date(y, m - 1, d).getDay()
  return w === 0 || w === 6
}

// yearMaps：Map(year 字串 → Map 或 null)。有該年資料用資料，否則退回週末
export const makeIsHoliday = (yearMaps: HolidayYears) => (dateStr: string) => {
  const map = yearMaps.get(dateStr.slice(0, 4))
  return map ? (map.get(dateStr)?.holiday ?? isWeekend(dateStr)) : isWeekend(dateStr)
}

// 當天的假日或補班名稱（例如「國慶日」「補行上班日」）；沒有資料或沒有名稱回空字串
export const makeHolidayName = (yearMaps: HolidayYears) => (dateStr: string) => yearMaps.get(dateStr.slice(0, 4))?.get(dateStr)?.name ?? ''

const readCache = (storage: StorageLike, year: string, now: number): HolidayYear | null | undefined => {
  try {
    const c = JSON.parse(storage.getItem(CACHE_PREFIX + year) ?? 'null')
    if (!c || typeof c.at !== 'number') return undefined
    if (c.missing) return now - c.at < MISSING_TTL_MS ? null : undefined
    return now - c.at < FOUND_TTL_MS && Array.isArray(c.days) ? new Map(c.days) : undefined
  } catch {
    return undefined
  }
}

const writeCache = (storage: StorageLike, year: string, value: HolidayYear | null, now: number) => {
  try {
    storage.setItem(CACHE_PREFIX + year, JSON.stringify(value ? { at: now, days: [...value] } : { at: now, missing: true }))
  } catch { /* 存不了就下次再抓 */ }
}

/**
 * 載入這些年份的假日資料。回傳 Map(year → Map | null)（null 表示這年用週末）。
 * 先看 storage 快取，沒有才抓（兩個來源依序試），抓到或確定沒有都會快取。fetchImpl 預設是 fetch，方便測試。
 */
export const loadHolidayYears = async (years: (string | number)[], { storage, fetchImpl = (...a: Parameters<typeof fetch>) => fetch(...a), now = Date.now() }: { storage?: StorageLike | null; fetchImpl?: typeof fetch; now?: number } = {}) => {
  const out: HolidayYears = new Map()
  await Promise.all([...new Set(years)].map(async (year) => {
    const key = String(year)
    const cached = storage ? readCache(storage, key, now) : undefined
    if (cached !== undefined) return out.set(key, cached)
    let found: HolidayYear | null = null
    let reachable = false
    for (const url of holidayUrls(key)) {
      try {
        const res = await fetchImpl(url)
        reachable = true
        if (!res.ok) continue
        found = parseHolidayYear(await res.json())
        if (found) break
      } catch { /* 換下一個來源 */ }
    }
    // 完全連不上時不快取「沒有資料」，下次再試；連得上但沒有這年（404）才快取
    if (storage && (found || reachable)) writeCache(storage, key, found, now)
    out.set(key, found)
  }))
  return out
}
