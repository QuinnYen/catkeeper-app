import test from 'node:test'
import assert from 'node:assert/strict'
import { expenseDeltas, incomeDeltas, toIncrements, mergeDeltas, changeDeltas } from '../../../src/utils/groupWrites.ts'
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

// 離線編輯／刪除未同步帳目：舊彙總＋差額必須等於整批重算（與 recomputeGroupAggregates 同結果）
const applyDeltas = (agg: Record<string, any>, d: Record<string, number>) => {
  const out = JSON.parse(JSON.stringify(agg))
  for (const [k, v] of Object.entries(d)) {
    const [top, sub] = k.split('.')
    if (sub) { out[top] = out[top] ?? {}; out[top][sub] = (out[top][sub] ?? 0) + v } else out[top] = (out[top] ?? 0) + v
  }
  return out
}
const clean = (o: any): any => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)))
const dropZero = (m: Record<string, number>) => Object.fromEntries(Object.entries(m).filter(([, v]) => v !== 0))
const norm = (a: any) => ({ ...clean(a), memberBalances: dropZero(clean(a.memberBalances)), memberExpenseCounts: dropZero(clean(a.memberExpenseCounts)) })

test('changeDeltas：編輯支出（金額、分攤、分類都改）後等於重算', () => {
  const members = ['a', 'b', 'c']
  const other = { amount: 90, payments: { b: 90 }, splits: { a: 30, b: 30, c: 30 }, category: 'food' }
  const old = { amount: 300, payments: { a: 300 }, splits: { a: 100, b: 100, c: 100 }, category: 'food' }
  const next = { amount: 250, payments: { c: 250 }, splits: { a: 125, b: 125 }, category: 'transport' }
  const before = computeGroupAggregates(members, [{ data: () => other }, { data: () => old }] as any)
  const after = computeGroupAggregates(members, [{ data: () => other }, { data: () => next }] as any)
  assert.deepEqual(norm(applyDeltas(before, changeDeltas('expense', old, next))), norm(after))
})

test('changeDeltas：刪除支出後等於重算，沒改動時為空', () => {
  const members = ['a', 'b']
  const other = { amount: 50, payments: { a: 50 }, splits: { a: 25, b: 25 }, category: 'food' }
  const old = { amount: 80, payments: { b: 80 }, splits: { a: 40, b: 40 }, category: 'food' }
  const before = computeGroupAggregates(members, [{ data: () => other }, { data: () => old }] as any)
  const after = computeGroupAggregates(members, [{ data: () => other }] as any)
  assert.deepEqual(norm(applyDeltas(before, changeDeltas('expense', old, null))), norm(after))
  assert.deepEqual(changeDeltas('expense', old, { ...old }), {})
})

test('changeDeltas：收入與贊助編輯、刪除後等於重算', () => {
  const members = ['a', 'b']
  const inc = { amount: 100, received: { a: 100 }, splits: { a: 50, b: 50 } }
  const incNext = { amount: 60, received: { b: 60 }, splits: { a: 30, b: 30 } }
  const spon = { amount: 40, received: { a: 40 }, splits: {}, isSponsorship: true }
  const empty = [] as any
  const b1 = computeGroupAggregates(members, empty, empty, [{ data: () => inc }] as any)
  const a1 = computeGroupAggregates(members, empty, empty, [{ data: () => incNext }] as any)
  assert.deepEqual(norm(applyDeltas(b1, changeDeltas('income', inc, incNext))), norm(a1))
  const b2 = computeGroupAggregates(members, empty, empty, [{ data: () => inc }, { data: () => spon }] as any)
  const a2 = computeGroupAggregates(members, empty, empty, [{ data: () => inc }] as any)
  assert.deepEqual(norm(applyDeltas(b2, changeDeltas('income', spon, null))), norm(a2))
})
