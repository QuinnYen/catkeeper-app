import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { computeBudgetStatus, BUDGET_CATEGORIES, sumByBudgetCategory, categoryBudgetStatus, categoryBudgetList, budgetCategoryOf, categoryLimitsFromInputs, sameCategoryLimits, categoryBudgetPreview, worseBudgetLevel, isMonthlyBudget, monthTotalsOf, currentBudgetMonth, budgetCrossing } from '../../../src/utils/budget.ts'

const budget = { amount: 1000, period: { type: 'trip' } }

test('無預算回傳 null', () => {
  assert.equal(computeBudgetStatus(undefined, { totalAmount: 500 }), null)
  assert.equal(computeBudgetStatus(null, { totalAmount: 500 }), null)
})

test('淨額 0：剩餘等於預算、ok', () => {
  const s = computeBudgetStatus(budget, { totalAmount: 0, totalIncome: 0 })
  assert.deepEqual(s, { amount: 1000, spent: 0, remaining: 1000, ratio: 0, level: 'ok', periodType: 'trip' })
})

test('淨額為負：ratio 為負、剩餘大於預算、ok', () => {
  const s = computeBudgetStatus(budget, { totalAmount: 100, totalIncome: 300 })
  assert.equal(s!.spent, -200)
  assert.equal(s!.remaining, 1200)
  assert.ok(s!.ratio < 0)
  assert.equal(s!.level, 'ok')
})

test('未滿 80% 為 ok', () => {
  assert.equal(computeBudgetStatus(budget, { totalAmount: 799.99 })!.level, 'ok')
})

test('剛好 80% 為 warn', () => {
  const s = computeBudgetStatus(budget, { totalAmount: 800 })
  assert.equal(s!.level, 'warn')
  assert.equal(s!.remaining, 200)
})

test('剛好 100% 為 over、剩餘 0', () => {
  const s = computeBudgetStatus(budget, { totalAmount: 1000 })
  assert.equal(s!.level, 'over')
  assert.equal(s!.remaining, 0)
})

test('超支：剩餘為負', () => {
  const s = computeBudgetStatus(budget, { totalAmount: 1250.5 })
  assert.equal(s!.level, 'over')
  assert.equal(s!.remaining, -250.5)
})

test('浮點誤差：累加後剛好達門檻仍判斷正確', () => {
  // 0.1 + 0.2 = 0.30000000000000004；0.7 + 0.1 = 0.7999999999999999
  assert.equal(computeBudgetStatus({ amount: 0.3 }, { totalAmount: 0.1 + 0.2 })!.level, 'over')
  assert.equal(computeBudgetStatus({ amount: 1 }, { totalAmount: 0.7 + 0.1 })!.level, 'warn')
  assert.equal(computeBudgetStatus({ amount: 1 }, { totalAmount: 0.7 + 0.1 })!.spent, 0.8)
})

test('totalIncome 缺漏當 0', () => {
  assert.equal(computeBudgetStatus(budget, { totalAmount: 300 })!.spent, 300)
})

test('totals 欄位全缺當 0', () => {
  assert.equal(computeBudgetStatus(budget, {})!.spent, 0)
})

test('period 缺漏當 trip', () => {
  assert.equal(computeBudgetStatus({ amount: 1000 }, { totalAmount: 0 })!.periodType, 'trip')
})

test('delta：新增支出預覽', () => {
  const s = computeBudgetStatus(budget, { totalAmount: 700 }, { delta: 150 })
  assert.equal(s!.spent, 850)
  assert.equal(s!.level, 'warn')
})

test('delta 為負：新增收入預覽', () => {
  assert.equal(computeBudgetStatus(budget, { totalAmount: 900 }, { delta: -200 })!.spent, 700)
})

test('replace：同金額編輯等於原狀態', () => {
  const totals = { totalAmount: 850, totalIncome: 50 }
  assert.deepEqual(computeBudgetStatus(budget, totals, { replace: 120, delta: 120 }), computeBudgetStatus(budget, totals))
})

