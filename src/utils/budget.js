// 群組預算：總預算（period.type = 'trip'）加上選填的分類上限 byCategory
// 預算與彙總都是群組基準幣；總預算用淨額 = 支出 − 收入，分類上限只算該分類的支出（不扣收入）
import { EDIT_EXPENSE_CATEGORIES } from '../config/expenseForm.js'
import { normalizeCategory } from '../i18n/codes.js'

export const WARN_RATIO = 0.8
export const OVER_RATIO = 1

const round2 = (n) => Math.round(n * 100) / 100

/**
 * 算出預算使用狀況；沒有預算時回傳 null
 * 期間缺漏當 trip；之後 monthly 由呼叫端傳入該期間的 totals，函式本身不讀帳目
 * totals: { totalAmount, totalIncome }（缺漏當 0）
 * delta：預覽新增的淨額（支出為正、收入為負）；replace：編輯時要扣掉的原帳目淨額
 * spent 先四捨五入到兩位再比較門檻，避免浮點累加誤差
 */
export const computeBudgetStatus = (budget, totals, { delta = 0, replace = 0 } = {}) => {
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
    periodType: budget.period?.type ?? 'trip',
  }
}

// 可以設上限的分類：表單的內建支出分類加上 'other'（空白與舊資料的歸屬）。自訂分類只計入總預算。
// firestore.rules 的 validBudget() 有同一份白名單，改這份清單時兩邊要一起改
export const BUDGET_CATEGORIES = EDIT_EXPENSE_CATEGORIES

const isBudgetCategory = (category) => BUDGET_CATEGORIES.includes(category)

/** 帳目的分類算哪個預算分類：空白歸 other；自訂分類回傳 null（只計入總預算） */
export const budgetCategoryOf = (rawCategory) => {
  const category = normalizeCategory(rawCategory)
  return isBudgetCategory(category) ? category : null
}

/**
 * 各分類的支出加總（群組彙總欄位 categoryTotals 與統計頁預算分頁共用）
 * expenseDocs 可以是 Firestore 文件（有 data()）或一般物件；自訂分類不計；結果取到分
 */
export const sumByBudgetCategory = (expenseDocs) => {
  const totals = {}
  for (const d of expenseDocs) {
    const e = typeof d.data === 'function' ? d.data() : d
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
export const categoryBudgetStatus = (budget, categoryTotals, category, { delta = 0, replace = 0 } = {}) => {
  if (!isBudgetCategory(category)) return null
  const limit = budget?.byCategory?.[category]
  return computeBudgetStatus({ amount: limit, period: budget?.period }, { totalAmount: categoryTotals?.[category] ?? 0 }, { delta, replace })
}

/** 有設上限的分類與其狀況，依 BUDGET_CATEGORIES 順序；沒有 byCategory 回傳空陣列 */
export const categoryBudgetList = (budget, spentByCategory) =>
  BUDGET_CATEGORIES.flatMap((category) => {
    const status = categoryBudgetStatus(budget, spentByCategory, category)
    return status ? [{ category, ...status }] : []
  })

// ── 設定頁：輸入框字串 ↔ byCategory ──

/** 輸入框內容（{ 分類: 字串 }）轉成 byCategory：只留可設上限的分類、正數；空白、0、亂填都略過，金額取到分 */
export const categoryLimitsFromInputs = (inputs) => {
  const limits = {}
  for (const category of BUDGET_CATEGORIES) {
    const n = round2(parseFloat(inputs?.[category]))
    if (n > 0) limits[category] = n
  }
  return limits
}

/** 兩份 byCategory 是否相同（undefined 與空物件視為相同） */
export const sameCategoryLimits = (a, b) =>
  BUDGET_CATEGORIES.every((category) => (a?.[category] ?? 0) === (b?.[category] ?? 0))

/**
 * 記帳頁的分類預算提示：這筆支出記進 rawCategory 後，該分類的預算狀況（含 category 代碼）；不需要顯示時回傳 undefined。
 * 沒有 categoryTotals（舊群組、還沒設過分類預算）、分類沒有上限、自訂分類都不顯示。
 * 編輯：original 是原帳目，只有原分類與現在選的分類相同時，才從已用扣掉原金額（換了分類，這筆本來就不在新分類的已用裡）
 */
export const categoryBudgetPreview = (group, rawCategory, { delta, original } = {}) => {
  if (!group?.categoryTotals) return undefined
  const category = budgetCategoryOf(rawCategory)
  if (!category) return undefined
  const replace = original && budgetCategoryOf(original.category) === category ? (original.amount ?? 0) : 0
  const status = categoryBudgetStatus(group.budget, group.categoryTotals, category, { delta, replace })
  return status ? { category, ...status } : undefined
}

const LEVEL_RANK = { ok: 0, warn: 1, over: 2 }
/** 兩個預算等級取較嚴重的（一句話同時提示總預算與分類預算時，顏色用較嚴重的） */
export const worseBudgetLevel = (a, b) => (LEVEL_RANK[b] > LEVEL_RANK[a] ? b : a)
