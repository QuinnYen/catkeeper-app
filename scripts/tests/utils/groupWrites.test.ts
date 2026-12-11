import test from 'node:test'
import assert from 'node:assert/strict'
import { expenseDeltas, incomeDeltas, toIncrements, mergeDeltas } from '../../../src/utils/groupWrites.ts'
import { computeGroupAggregates } from '../../../src/utils/expenseHelpers.ts'

test('expenseDeltas：付款人也在分攤名單內，餘額合併', () => {
  const d = expenseDeltas({ baseAmount: 300, basePayments: { a: 300 }, baseSplits: { a: 100, b: 100, c: 100 }, category: 'food' })
  assert.equal(d.totalAmount, 300)
  assert.equal(d.totalExpenses, 1)
  assert.equal(d['memberBalances.a'], 200)
  assert.equal(d['memberBalances.b'], -100)
  assert.equal(d['memberExpenseCounts.a'], 1)
  assert.equal(d['memberExpenseCounts.c'], 1)
})

test('expenseDeltas：多付款人、淨額為 0 仍保留鍵', () => {
  const d = expenseDeltas({ baseAmount: 200, basePayments: { a: 100, b: 100 }, baseSplits: { a: 100, b: 100 }, category: 'food' })
  assert.equal(d['memberBalances.a'], 0)
  assert.equal(d['memberBalances.b'], 0)
})

test('expenseDeltas：自訂分類不記 categoryTotals', () => {
  const d = expenseDeltas({ baseAmount: 50, basePayments: { a: 50 }, baseSplits: { a: 50 }, category: '我的分類' })
  assert.ok(!Object.keys(d).some(k => k.startsWith('categoryTotals.')))
})

test('incomeDeltas：收入與贊助', () => {
  const inc = incomeDeltas({ baseAmount: 100, received: { a: 100 }, splits: { a: 50, b: 50 } })
  assert.deepEqual(inc, { totalIncome: 100, incomeCount: 1, 'memberBalances.a': -50, 'memberBalances.b': 50 })
  const sp = incomeDeltas({ baseAmount: 100, received: { a: 100 }, splits: { a: 50, b: 50 }, sponsorship: true })
  assert.deepEqual(sp, { 'memberBalances.a': -50, 'memberBalances.b': 50 })
})

test('toIncrements / mergeDeltas', () => {
  assert.deepEqual(toIncrements({ x: 2 }, (n) => ({ inc: n })), { x: { inc: 2 } })
  assert.deepEqual(mergeDeltas([{ x: 1, y: 2 }, { x: 3 }]), { x: 4, y: 2 })
})

test('逐筆累加增量 = computeGroupAggregates 整批重算', () => {
  const uids = ['a', 'b', 'c']
  const expenses = [
    { amount: 300, category: 'food', payments: { a: 300 }, splits: { a: 100, b: 100, c: 100 } },
    { amount: 90, category: 'custom', payments: { b: 60, c: 30 }, splits: { a: 45, b: 45 } },
    { amount: 10, category: 'transport', payments: { c: 10 }, splits: { c: 10 } },
  ]
  const incomes = [
    { amount: 100, received: { a: 100 }, splits: { a: 50, b: 50 } },
    { amount: 40, isSponsorship: true, received: { b: 40 }, splits: { a: 20, c: 20 } },
  ]
  const acc = mergeDeltas([
    ...expenses.map(e => expenseDeltas({ baseAmount: e.amount, basePayments: e.payments as never, baseSplits: e.splits as never, category: e.category })),
    ...incomes.map(i => incomeDeltas({ baseAmount: i.amount, received: i.received as never, splits: i.splits as never, sponsorship: !!i.isSponsorship })),
  ])
  const agg = computeGroupAggregates(uids, expenses as never, [], incomes as never)
  assert.equal(acc.totalAmount, agg.totalAmount)
  assert.equal(acc.totalExpenses, agg.totalExpenses)
  assert.equal(acc.totalIncome, agg.totalIncome)
  assert.equal(acc.incomeCount, agg.incomeCount)
  uids.forEach(u => {
    assert.equal(acc[`memberBalances.${u}`] || 0, agg.memberBalances[u])
    assert.equal(acc[`memberExpenseCounts.${u}`] || 0, agg.memberExpenseCounts[u] || 0)
  })
  Object.entries(agg.categoryTotals).forEach(([c, v]) => assert.equal(acc[`categoryTotals.${c}`] || 0, v))
})
