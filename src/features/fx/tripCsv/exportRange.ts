// P28 匯出的日期範圍（純函式）。以帳目的日期 date（使用者選的本機日曆日 'YYYY-MM-DD'）為準，不用建立時間，不換算時區；
// 「今天」由呼叫端傳入（裝置本機日期）。本月、上個月、今年依帳本的期間設定（月開始日、年開始月），和統計頁看到的一致；
// 範圍是含頭含尾的 { start, end }；全部回 null。
import { monthKeyOf, periodBounds, periodLastDay, shiftMonthDate, yearKeyOf, yearBounds, yearLastDay, toDateStr } from '../../ledger/dates.ts'
import { isValidDate } from '../../ledger/entryDraft.ts'
import type { DateRange } from '../../../types/tripCsv.ts'

export const RANGE_KEYS = ['all', 'thisMonth', 'lastMonth', 'thisYear', 'last30', 'custom']

const addDays = (dateStr: string, delta: number) => {
  const [y, m, d] = dateStr.split('-').map(Number)
  return toDateStr(new Date(y, m - 1, d + delta))
}

/**
 * @param key      RANGE_KEYS 之一
 * @param today    'YYYY-MM-DD'
 * @param period   { monthStartDay, yearStartMonth }（帳本設定，沒有就 1）
 * @param from, to 自訂範圍（key 是 custom 時用）
 * @returns { ok: true, range: null | { start, end } } | { ok: false, reason: 'range' | 'date' }
 */
export const resolveRange = ({ key, today, period = {}, from, to }: { key: string; today: string; period?: { monthStartDay?: number; yearStartMonth?: number }; from?: string; to?: string }): { ok: true; range: DateRange | null } | { ok: false; reason: string } => {
  const msd = period.monthStartDay ?? 1
  const ysm = period.yearStartMonth ?? 1
  if (key === 'all') return { ok: true, range: null }
  if (key === 'thisMonth') {
    const mk = monthKeyOf(today, msd)
    return { ok: true, range: { start: periodBounds(mk, msd).start, end: periodLastDay(mk, msd) } }
  }
  if (key === 'lastMonth') {
    const mk = monthKeyOf(shiftMonthDate(today, -1, today, msd), msd)
    return { ok: true, range: { start: periodBounds(mk, msd).start, end: periodLastDay(mk, msd) } }
  }
  if (key === 'thisYear') {
    const yk = yearKeyOf(today, msd, ysm)
    return { ok: true, range: { start: yearBounds(yk, msd, ysm).start, end: yearLastDay(yk, msd, ysm) } }
  }
  if (key === 'last30') return { ok: true, range: { start: addDays(today, -29), end: today } }
  if (key === 'custom') {
    if (!isValidDate(from) || !isValidDate(to)) return { ok: false, reason: 'date' }
    if (from > to) return { ok: false, reason: 'range' }
    return { ok: true, range: { start: from, end: to } }
  }
  return { ok: false, reason: 'range' }
}

// 帳目是否在範圍內（含頭含尾）；range 是 null 代表全部
export const inRange = (tx: { date: string }, range: DateRange | null) => !range || (tx.date >= range.start && tx.date <= range.end)

// 檔名用的範圍文字：20260101-20261210；全部是空字串
export const rangeLabel = (range: DateRange | null) => (range ? `${range.start.replaceAll('-', '')}-${range.end.replaceAll('-', '')}` : '')
