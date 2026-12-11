// 群組固定項目（P9）的補入計畫與帳目欄位組裝（純函式，不碰 Firestore，也不抓匯率；寫入見 groupRecurringRun.js）。
// 規則存在 groups/{id}/recurring/{ruleId}，欄位見 私有文件（project-notes） 的 2.5.1。
import { scheduledDates } from './recurrenceDates.ts'
import { computeSplits, applyExchangeRate } from './expenseHelpers.ts'
import { expenseDeltas, incomeDeltas } from './groupWrites.ts'
import type { Schedule, GroupRecurringRule } from '../types/recurring.ts'
import type { SplitType, Uid } from '../types/group.ts'

export const MAX_RULES = 20 // 每個群組最多幾條規則（只在前端限制）
export const RUN_CAP = 1000 // 一次開啟最多補入幾筆
export const CHUNK_SIZE = 200 // 一個交易最多幾筆（連同群組彙總與規則更新不超過 500 個操作）

// 帳目是不是固定項目產生的（source.type === 'recurring'）
export const isRecurringEntry = (item: { source?: { type?: string } } | null | undefined) => item?.source?.type === 'recurring'

// 規則欄位 → 日期計算要的欄位（endMode 決定用結束日還是次數；monthDay 對應 dayOfMonth）
export const scheduleOf = (rule: Pick<GroupRecurringRule, 'frequency' | 'startDate' | 'monthDay' | 'endMode' | 'endDate' | 'endCount'>): Schedule => ({
  frequency: rule.frequency,
  startDate: rule.startDate,
  dayOfMonth: rule.monthDay,
  ...(rule.endMode === 'date' && rule.endDate && { endDate: rule.endDate }),
  ...(rule.endMode === 'count' && rule.endCount! > 0 && { endCount: rule.endCount }),
})

/**
 * 補入計畫：每條啟用中的規則，從 generatedThrough 之後到 today 的原定日期，切成每塊最多 chunk 筆；全部最多 cap 筆。
 * 回傳 { chunks: [{ ruleId, expectedThrough, dates, newThrough }], total, capped }。
 * expectedThrough 是計畫時規則的 generatedThrough，寫入交易時要確認沒被別處改過。
 */
export interface RecurringChunk {
  ruleId: string
  expectedThrough: string | null
  dates: string[]
  newThrough: string | undefined
}

export const planGroupRecurring = ({ rules, today, cap = RUN_CAP, chunk = CHUNK_SIZE }: { rules: GroupRecurringRule[]; today: string; cap?: number; chunk?: number }) => {
  const chunks: RecurringChunk[] = []
  let total = 0
  let capped = false
  const ordered = [...rules].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)) || String(a.id).localeCompare(String(b.id)))
  for (const rule of ordered) {
    if (rule.enabled === false || !rule.startDate || !rule.frequency) continue
    const remaining = cap - total
    const dates = scheduledDates(scheduleOf(rule), { after: rule.generatedThrough ?? null, upTo: today, limit: remaining + 1 })
    if (dates.length > remaining) { capped = true; dates.length = remaining }
    let expectedThrough: string | null = rule.generatedThrough ?? null
    for (let i = 0; i < dates.length; i += chunk) {
      const part = dates.slice(i, i + chunk)
      chunks.push({ ruleId: rule.id, expectedThrough, dates: part, newThrough: part.at(-1) })
      expectedThrough = part.at(-1) ?? null
    }
    total += dates.length
  }
  return { chunks, total, capped }
}

// 分帳對象：規則裡指定的人不在現有成員內（已離開）就整筆改為均分給現有成員，degraded 讓介面警示
const resolveSplit = (rule: GroupRecurringRule, members: Uid[]): { splitType: SplitType; uids: Uid[]; degraded: boolean } => {
  const inGroup = new Set(members)
  const type = rule.splitType || 'equal'
  const listed = type === 'equal' ? members : type === 'custom' ? Object.keys(rule.customAmounts || {}) : (rule.splitUids || [])
  const uids = listed.filter((u) => inGroup.has(u))
  const sharesSum = Object.values(rule.shares || {}).reduce<number>((s, v) => s + (parseFloat(String(v)) || 0), 0)
  const broken = uids.length === 0 || uids.length !== listed.length || (type === 'shares' && !(sharesSum > 0))
  if (broken) return { splitType: 'equal', uids: members, degraded: true }
  return { splitType: type, uids, degraded: false }
}

