import test from 'node:test'
import assert from 'node:assert/strict'
import { planGroupRecurring, buildRecurringEntry, ruleDegraded, scheduleOf } from '../../../src/utils/groupRecurring.ts'
import { computeGroupAggregates, computeSplits, applyExchangeRate } from '../../../src/utils/expenseHelpers.ts'
import { mergeDeltas } from '../../../src/utils/groupWrites.ts'
import { loose } from '../helpers/loose.ts'

const members = ['a', 'b', 'c']
const rent = (extra = {}) => ({ id: 'r1', kind: 'expense', title: '房租', category: 'housing', currency: 'TWD', amount: 9000, paidBy: { a: 9000 }, splitType: 'equal', frequency: 'monthly', startDate: '2026-09-05', monthDay: 5, endMode: 'never', enabled: true, createdBy: 'a', ...extra })

test('planGroupRecurring：補到今天、每月一筆', () => {
  const { chunks, total, capped } = planGroupRecurring({ rules: [rent() as never], today: '2026-12-08' })
  assert.equal(total, 4)
  assert.equal(capped, false)
  assert.deepEqual(chunks[0].dates, ['2026-09-05', '2026-10-05', '2026-11-05', '2026-12-05'])
  assert.equal(chunks[0].expectedThrough, null)
  assert.equal(chunks[0].newThrough, '2026-12-05')
})

test('planGroupRecurring：從 generatedThrough 之後、停用不補', () => {
  const r = planGroupRecurring({ rules: [rent({ generatedThrough: '2026-11-05' }) as never], today: '2026-12-08' })
  assert.deepEqual(r.chunks[0].dates, ['2026-12-05'])
  assert.equal(planGroupRecurring({ rules: [rent({ enabled: false }) as never], today: '2026-12-08' }).total, 0)
})

test('planGroupRecurring：結束日與次數', () => {
  assert.equal(planGroupRecurring({ rules: [rent({ endMode: 'date', endDate: '2026-10-31' }) as never], today: '2026-12-08' }).total, 2)
  assert.equal(planGroupRecurring({ rules: [rent({ endMode: 'count', endCount: 3 }) as never], today: '2026-12-08' }).total, 3)
  assert.equal(planGroupRecurring({ rules: [rent({ endMode: 'count', endCount: 3, generatedThrough: '2026-11-05' }) as never], today: '2026-12-08' }).total, 0)
})

test('planGroupRecurring：區塊切分與上限', () => {
  const daily = { id: 'd', kind: 'expense', frequency: 'daily', startDate: '2026-01-01', enabled: true }
  const r = planGroupRecurring({ rules: [daily as never], today: '2026-01-10', chunk: 4 })
  assert.deepEqual(r.chunks.map((c) => c.dates.length), [4, 4, 2])
  assert.equal(r.chunks[1].expectedThrough, '2026-01-04')
  assert.equal(r.chunks[2].newThrough, '2026-01-10')
  const capped = planGroupRecurring({ rules: [daily as never], today: '2026-01-10', cap: 6, chunk: 4 })
  assert.equal(capped.total, 6)
  assert.equal(capped.capped, true)
  const two = planGroupRecurring({ rules: [daily as never, { ...daily, id: 'e' } as never], today: '2026-01-03', cap: 3 })
  assert.equal(two.total, 3)
  assert.equal(two.capped, true)
})

test('buildRecurringEntry：欄位與一般支出一致', () => {
  const e = buildRecurringEntry({ rule: rent() as never, scheduled: '2026-12-05', members, baseCurrency: 'TWD', rate: 1 })
  assert.equal(e.id, 'r_r1_2026-12-05')
  assert.equal(e.kind, 'expense')
  assert.equal(e.degraded, false)
  assert.equal(e.data.amount, 9000)
  assert.deepEqual(loose(e.data).payments, { a: 9000 })
  assert.deepEqual(e.data.splits, { a: 3000, b: 3000, c: 3000 })
  assert.deepEqual(e.data.source, { type: 'recurring', ruleId: 'r1', scheduled: '2026-12-05' })
  assert.equal(e.data.createdBy, 'a')
  assert.equal(e.createdAtDate.getDate(), 5)
  assert.equal(e.deltas.totalAmount, 9000)
  assert.equal(e.deltas['memberBalances.a'], 6000)
})

test('buildRecurringEntry：外幣、份數、百分比', () => {
  const e = buildRecurringEntry({ rule: rent({ currency: 'JPY', amount: 30000, paidBy: { b: 30000 }, splitType: 'shares', splitUids: ['a', 'b'], shares: { a: 1, b: 2 } }) as never, scheduled: '2026-12-05', members, baseCurrency: 'TWD', rate: 0.2 })
  assert.equal(e.data.exchangeRate, 0.2)
  assert.equal(e.data.originalAmount, 30000)
  assert.equal(e.data.amount, 6000)
  assert.deepEqual(e.data.splits, { a: 2000, b: 4000 })
  assert.deepEqual(e.data.shares, { a: 1, b: 2 })
  const p = buildRecurringEntry({ rule: rent({ splitType: 'percentage', splitUids: ['a', 'b'], percentages: { a: 30, b: 70 } }) as never, scheduled: '2026-12-05', members, baseCurrency: 'TWD', rate: 1 })
  assert.deepEqual(p.data.splits, { a: 2700, b: 6300 })
})