test('replace：把支出改大造成超支', () => {
  const s = computeBudgetStatus(budget, { totalAmount: 900 }, { replace: 100, delta: 300 })
  assert.equal(s!.spent, 1100)
  assert.equal(s!.level, 'over')
})

test('replace 為負：把收入改小使淨額上升', () => {
  // 原收入 200（貢獻 −200），改成 50（貢獻 −50）
  const s = computeBudgetStatus(budget, { totalAmount: 1000, totalIncome: 200 }, { replace: -200, delta: -50 })
  assert.equal(s!.spent, 950)
  assert.equal(s!.level, 'warn')
})

// ── 分類預算 ──
const catBudget = { amount: 5000, period: { type: 'trip' }, byCategory: { food: 1000, lodging: 2000 } }

test('BUDGET_CATEGORIES：7 個內建支出分類加 other', () => {
  assert.deepEqual(BUDGET_CATEGORIES, ['food', 'transport', 'lodging', 'shopping', 'entertainment', 'daily', 'medical', 'other'])
})

test('sumByBudgetCategory：依分類加總、空分類歸 other、自訂分類不計、取到分', () => {
  const r = sumByBudgetCategory([
    { amount: 0.1, category: 'food' },
    { amount: 0.2, category: 'food' },
    { amount: 40 },
    { amount: 30, category: '' },
    { amount: 70, category: '伴手禮' },
  ])
  assert.deepEqual(r, { food: 0.3, other: 70 })
})

test('sumByBudgetCategory：吃 Firestore 文件（有 data()）也行；沒有帳目回空物件', () => {
  assert.deepEqual(sumByBudgetCategory([{ data: () => ({ amount: 10, category: 'daily' }) }]), { daily: 10 })
  assert.deepEqual(sumByBudgetCategory([]), {})
})

test('categoryBudgetStatus：沒有 byCategory、沒有該分類上限、非可設分類都回 null', () => {
  assert.equal(categoryBudgetStatus(budget, { food: 500 }, 'food'), null)
  assert.equal(categoryBudgetStatus(undefined, { food: 500 }, 'food'), null)
  assert.equal(categoryBudgetStatus(catBudget, { transport: 500 }, 'transport'), null)
  assert.equal(categoryBudgetStatus(catBudget, { food: 500 }, '伴手禮'), null)
  assert.equal(categoryBudgetStatus(catBudget, { food: 500 }, undefined), null)
})

test('categoryBudgetStatus：用該分類已用除以上限，不受總預算影響', () => {
  const s = categoryBudgetStatus(catBudget, { food: 500 }, 'food')
  assert.deepEqual(s, { amount: 1000, spent: 500, remaining: 500, ratio: 0.5, level: 'ok', periodType: 'trip' })
})

test('categoryBudgetStatus：delta 與 replace；80% 警告、100% 超支', () => {
  assert.equal(categoryBudgetStatus(catBudget, { food: 700 }, 'food', { delta: 100 })!.level, 'warn')
  assert.equal(categoryBudgetStatus(catBudget, { food: 700 }, 'food', { delta: 300 })!.level, 'over')
  // 編輯：原帳目 300 換成 100 → 700 - 300 + 100
  assert.equal(categoryBudgetStatus(catBudget, { food: 700 }, 'food', { delta: 100, replace: 300 })!.spent, 500)
})

test('categoryBudgetStatus：還沒有 categoryTotals 當 0', () => {
  assert.equal(categoryBudgetStatus(catBudget, undefined, 'food', { delta: 200 })!.spent, 200)
})

test('categoryBudgetList：只列有上限的分類，依分類順序', () => {
  const list = categoryBudgetList({ ...catBudget, byCategory: { lodging: 2000, food: 1000 } }, { food: 900, lodging: 2500 })
  assert.deepEqual(list.map((x) => [x.category, x.level]), [['food', 'warn'], ['lodging', 'over']])
  assert.deepEqual(categoryBudgetList(budget, {}), [])
  assert.deepEqual(categoryBudgetList(undefined, {}), [])
})

