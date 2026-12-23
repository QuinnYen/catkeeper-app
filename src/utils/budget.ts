// 群組預算：總預算加上選填的分類上限 byCategory。period.type = 'trip' 是整趟累計（用群組彙總），'monthly' 是每月重新開始（日曆月，用該月帳目算）
// 預算與彙總都是群組基準幣；總預算用淨額 = 支出 − 收入，分類上限只算該分類的支出（不扣收入）
import { EDIT_EXPENSE_CATEGORIES } from '../config/expenseForm.ts'
import { normalizeCategory } from '../i18n/codes.ts'
import { docData } from './docData.ts'
import { monthRange, toMonthKey } from './monthRange.ts'
import type { CategoryTotals, DocOrData, Expense, GroupBudget } from '../types/group.ts'

export const WARN_RATIO = 0.8
export const OVER_RATIO = 1

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * 算出預算使用狀況；沒有預算時回傳 null
 * 期間缺漏當 trip；monthly 由呼叫端傳入該月的 totals（見 monthTotalsOf），函式本身不讀帳目
 * totals: { totalAmount, totalIncome }（缺漏當 0）
 * delta：預覽新增的淨額（支出為正、收入為負）；replace：編輯時要扣掉的原帳目淨額
 * spent 先四捨五入到兩位再比較門檻，避免浮點累加誤差
 */
export type BudgetLevel = 'ok' | 'warn' | 'over'

export interface BudgetStatus {
  amount: number
  spent: number
  remaining: number
  ratio: number
  level: BudgetLevel
  periodType: string
}

export interface BudgetTotals {
  totalAmount?: number
  totalIncome?: number
}

export interface BudgetAdjust {
  delta?: number
  replace?: number
}

export const computeBudgetStatus = (budget: GroupBudget | null | undefined, totals: BudgetTotals | null | undefined, { delta = 0, replace = 0 }: BudgetAdjust = {}): BudgetStatus | null => {
  const amount = budget?.amount
  if (typeof amount !== 'number' || !(amount > 0)) return null
  const spent = round2((totals?.totalAmount ?? 0) - (totals?.totalIncome ?? 0) - replace + delta)
  const ratio = spent / amount
  return {
    amount,
    spent,
    remaining: round2(amount - spent),
    ratio,
    level: ratio >= OVER_RATIO ? 'over' : ratio >= WARN_RATIO ? 'warn' : 'ok',
    periodType: budget?.period?.type ?? 'trip',
  }
}

// ── 每月預算 ──

export const isMonthlyBudget = (budget: GroupBudget | null | undefined) => budget?.period?.type === 'monthly'

/** 現在所屬的預算月份 key（'YYYY-MM'，本機時間） */
export const currentBudgetMonth = (now: Date = new Date()) => toMonthKey(now)

interface DatedDoc { createdAt?: { toMillis?: () => number } | null }

/**
 * 某個月的帳目合計（每月預算的「已用」）：只算 createdAt 落在該月 [1 日 0 點, 下月 1 日 0 點) 的帳目
 * 回傳 totalAmount／totalIncome（給 computeBudgetStatus）與 categoryTotals（給分類上限）；沒有 createdAt 的帳目不計；贊助不算收入（和群組彙總一致）
 */
export const monthTotalsOf = (
  expenseDocs: DocOrData<Pick<Expense, 'category' | 'amount'> & DatedDoc>[],
  incomeDocs: DocOrData<{ amount?: number; isSponsorship?: boolean } & DatedDoc>[],
  monthKey: string,
) => {
  const { start, end } = monthRange(monthKey)
  const from = start.getTime()
  const to = end.getTime()
  const inMonth = (d: DatedDoc) => { const ms = d.createdAt?.toMillis?.(); return ms != null && ms >= from && ms < to }
  const expenses = expenseDocs.map(docData).filter(inMonth)
  const incomes = incomeDocs.map(docData).filter(i => !i.isSponsorship).filter(inMonth)
  return {
    totalAmount: round2(expenses.reduce((sum, e) => sum + (e.amount ?? 0), 0)),
    totalIncome: round2(incomes.reduce((sum, i) => sum + (i.amount ?? 0), 0)),
    categoryTotals: sumByBudgetCategory(expenses),
  }
}

// 可以設上限的分類：表單的內建支出分類加上 'other'（空白與舊資料的歸屬）。自訂分類只計入總預算。
// firestore.rules 的 validBudget() 有同一份白名單，改這份清單時兩邊要一起改
export const BUDGET_CATEGORIES = EDIT_EXPENSE_CATEGORIES

const isBudgetCategory = (category: string | null | undefined): category is string => category != null && BUDGET_CATEGORIES.includes(category)

/** 帳目的分類算哪個預算分類：空白歸 other；自訂分類回傳 null（只計入總預算） */
export const budgetCategoryOf = (rawCategory: string | null | undefined): string | null => {
  const category = normalizeCategory(rawCategory)
  return isBudgetCategory(category) ? category : null
}