test('buildRecurringEntry：收入有 received 與分攤', () => {
  const e = buildRecurringEntry({ rule: rent({ kind: 'income', category: 'other', title: '分租收入', amount: 3000, paidBy: { a: 3000 }, splitType: 'subset', splitUids: ['b', 'c'] }) as never, scheduled: '2026-12-05', members, baseCurrency: 'TWD', rate: 1 })
  assert.equal(e.kind, 'income')
  assert.deepEqual(loose(e.data).received, { a: 3000 })
  assert.ok(!('payments' in e.data))
  assert.deepEqual(e.data.splits, { b: 1500, c: 1500 })
  assert.equal(e.deltas.totalIncome, 3000)
  assert.equal(e.deltas.incomeCount, 1)
})

test('buildRecurringEntry：成員離開時改均分給現有成員並標記 degraded', () => {
  const rule = rent({ splitType: 'subset', splitUids: ['a', 'gone'] })
  const e = buildRecurringEntry({ rule: rule as never, scheduled: '2026-12-05', members, baseCurrency: 'TWD', rate: 1 })
  assert.equal(e.degraded, true)
  assert.equal(e.data.splitType, 'equal')
  assert.deepEqual(Object.keys(e.data.splits).sort(), members)
  assert.equal(ruleDegraded(rule as never, members), true)
  assert.equal(ruleDegraded(rent() as never, members), false)
  const payer = buildRecurringEntry({ rule: rent({ paidBy: { gone: 9000 } }) as never, scheduled: '2026-12-05', members, baseCurrency: 'TWD', rate: 1 })
  assert.equal(payer.degraded, true)
  assert.deepEqual(loose(payer.data).payments, { a: 9000 })
})

test('與一般新增的算法一致，補入累加 = computeGroupAggregates 重算', () => {
  const rules = [rent(), rent({ id: 'r2', title: '水電', category: 'custom', amount: 1000.5, paidBy: { b: 600, c: 400.5 }, splitType: 'subset', splitUids: ['a', 'b'] }), rent({ id: 'r3', kind: 'income', amount: 500, paidBy: { c: 500 } })]
  const { chunks } = planGroupRecurring({ rules: rules as never, today: '2026-12-08' })
  const entries = chunks.flatMap((c) => c.dates.map((d) => buildRecurringEntry({ rule: rules.find((r) => r.id === c.ruleId) as never, scheduled: d, members, baseCurrency: 'TWD', rate: 1 })))
  const acc = mergeDeltas(entries.map((e) => e.deltas))
  const exp = entries.filter((e) => e.kind === 'expense').map((e) => e.data)
  const inc = entries.filter((e) => e.kind === 'income').map((e) => e.data)
  const agg = computeGroupAggregates(members, exp, [], inc)
  assert.equal(acc.totalAmount, agg.totalAmount)
  assert.equal(acc.totalExpenses, agg.totalExpenses)
  assert.equal(acc.totalIncome, agg.totalIncome)
  members.forEach((u) => assert.equal(Math.round(((acc[`memberBalances.${u}`] || 0) - agg.memberBalances[u]) * 100), 0))
  // 手動新增同樣參數得到相同帳目
  const manual = applyExchangeRate({ totalAmount: 9000, splits: computeSplits({ splitType: 'equal', totalAmount: 9000, effectiveUids: members, allMemberEntries: members.map((u) => [u]), shares: {}, percentages: {}, customAmounts: {} }), payments: { a: 9000 }, currency: 'TWD', baseCurrency: 'TWD', exchangeRate: 1 })
  assert.deepEqual(entries[0].data.splits, manual.baseSplits)
})

test('scheduleOf：endMode 決定結束條件', () => {
  assert.deepEqual(scheduleOf(rent() as never), { frequency: 'monthly', startDate: '2026-09-05', dayOfMonth: 5 })
  assert.equal(scheduleOf(rent({ endMode: 'count', endCount: 3, endDate: '2027-01-01' }) as never).endDate, undefined)
})

test('isRecurringEntry：看 source.type', async () => {
  const { isRecurringEntry } = await import('../../../src/utils/groupRecurring.ts')
  assert.equal(isRecurringEntry({ source: { type: 'recurring', ruleId: 'r1' } as never }), true)
  assert.equal(isRecurringEntry({ source: { type: 'other' } }), false)
  assert.equal(isRecurringEntry({}), false)
  assert.equal(isRecurringEntry(null), false)
})
