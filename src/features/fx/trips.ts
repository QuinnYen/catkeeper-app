// 旅程（匯率頁）的輸入驗證與列表整理，純函式。
import { TRIP_MODES } from '../ledger/summary.ts'
import type { TFn } from '../../types/i18n.ts'
import type { Stamp, Trip, TripStatsMode } from '../../types/ledger.ts'

/** 新增或編輯旅程的輸入 */
export interface TripFields {
  name?: unknown
  currency?: unknown
  homeCurrency?: unknown
  budget?: unknown
  statsMode?: unknown
  groupId?: unknown
  ended?: unknown
}

/** 寫入 Firestore 的旅程欄位（不含 createdAt） */
export interface TripData {
  name: string
  currency: string
  homeCurrency: string
  statsMode: TripStatsMode
  countInStats: boolean
  budget?: number
  groupId?: string
  ended?: true
}

export type BuildTripResult = { ok: true; data: TripData } | { ok: false; reason: string }

export const TRIP_NAME_MAX = 20
export const GROUP_ID_MAX = 128

const validCode = (code: unknown): code is string => typeof code === 'string' && code.length === 3

// 預算（選填）：大於 0、小於 10 億的數字，最多兩位小數；空字串代表不設預算
const parseBudget = (raw: unknown): { ok: true; value: number | null } | { ok: false } => {
  const text = String(raw ?? '').trim()
  if (text === '') return { ok: true, value: null }
  const n = Number(text.replace(/,/g, ''))
  if (!Number.isFinite(n) || !(n > 0) || n >= 1e9) return { ok: false }
  return { ok: true, value: Math.round(n * 100) / 100 }
}

/**
 * 新增或編輯旅程的輸入 → 要寫入的欄位（不含 createdAt）。
 * currency 是旅行地貨幣、homeCurrency 是母國貨幣（兩者不能相同，預算與總花費都以母國貨幣顯示）、budget 選填（母國貨幣）。
 * @returns { ok: true, data } | { ok: false, reason }   reason：name、currency、homeCurrency、sameCurrency、budget
 * 沒填預算、沒綁定群組（groupId，選填：旅程綁定的分帳群組）就不放進 data（編輯時由資料層移除舊值）。
 */
export const buildTripData = ({ name, currency, homeCurrency, budget, statsMode, groupId, ended }: TripFields): BuildTripResult => {
  const trimmed = String(name ?? '').trim().slice(0, TRIP_NAME_MAX)
  if (!trimmed) return { ok: false, reason: 'name' }
  if (!validCode(currency)) return { ok: false, reason: 'currency' }
  if (!validCode(homeCurrency)) return { ok: false, reason: 'homeCurrency' }
  if (currency === homeCurrency) return { ok: false, reason: 'sameCurrency' }
  const b = parseBudget(budget)
  if (!b.ok) return { ok: false, reason: 'budget' }
  // 沒給或不認得的狀態一律用 show（顯示但不計入統計）；countInStats 保留給舊版程式讀，只有 count 才是 true
  const group = typeof groupId === 'string' && groupId.length > 0 && groupId.length <= GROUP_ID_MAX ? groupId : null
  const mode = TRIP_MODES.find((m) => m === statsMode) ?? 'show'
  return { ok: true, data: { name: trimmed, currency, homeCurrency, statsMode: mode, countInStats: mode === 'count', ...(b.value != null && { budget: b.value }), ...(group && { groupId: group }), ...(ended === true && { ended: true }) } }
}

/**
 * 記帳面板「旅程」下拉可選的旅程：未刪除、未結束的旅程（新到舊）。
 * currentId 是這筆帳目原本的旅程：已結束的它仍會留在清單裡；在垃圾桶或找不到時 missingCurrent 為 true，面板要多留一個選項，編輯時才不會被默默改掉。
 */
export const selectableTrips = (trips: Trip[], currentId: string | null | undefined) => {
  const list = liveTrips(trips).filter((t) => !t.ended || t.id === currentId)
  return { list, missingCurrent: !!currentId && !list.some((t) => t.id === currentId) }
}

// 旅程的母國貨幣：沒存（舊旅程）就是帳本的統計幣別
export const tripHome = (trip: Pick<Trip, 'homeCurrency'> | null | undefined, base: string) => (trip && validCode(trip.homeCurrency) ? trip.homeCurrency : base)

// 建立時間新到舊；剛寫入、時間還沒回填（沒有 createdAt）的排最前
const createdMs = (t: { createdAt?: Stamp }) => t.createdAt?.toMillis?.() ?? Infinity
const newestFirst = (a: { createdAt?: Stamp }, b: { createdAt?: Stamp }) => {
  const d = createdMs(b) - createdMs(a)
  return Number.isNaN(d) ? 0 : d
}

// 管理旅程頁的排序：newest 建立時間新到舊（預設）、oldest 舊到新、name 名稱（中文依筆畫／拼音由瀏覽器的 zh-Hant 規則排，同名再依建立時間新到舊）
// 沒有依總花費排序：列表沒有讀每趟旅程的帳目，為了排序多讀全部帳目不划算
export const TRIP_SORTS = ['newest', 'oldest', 'name']
export const normalizeTripSort = (v: unknown) => (TRIP_SORTS.find((s) => s === v) ?? 'newest')
const collator = new Intl.Collator('zh-Hant-TW', { numeric: true, sensitivity: 'base' })
export const sortTrips = (trips: Trip[], sort: unknown) => {
  const key = normalizeTripSort(sort)
  const list = [...trips]
  if (key === 'oldest') return list.sort((a, b) => -newestFirst(a, b))
  if (key === 'name') return list.sort((a, b) => collator.compare(a.name ?? '', b.name ?? '') || newestFirst(a, b))
  return list.sort(newestFirst)
}

// 管理旅程頁分頁（前端切片，沒有額外讀取）：每頁 TRIP_PAGE_SIZE 趟（畫面上不足一頁也預留整頁高度，翻頁鈕不跳動）
export const TRIP_PAGE_SIZE = 5
export const pageCount = (n: number, size = TRIP_PAGE_SIZE) => Math.max(1, Math.ceil(n / size))
export const clampPage = (page: number, n: number, size = TRIP_PAGE_SIZE) => Math.min(Math.max(0, Number.isInteger(page) ? page : 0), pageCount(n, size) - 1)
// 某趟旅程在第幾頁（從 0 起）；找不到（例如「不選旅程」）回 0
export const pageOfId = (list: { id: string }[], id: string | null | undefined, size = TRIP_PAGE_SIZE) => { const i = list.findIndex((x) => x.id === id); return i < 0 ? 0 : Math.floor(i / size) }
export const pageSlice = <T>(list: T[], page: number, size = TRIP_PAGE_SIZE) => list.slice(clampPage(page, list.length, size) * size, (clampPage(page, list.length, size) + 1) * size)

// 列表用：垃圾桶中（有 deletedAt）的旅程不列出，新到舊
export const liveTrips = (trips: Trip[]) => trips.filter((t) => !t.deletedAt).sort(newestFirst)