// 付款人（收入是收款人）不在現有成員內時，整筆改記在建立者（還在的話）或第一位成員名下
const resolvePayments = (rule: GroupRecurringRule, members: Uid[]) => {
  const paid = rule.paidBy || {}
  const inGroup = new Set(members)
  if (Object.keys(paid).length > 0 && Object.keys(paid).every((u) => inGroup.has(u))) return { payments: paid, degraded: false }
  const who = rule.createdBy !== undefined && inGroup.has(rule.createdBy) ? rule.createdBy : members[0]
  return { payments: who ? { [who]: rule.amount } : {}, degraded: true }
}

/**
 * 一筆原定日期的帳目。回傳 { id, kind, data, createdAtDate, deltas, degraded }：
 * data 是帳目欄位（不含 createdAt、addedAt，由寫入端補 Timestamp 與 serverTimestamp）；
 * deltas 是群組彙總欄位的增量（groupWrites.js），與手動新增同一份算法。
 * rate 是規則幣別換成基準幣的匯率（同幣別給 1），homeRef 是 buildHomeRef 的結果（可為 {}）。
 */
export const buildRecurringEntry = ({ rule, scheduled, members, baseCurrency, rate, homeRef = {} }: { rule: GroupRecurringRule; scheduled: string; members: Uid[]; baseCurrency: string; rate: number; homeRef?: { homeCurrency?: string; homeRate?: number } }) => {
  const split = resolveSplit(rule, members)
  const pay = resolvePayments(rule, members)
  const totalAmount = rule.amount
  const splits = computeSplits({
    splitType: split.splitType,
    totalAmount,
    effectiveUids: split.uids,
    allMemberEntries: split.uids.map((u): [Uid] => [u]),
    shares: rule.shares || {},
    percentages: rule.percentages || {},
    customAmounts: rule.customAmounts || {},
  })
  const applied = applyExchangeRate({ totalAmount, splits, payments: pay.payments, currency: rule.currency, baseCurrency, exchangeRate: rate })
  const isIncome = rule.kind === 'income'
  const data = {
    title: rule.title,
    category: rule.category,
    currency: rule.currency,
    originalAmount: totalAmount,
    exchangeRate: applied.rate,
    ...homeRef,
    amount: applied.baseAmount,
    ...(isIncome ? { received: applied.basePayments } : { payments: applied.basePayments, ...(rule.paymentMethod && { paymentMethod: rule.paymentMethod }) }),
    splitType: split.splitType,
    splits: applied.baseSplits,
    ...(split.splitType === 'shares' && { shares: Object.fromEntries(split.uids.map((u) => [u, rule.shares![u]])) }),
    ...(rule.note && { note: rule.note }),
    createdBy: rule.createdBy,
    hasTime: false,
    source: { type: 'recurring', ruleId: rule.id, scheduled },
  }
  const [y, m, d] = scheduled.split('-').map(Number)
  const deltas = isIncome
    ? incomeDeltas({ baseAmount: applied.baseAmount, received: applied.basePayments, splits: applied.baseSplits })
    : expenseDeltas({ baseAmount: applied.baseAmount, basePayments: applied.basePayments, baseSplits: applied.baseSplits, category: rule.category })
  return { id: `r_${rule.id}_${scheduled}`, kind: isIncome ? 'income' : 'expense', data, createdAtDate: new Date(y, m - 1, d), deltas, degraded: split.degraded || pay.degraded }
}

// 規則是否有成員已離開的問題（列表警示用）：分帳對象或付款人不在現有成員內
export const ruleDegraded = (rule: GroupRecurringRule, members: Uid[]) => resolveSplit(rule, members).degraded || resolvePayments(rule, members).degraded
