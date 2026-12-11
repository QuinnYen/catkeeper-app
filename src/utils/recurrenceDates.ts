// 重複規則的日期計算（純函式，不碰 Firestore）：個人記帳的固定收支（features/ledger/recurring.ts）與群組的重複支出共用。
// 規則欄位：frequency、startDate、endDate?（結束日，含）、endCount?（總共幾次）、dayOfMonth?（每月：1–28 或 0 月末）。
// 日期一律是 'YYYY-MM-DD' 字串，用本機時間的日曆日計算（不涉及時區）。

import type { Schedule } from '../types/recurring.ts'

const pad = (n: number) => String(n).padStart(2, '0')
const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return fmt(d) }
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate()
// 每月幾日：0 是月末；超過當月天數取當月最後一天
const dayInMonth = (y: number, m: number, day: number) => (day === 0 ? daysIn(y, m) : Math.min(day, daysIn(y, m)))

// 結束日與「總共幾次」並存時先到者為準：第 endCount 次的原定日期就是結束日（從起始日數起，與已產生幾筆無關，所以不需要另外記次數）
export const MAX_END_COUNT = 10000 // 次數上限（防止壞資料讓迴圈跑太久；介面另外限制得更小）
const effectiveEnd = (rule: Schedule): string | null => {
  if (!(rule.endCount! > 0)) return rule.endDate ?? null
  const nth = scheduledDates({ ...rule, endCount: undefined, endDate: undefined }, { after: null, upTo: '9999-12-31', limit: Math.min(rule.endCount!, MAX_END_COUNT) }).at(-1) ?? null
  return rule.endDate && nth && rule.endDate < nth ? rule.endDate : nth
}

/**
 * 規則在 (after, upTo] 之間的原定日期，由早到晚，最多 limit 筆。after 是「已產生到」（不含），null 是從起始日開始。
 * 規則：frequency、startDate、endDate?、endCount?、dayOfMonth?（每月：1–28 或 0 月末）
 */
export const scheduledDates = (rule: Schedule, { after = null, upTo, limit = Infinity }: { after?: string | null; upTo: string; limit?: number }): string[] => {
  const end = effectiveEnd(rule)
  const last = end && end < upTo ? end : upTo
  const from = after && after >= rule.startDate ? addDays(after, 1) : rule.startDate // 含
  const out: string[] = []
  if (from > last) return out
  const push = (d: string) => { if (d >= from && d <= last && d >= rule.startDate) out.push(d); return out.length >= limit }

  if (rule.frequency === 'daily') {
    for (let d = from; d <= last; d = addDays(d, 1)) if (push(d)) break
  } else if (rule.frequency === 'weekly') {
    const weekday = parse(rule.startDate).getDay()
    let d = from
    while (parse(d).getDay() !== weekday) d = addDays(d, 1)
    for (; d <= last; d = addDays(d, 7)) if (push(d)) break
  } else if (rule.frequency === 'monthly') {
    const day = rule.dayOfMonth ?? Math.min(Number(rule.startDate.slice(8)), 28)
    let [y, m] = from.split('-').map(Number)
    for (;; m += 1) {
      if (m > 12) { m = 1; y += 1 }
      const d = `${y}-${pad(m)}-${pad(dayInMonth(y, m, day))}`
      if (d > last) break
      if (push(d)) break
    }
  } else if (rule.frequency === 'yearly') {
    const month = Number(rule.startDate.slice(5, 7))
    const day = Number(rule.startDate.slice(8))
    for (let y = Number(from.slice(0, 4)); ; y += 1) {
      const d = `${y}-${pad(month)}-${pad(dayInMonth(y, month, day))}`
      if (d > last) break
      if (push(d)) break
    }
  }
  return out
}