test('firestore.rules 的分類白名單與 BUDGET_CATEGORIES 一致（改清單時兩邊要一起改）', () => {
  const rules = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8')
  const list = rules!.match(/function budgetCategories\(\) \{\s*return \[([^\]]*)\]/)![1]
  assert.deepEqual([...list.matchAll(/'([a-z]+)'/g)].map((m) => m[1]), BUDGET_CATEGORIES)
  // 逐項驗證分類上限的呼叫也要涵蓋每個分類
  for (const c of BUDGET_CATEGORIES) assert.ok(rules.includes(`validCatLimit(d.budget.byCategory, '${c}')`), c)
})

test('budgetCategoryOf：內建分類回代碼、空白歸 other、自訂與收入分類回 null', () => {
  assert.equal(budgetCategoryOf('food'), 'food')
  assert.equal(budgetCategoryOf(''), 'other')
  assert.equal(budgetCategoryOf(undefined), 'other')
  assert.equal(budgetCategoryOf('伴手禮'), null)
  assert.equal(budgetCategoryOf('refund'), null)
})

test('categoryLimitsFromInputs：只留正數，空白、0、亂填、不在清單的鍵都略過', () => {
  assert.deepEqual(categoryLimitsFromInputs({ food: '1000', transport: '', lodging: '0', shopping: 'abc', daily: '12.345', refund: '5', 伴手禮: '9' }), { food: 1000, daily: 12.35 })
  assert.deepEqual(categoryLimitsFromInputs({}), {})
  assert.deepEqual(categoryLimitsFromInputs(undefined), {})
})

test('sameCategoryLimits：undefined 與空物件相同，內容不同就不同', () => {
  assert.equal(sameCategoryLimits(undefined, {}), true)
  assert.equal(sameCategoryLimits({ food: 1 }, { food: 1 }), true)
  assert.equal(sameCategoryLimits({ food: 1 }, { food: 2 }), false)
  assert.equal(sameCategoryLimits({ food: 1 }, undefined), false)
})

const grp = { budget: catBudget, categoryTotals: { food: 700 } }

test('categoryBudgetPreview：記帳後的分類狀況，附上分類代碼', () => {
  const p = categoryBudgetPreview(grp, 'food', { delta: 100 })
  assert.deepEqual([p!.category, p!.spent, p!.level], ['food', 800, 'warn'])
})

test('categoryBudgetPreview：沒有 categoryTotals、沒有上限、自訂分類、沒有 byCategory 都不顯示', () => {
  assert.equal(categoryBudgetPreview({ budget: catBudget }, 'food', { delta: 100 }), undefined)
  assert.equal(categoryBudgetPreview(grp, 'transport', { delta: 100 }), undefined)
  assert.equal(categoryBudgetPreview(grp, '伴手禮', { delta: 100 }), undefined)
  assert.equal(categoryBudgetPreview({ budget, categoryTotals: { food: 700 } }, 'food', { delta: 100 }), undefined)
  assert.equal(categoryBudgetPreview(undefined, 'food', { delta: 100 }), undefined)
})

test('categoryBudgetPreview：編輯同分類扣掉原金額；換了分類不扣；原本是自訂分類改成內建也不扣', () => {
  assert.equal(categoryBudgetPreview(grp, 'food', { delta: 100, original: { category: 'food', amount: 300 } })!.spent, 500)
  assert.equal(categoryBudgetPreview(grp, 'food', { delta: 100, original: { category: 'daily', amount: 300 } })!.spent, 800)
  assert.equal(categoryBudgetPreview(grp, 'food', { delta: 100, original: { category: '伴手禮', amount: 300 } })!.spent, 800)
})

test('worseBudgetLevel：取較嚴重的', () => {
  assert.equal(worseBudgetLevel('ok', 'warn'), 'warn')
  assert.equal(worseBudgetLevel('over', 'ok'), 'over')
  assert.equal(worseBudgetLevel('warn', 'warn'), 'warn')
})

// ── 每月預算 ──

