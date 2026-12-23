import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeBudgetStatus } from '../../../src/utils/budget.ts'
import { budgetCrossingNotice } from '../../../src/utils/budgetNotice.ts'

const st = (amount: number, spent: number) => computeBudgetStatus({ amount, period: { type: 'trip' } }, { totalAmount: spent })
const t = (key: string, p: Record<string, string | number> = {}) => `${key}${Object.keys(p).length ? JSON.stringify(p) : ''}`
const money = (n: number) => `$${n}`

test('沒跨線回傳 null', () => {
  assert.equal(budgetCrossingNotice({ total: { before: st(1000, 100), after: st(1000, 300) }, t, money }), null)
  assert.equal(budgetCrossingNotice({ total: { before: undefined, after: undefined }, t, money }), null)
})

test('總預算跨 80% 提示百分比，跨 100% 提示超支金額', () => {
  assert.equal(budgetCrossingNotice({ total: { before: st(1000, 700), after: st(1000, 850) }, t, money }), 'budget.crossWarn{"percent":85}')
  assert.equal(budgetCrossingNotice({ total: { before: st(1000, 900), after: st(1000, 1250) }, t, money }), 'budget.crossOver{"amount":"$250"}')
})

test('總預算與分類預算同時跨線：兩句用 form.budgetJoin 接起來', () => {
  const out = budgetCrossingNotice({
    total: { before: st(1000, 700), after: st(1000, 850) },
    category: { before: st(300, 200), after: st(300, 320), name: '餐飲' },
    t, money,
  })
  assert.equal(out, 'budget.crossWarn{"percent":85}form.budgetJoinbudget.crossCatOver{"category":"餐飲","amount":"$20"}')
})

test('只有分類跨線也會提示', () => {
  const out = budgetCrossingNotice({
    total: { before: st(1000, 100), after: st(1000, 200) },
    category: { before: st(300, 200), after: st(300, 250), name: '交通' },
    t, money,
  })
  assert.equal(out, 'budget.crossCatWarn{"category":"交通","percent":83}')
})
