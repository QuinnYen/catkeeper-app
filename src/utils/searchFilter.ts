// 群組頁搜尋的篩選條件與比對（純函式，方便測試）。
// 比對對象是群組頁時間軸上的項目：{ ...文件, _type: 'expense' | 'income' | 'settlement' }
import { matchExpense } from './expenseHelpers.ts'
import { normalizeCategory } from '../i18n/codes.js'
import type { Expense, Income, MemberProfiles, Settlement, Uid } from '../types/group.ts'

export interface SearchFilters {
  range: string
  from: string
  to: string
  type: string
  category: string | null
  currency: string | null
  text: string
  mine: boolean
}

type Stamped = { createdAt?: { toDate?: () => Date }; currency?: string; category?: string }
// 群組頁時間軸上的項目：文件加上 _type
export type TimelineItem =
  | (Expense & Stamped & { _type: 'expense' })
  | (Income & Stamped & { _type: 'income' })
  | (Settlement & Stamped & { _type: 'settlement'; note?: string })

export interface FilterContext {
  uid: Uid
  memberProfiles?: MemberProfiles
  baseCurrency: string
  categoryLabelOf: (raw: string | undefined) => string
  now?: Date
}

export const EMPTY_FILTERS: SearchFilters = {
  range: 'all', // all | days30 | days45 | days60（最近 N 天，含今天）| custom
  from: '', // custom 的起訖日（YYYY-MM-DD，可只填一邊）
  to: '',
  type: 'all', // all | expense | income | settlement
  category: null,
  currency: null,
  text: '',
  mine: false, // 只看和我有關的（我付款、我有分攤、我是轉帳的一方）
}

export const isFiltering = (f: SearchFilters) =>
  f.range !== 'all' || f.type !== 'all' || !!f.category || !!f.currency || f.text.trim() !== '' || f.mine

const parseDay = (s: string) => {
  const [y, m, d] = String(s).split('-').map(Number)
  return y && m && d ? new Date(y, m - 1, d) : null
}

// 回傳 { start, end }（start 含、end 不含，皆可為 null）；沒有日期條件時回傳 null
export const dateBounds = (f: Pick<SearchFilters, 'range' | 'from' | 'to'>, now = new Date()): { start: Date | null; end: Date | null } | null => {
  const days = /^days(\d+)$/.exec(f.range)
  if (days) {
    // 最近 N 天含今天：從 N-1 天前的 00:00 起，到明天 00:00 止（不含）
    const n = Number(days[1])
    const y = now.getFullYear()
    const m = now.getMonth()
    const d = now.getDate()
    return { start: new Date(y, m, d - (n - 1)), end: new Date(y, m, d + 1) }
  }
  switch (f.range) {
    case 'custom': {
      let start = parseDay(f.from)
      let end = parseDay(f.to)
      if (start && end && start > end) [start, end] = [end, start]
      if (end) end = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1)
      return start || end ? { start, end } : null
    }
    default: return null
  }
}

const isMine = (item: TimelineItem, uid: Uid) => {
  if (item._type === 'settlement') return item.from === uid || item.to === uid
  const paid = item._type === 'income' ? item.received : item.payments
  return (paid?.[uid] ?? 0) > 0 || (item.splits?.[uid] ?? 0) > 0
}

const matchText = (item: TimelineItem, text: string, memberProfiles: MemberProfiles | undefined, categoryLabelOf: FilterContext['categoryLabelOf']) => {
  if (item._type === 'settlement') {
    const names = [memberProfiles?.[item.from]?.name, memberProfiles?.[item.to]?.name].join(' ')
    return matchExpense({ title: names, note: item.note, payments: {}, amount: item.amount }, text, memberProfiles, '')
  }
  const doc = item._type === 'income' ? { ...item, payments: item.received } : item
  return matchExpense(doc, text, memberProfiles, categoryLabelOf(item.category))
}

/**
 * ctx：{ uid, memberProfiles, baseCurrency, categoryLabelOf(raw) → 顯示文字, now? }
 */
export const applyFilters = <T extends TimelineItem>(items: T[], f: SearchFilters, ctx: FilterContext): T[] => {
  if (!isFiltering(f)) return items
  const bounds = dateBounds(f, ctx.now)
  return items.filter(item => {
    if (f.type !== 'all' && item._type !== f.type) return false
    if (bounds) {
      const d = item.createdAt?.toDate?.()
      if (!d) return false
      if (bounds.start && d < bounds.start) return false
      if (bounds.end && d >= bounds.end) return false
    }
    // 轉帳沒有類別
    if (f.category && (item._type === 'settlement' || normalizeCategory(item.category) !== f.category)) return false
    if (f.currency && (item.currency || ctx.baseCurrency) !== f.currency) return false
    if (f.mine && !isMine(item, ctx.uid)) return false
    if (f.text.trim() && !matchText(item, f.text, ctx.memberProfiles, ctx.categoryLabelOf)) return false
    return true
  })
}