const at = (y: number, m: number, d: number, h = 12) => ({ toMillis: () => new Date(y, m - 1, d, h).getTime() })

test('isMonthlyBudget：只有 period.type 為 monthly 才是', () => {
  assert.equal(isMonthlyBudget({ amount: 1, period: { type: 'monthly' } }), true)
  assert.equal(isMonthlyBudget({ amount: 1, period: { type: 'trip' } }), false)
  assert.equal(isMonthlyBudget({ amount: 1 }), false)
  assert.equal(isMonthlyBudget(undefined), false)
})

test('currentBudgetMonth 用本機時間的年月', () => {
  assert.equal(currentBudgetMonth(new Date(2026, 11, 31, 23, 59)), '2026-12')
  assert.equal(currentBudgetMonth(new Date(2027, 0, 1, 0, 0)), '2027-01')
})

test('monthTotalsOf：只算該月，邊界含 1 日 0 點、不含下月 1 日 0 點', () => {
  const expenses = [
    { amount: 100, category: 'food', createdAt: at(2026, 12, 1, 0) },
    { amount: 50.5, category: 'food', createdAt: at(2026, 12, 31, 23) },
    { amount: 300, category: 'transport', createdAt: at(2027, 1, 1, 0) }, // 下月
    { amount: 999, category: 'food', createdAt: at(2026, 11, 30, 23) }, // 上月
    { amount: 20, category: '自訂分類', createdAt: at(2026, 12, 15) },
    { amount: 77, category: 'food' }, // 沒有 createdAt 不計
  ]
  const incomes = [{ amount: 40, createdAt: at(2026, 12, 10) }, { amount: 500, createdAt: at(2026, 11, 10) }, { amount: 1000, isSponsorship: true, createdAt: at(2026, 12, 11) }]
  const t = monthTotalsOf(expenses, incomes, '2026-12')
  assert.equal(t.totalAmount, 170.5)
  assert.equal(t.totalIncome, 40) // 贊助不算收入
  assert.deepEqual(t.categoryTotals, { food: 150.5 })
})

test('monthTotalsOf 接 Firestore 文件（有 data()），空資料全是 0', () => {
  const doc = (data: object) => ({ data: () => data }) as never
  const t = monthTotalsOf([doc({ amount: 10, category: 'food', createdAt: at(2026, 12, 2) })], [], '2026-12')
  assert.equal(t.totalAmount, 10)
  assert.deepEqual(monthTotalsOf([], [], '2026-12'), { totalAmount: 0, totalIncome: 0, categoryTotals: {} })
})

test('monthTotalsOf 的結果可直接算每月預算狀況（淨額 = 支出 − 收入）', () => {
  const t = monthTotalsOf([{ amount: 900, category: 'food', createdAt: at(2026, 12, 2) }], [{ amount: 100, createdAt: at(2026, 12, 3) }], '2026-12')
  const s = computeBudgetStatus({ amount: 1000, period: { type: 'monthly' } }, t)!
  assert.equal(s.spent, 800)
  assert.equal(s.level, 'warn')
  assert.equal(s.periodType, 'monthly')
})

// ── 跨線提示 ──

const st = (spent: number) => computeBudgetStatus({ amount: 1000, period: { type: 'trip' } }, { totalAmount: spent })

test('budgetCrossing：只有等級升高才回傳新等級', () => {
  assert.equal(budgetCrossing(st(700), st(800)), 'warn')
  assert.equal(budgetCrossing(st(700), st(1000)), 'over')
  assert.equal(budgetCrossing(st(850), st(1100)), 'over')
  assert.equal(budgetCrossing(st(500), st(700)), null) // 沒跨線
  assert.equal(budgetCrossing(st(850), st(900)), null) // 已經在 warn
  assert.equal(budgetCrossing(st(1200), st(1300)), null) // 已經超支
  assert.equal(budgetCrossing(st(900), st(700)), null) // 往下不提醒
  assert.equal(budgetCrossing(null, st(900)), null)
  assert.equal(budgetCrossing(st(900), null), null)
})