/**
 * 各分類的支出加總（群組彙總欄位 categoryTotals 與統計頁預算分頁共用）
 * expenseDocs 可以是 Firestore 文件（有 data()）或一般物件；自訂分類不計；結果取到分
 */
export const sumByBudgetCategory = (expenseDocs: DocOrData<Pick<Expense, 'category' | 'amount'>>[]): CategoryTotals => {
  const totals: CategoryTotals = {}
  for (const d of expenseDocs) {
    const e = docData(d)
    const category = normalizeCategory(e.category)
    if (!isBudgetCategory(category)) continue
    totals[category] = (totals[category] ?? 0) + (e.amount ?? 0)
  }
  for (const key of Object.keys(totals)) totals[key] = round2(totals[key])
  return totals
}

/**
 * 單一分類的預算狀況；該分類沒有上限（或不是可設上限的分類）回傳 null
 * categoryTotals：各分類目前已用；delta／replace 的意義同 computeBudgetStatus（這裡只算支出，不扣收入）
 */
export const categoryBudgetStatus = (budget: GroupBudget | null | undefined, categoryTotals: CategoryTotals | null | undefined, category: string | null | undefined, { delta = 0, replace = 0 }: BudgetAdjust = {}): BudgetStatus | null => {
  if (!isBudgetCategory(category)) return null
  const limit = budget?.byCategory?.[category]
  return computeBudgetStatus({ amount: limit, period: budget?.period }, { totalAmount: categoryTotals?.[category] ?? 0 }, { delta, replace })
}

/** 有設上限的分類與其狀況，依 BUDGET_CATEGORIES 順序；沒有 byCategory 回傳空陣列 */
export const categoryBudgetList = (budget: GroupBudget | null | undefined, spentByCategory: CategoryTotals | null | undefined) =>
  BUDGET_CATEGORIES.flatMap((category) => {
    const status = categoryBudgetStatus(budget, spentByCategory, category)
    return status ? [{ category, ...status }] : []
  })

// ── 設定頁：輸入框字串 ↔ byCategory ──

/** 輸入框內容（{ 分類: 字串 }）轉成 byCategory：只留可設上限的分類、正數；空白、0、亂填都略過，金額取到分 */
export const categoryLimitsFromInputs = (inputs: Record<string, string | number | undefined> | null | undefined): Record<string, number> => {
  const limits: Record<string, number> = {}
  for (const category of BUDGET_CATEGORIES) {
    const n = round2(parseFloat(String(inputs?.[category])))
    if (n > 0) limits[category] = n
  }
  return limits
}

/** 兩份 byCategory 是否相同（undefined 與空物件視為相同） */
export const sameCategoryLimits = (a: Record<string, number> | null | undefined, b: Record<string, number> | null | undefined) =>
  BUDGET_CATEGORIES.every((category) => (a?.[category] ?? 0) === (b?.[category] ?? 0))

/**
 * 記帳頁的分類預算提示：這筆支出記進 rawCategory 後，該分類的預算狀況（含 category 代碼）；不需要顯示時回傳 undefined。
 * 沒有 categoryTotals（舊群組、還沒設過分類預算）、分類沒有上限、自訂分類都不顯示。
 * 編輯：original 是原帳目，只有原分類與現在選的分類相同時，才從已用扣掉原金額（換了分類，這筆本來就不在新分類的已用裡）
 */
export const categoryBudgetPreview = (group: { categoryTotals?: CategoryTotals; budget?: GroupBudget } | null | undefined, rawCategory: string | null | undefined, { delta, original }: { delta?: number; original?: Pick<Expense, 'category' | 'amount'> } = {}) => {
  if (!group?.categoryTotals) return undefined
  const category = budgetCategoryOf(rawCategory)
  if (!category) return undefined
  const replace = original && budgetCategoryOf(original.category) === category ? (original.amount ?? 0) : 0
  const status = categoryBudgetStatus(group.budget, group.categoryTotals, category, { delta, replace })
  return status ? { category, ...status } : undefined
}

const LEVEL_RANK: Record<BudgetLevel, number> = { ok: 0, warn: 1, over: 2 }
/** 兩個預算等級取較嚴重的（一句話同時提示總預算與分類預算時，顏色用較嚴重的） */
export const worseBudgetLevel = (a: BudgetLevel, b: BudgetLevel): BudgetLevel => (LEVEL_RANK[b] > LEVEL_RANK[a] ? b : a)

/** 這筆記帳讓預算等級升高（ok→warn、ok／warn→over）時回傳新的等級，沒有升高或沒有預算回傳 null（只在跨線的那一筆提醒，不用記狀態） */
export const budgetCrossing = (before: BudgetStatus | null | undefined, after: BudgetStatus | null | undefined): Exclude<BudgetLevel, 'ok'> | null =>
  before && after && LEVEL_RANK[after.level] > LEVEL_RANK[before.level] ? after.level as Exclude<BudgetLevel, 'ok'> : null
