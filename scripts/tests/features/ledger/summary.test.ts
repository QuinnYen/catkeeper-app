import { test } from 'node:test'
import assert from 'node:assert/strict'
import { monthGrid, monthDateBounds, summarizeEntries, datesWithEntries, entriesOfDate, sumByCategory, isCounted, lastMonths, trendByMonth, groupByMonth, hiddenTripIds, excludedTripIds, tripMode, isPersonalTx, groupKey } from '../../../../src/features/ledger/summary.ts'
import { loose } from '../../helpers/loose.ts'

const tx = (o: Record<string, unknown> = {}) => ({ type: 'expense', baseAmount: 100, date: '2026-11-24', category: 'food', ...o })

test('monthDateBounds：該月第一天到下個月第一天（含跨年）', () => {
  assert.deepEqual(monthDateBounds('2026-11'), { start: '2026-11-01', end: '2026-12-01' })
  assert.deepEqual(monthDateBounds('2026-12'), { start: '2026-12-01', end: '2027-01-01' })
  assert.deepEqual(monthDateBounds('2026-02'), { start: '2026-02-01', end: '2026-03-01' })
})

test('日期字串比較就能篩月份', () => {
  const { start, end } = monthDateBounds('2026-11')
  const inMonth = (d: string) => d >= start && d < end
  assert.equal(inMonth('2026-11-01'), true)
  assert.equal(inMonth('2026-11-30'), true)
  assert.equal(inMonth('2026-12-01'), false)
  assert.equal(inMonth('2026-10-31'), false)
})

test('summarizeEntries：支出、收入、結餘；轉帳不計', () => {
  const list = [tx({ baseAmount: 980 }), tx({ baseAmount: 14500 }), tx({ type: 'income', baseAmount: 800 }), tx({ type: 'transfer', baseAmount: undefined })]
  assert.deepEqual(summarizeEntries(list as never), { expense: 15480, income: 800, balance: -14680 })
  assert.deepEqual(summarizeEntries([]), { expense: 0, income: 0, balance: 0 })
})

test('summarizeEntries：小數不累積誤差', () => {
  assert.deepEqual(summarizeEntries([tx({ baseAmount: 0.1 }) as never, tx({ baseAmount: 0.2 }) as never]), { expense: 0.3, income: 0, balance: -0.3 })
})

test('isCounted：只有收入與支出計入收支', () => {
  assert.equal(isCounted(tx() as never), true)
  assert.equal(isCounted(tx({ type: 'income' }) as never), true)
  assert.equal(isCounted(tx({ type: 'transfer' }) as never), false)
})

test('datesWithEntries：月曆標點含轉帳', () => {
  const dates = datesWithEntries([tx({ date: '2026-11-03' }), tx({ type: 'transfer', date: '2026-11-05' }), tx({ date: '2026-11-03' })])
  assert.deepEqual([...dates].sort(), ['2026-11-03', '2026-11-05'])
})

test('entriesOfDate：當日明細與小計，保持傳入順序', () => {
  const list = [tx({ date: '2026-11-24', baseAmount: 180, title: 'a' }), tx({ date: '2026-11-23', baseAmount: 5 }), tx({ date: '2026-11-24', type: 'income', baseAmount: 50, title: 'b' })]
  const r = entriesOfDate(list as never, '2026-11-24')
  assert.deepEqual(r.items.map((t) => (t as unknown as { title?: string }).title), ['a', 'b'])
  assert.equal(r.expense, 180)
  assert.equal(r.income, 50)
  assert.equal(entriesOfDate(list as never, '2026-11-01').items.length, 0)
})

test('sumByCategory：由大到小、占比加總為 1，沒有分類歸其他', () => {
  const list = [tx({ category: 'food', baseAmount: 300 }), tx({ category: 'transport', baseAmount: 100 }), tx({ category: 'food', baseAmount: 100 }), tx({ category: '', baseAmount: 100 }), tx({ type: 'income', category: 'salary', baseAmount: 9999 })]
  const r = sumByCategory(list as never)
  assert.deepEqual(r.map((x) => [x.category, x.total]), [['food', 400], ['transport', 100], ['other', 100]])
  assert.ok(Math.abs(r.reduce((s, x) => s + x.ratio, 0) - 1) < 1e-12)
  assert.equal(r[0].ratio, 400 / 600)
})

test('sumByCategory：可算收入、沒有資料回空陣列', () => {
  assert.deepEqual(sumByCategory([tx({ type: 'income', category: 'salary', baseAmount: 42000 }) as never], 'income').map((x) => x.category), ['salary'])
  assert.deepEqual(sumByCategory([]), [])
})

test('monthGrid：月初前的空格數與每一天', () => {
  const nov = monthGrid('2026-11') // 2026-11-01 是週日
  assert.equal(nov.leading, 0)
  assert.equal(nov.dates.length, 30)
  assert.equal(nov.dates[0], '2026-11-01')
  assert.equal(nov.dates[29], '2026-11-30')
  const jan = monthGrid('2026-01') // 2026-01-01 是週四
  assert.equal(jan.leading, 4)
  assert.equal(jan.dates.length, 31)
  assert.equal(monthGrid('2024-02').dates.length, 29) // 閏年
  assert.equal(monthGrid('2026-02').dates.length, 28)
})

test('lastMonths：往前 n 個月（含），跨年由舊到新', () => {
  assert.deepEqual(lastMonths('2026-02', 4), ['2025-11', '2025-12', '2026-01', '2026-02'])
  assert.deepEqual(lastMonths('2026-11', 1), ['2026-11'])
})

test('trendByMonth：每月支出與收入，轉帳不計，沒載入的月份是 0', () => {
  const r = trendByMonth({
    '2026-10': [tx({ baseAmount: 300 }) as never, tx({ type: 'income', baseAmount: 1000 }) as never, tx({ type: 'transfer', baseAmount: 999 }) as never],
  }, ['2026-09', '2026-10'])
  assert.deepEqual(r, [
    { key: '2026-09', expense: 0, income: 0, balance: 0 },
    { key: '2026-10', expense: 300, income: 1000, balance: 700 },
  ])
})

test('monthDateBounds：帶起始日時是期間範圍', () => {
  assert.deepEqual(monthDateBounds('2026-11', 5), { start: '2026-11-05', end: '2026-12-05' })
  assert.deepEqual(monthDateBounds('2026-12', 0), { start: '2026-12-31', end: '2027-01-31' })
})

test('monthGrid：期間跨月的連續日期，依週開始日補空格', () => {
  const g = monthGrid('2026-11', 5) // 11/5（週四）到 12/4
  assert.equal(g.dates[0], '2026-11-05')
  assert.equal(g.dates.at(-1), '2026-12-04')
  assert.equal(g.dates.length, 30)
  assert.equal(g.leading, 4) // 週日開頭：週四前補 4 格
  assert.equal(monthGrid('2026-11', 5, 1).leading, 3) // 週一開頭
  assert.equal(monthGrid('2026-11', 5, 6).leading, 5) // 週六開頭
  assert.equal(monthGrid('2026-11').leading, 0) // 預設與原行為一致：11/1 是週日
  assert.equal(monthGrid('2026-11', 1, 1).leading, 6)
})

test('期間內的帳目歸屬：按起始日分月加總', () => {
  const txs = [
    { type: 'expense', baseAmount: 100, date: '2026-11-04' },
    { type: 'expense', baseAmount: 200, date: '2026-11-05' },
    { type: 'expense', baseAmount: 300, date: '2026-12-04' },
    { type: 'expense', baseAmount: 400, date: '2026-12-05' },
  ]
  const { start, end } = monthDateBounds('2026-11', 5)
  const inPeriod = txs.filter((t) => t.date >= start && t.date < end)
  assert.equal(summarizeEntries(inPeriod as never).expense, 500)
})

test('groupByMonth：依月期間分組', () => {
  const txs = [{ date: '2026-11-04', id: 'a' }, { date: '2026-11-05', id: 'b' }, { date: '2026-12-04', id: 'c' }]
  const g1 = groupByMonth(txs)
  assert.deepEqual(Object.keys(g1), ['2026-11', '2026-12'])
  const g5 = groupByMonth(txs, 5)
  assert.deepEqual(Object.fromEntries(Object.entries(g5).map(([k, v]) => [k, v.map((x) => x.id)])), { '2026-10': ['a'], '2026-11': ['b', 'c'] })
})

test('hiddenTripIds：沒開「計入統計」或在垃圾桶的旅程要隱藏', () => {
  const trips = [
    { id: 'a' }, // 沒有 countInStats：預設不計入
    { id: 'b', countInStats: false },
    { id: 'c', countInStats: true },
    { id: 'd', countInStats: true, deletedAt: { toMillis: () => 1 } }, // 在垃圾桶，即使開了也隱藏
  ]
  assert.deepEqual([...hiddenTripIds(trips as never)].sort(), ['a', 'b', 'd'])
  assert.equal(hiddenTripIds([]).size, 0)
})

test('isPersonalTx：沒有 tripId 一律計入；旅程在隱藏清單才排除；找不到旅程的 tripId 視為一般帳目', () => {
  const hidden = hiddenTripIds([{ id: 'a' }, { id: 'c', countInStats: true }])
  assert.equal(isPersonalTx(tx({}) as never, hidden), true)
  assert.equal(isPersonalTx(tx({ tripId: 'a' }) as never, hidden), false)
  assert.equal(isPersonalTx(tx({ tripId: 'c' }) as never, hidden), true)
  assert.equal(isPersonalTx(tx({ tripId: 'ghost' }) as never, hidden), true)
})

test('tripMode：有 statsMode 以它為準；舊旅程只看 countInStats', () => {
  assert.equal(tripMode({ statsMode: 'show' }), 'show')
  assert.equal(tripMode({ statsMode: 'count', countInStats: false }), 'count')
  assert.equal(tripMode({ countInStats: true }), 'count')
  assert.equal(tripMode({ countInStats: false }), 'hidden')
  assert.equal(tripMode({}), 'hidden')
  assert.equal(tripMode({ statsMode: 'bogus' as never }), 'hidden')
})

test('三種狀態：hidden 看不到也不計入；show 看得到但不計入；count 看得到且計入；垃圾桶一律兩者皆否', () => {
  const trips = [
    { id: 'h', statsMode: 'hidden' },
    { id: 's', statsMode: 'show' },
    { id: 'c', statsMode: 'count' },
    { id: 'old', countInStats: true },
    { id: 'trash', statsMode: 'count', deletedAt: { toMillis: () => 1 } },
  ]
  assert.deepEqual([...hiddenTripIds(trips as never)].sort(), ['h', 'trash'])
  assert.deepEqual([...excludedTripIds(trips as never)].sort(), ['h', 's', 'trash'])
  assert.equal(excludedTripIds([]).size, 0)
})

test('排除旅程帳目後，月彙總與分類占比不含它們', () => {
  const hidden = hiddenTripIds([{ id: 'a' }])
  const list = [tx({ baseAmount: 100 }), tx({ baseAmount: 5000, tripId: 'a' }), tx({ type: 'income', baseAmount: 30, tripId: 'a' })].filter((x) => isPersonalTx(x as never, hidden))
  assert.deepEqual(summarizeEntries(list as never), { expense: 100, income: 0, balance: -100 })
  assert.deepEqual(sumByCategory(list as never).map((c) => c.total), [100])
})

test('綁定群組：群組同步來的帳目跟著旅程的狀態走；垃圾桶中的旅程不算綁定', () => {
  const trips = [
    { id: 'h', statsMode: 'hidden', groupId: 'gh' },
    { id: 's', statsMode: 'show', groupId: 'gs' },
    { id: 'c', statsMode: 'count', groupId: 'gc' },
    { id: 'trash', statsMode: 'hidden', groupId: 'gt', deletedAt: { toMillis: () => 1 } },
  ]
  const hidden = hiddenTripIds(trips as never)
  const excluded = excludedTripIds(trips as never)
  assert.ok(hidden.has(groupKey('gh')) && !hidden.has(groupKey('gs')) && !hidden.has(groupKey('gc')) && !hidden.has(groupKey('gt')))
  assert.ok(excluded.has(groupKey('gh')) && excluded.has(groupKey('gs')) && !excluded.has(groupKey('gc')) && !excluded.has(groupKey('gt')))
  const fromGroup = (groupId: string) => tx({ source: { type: 'group', groupId } })
  assert.equal(isPersonalTx(fromGroup('gh') as never, hidden), false)
  assert.equal(isPersonalTx(fromGroup('gs') as never, hidden), true)
  assert.equal(isPersonalTx(fromGroup('gs') as never, excluded), false)
  assert.equal(isPersonalTx(fromGroup('gc') as never, excluded), true)
  assert.equal(isPersonalTx(fromGroup('gt') as never, hidden), true) // 旅程在垃圾桶，群組帳目回到一般狀態
  assert.equal(isPersonalTx(fromGroup('other') as never, excluded), true) // 沒綁旅程的群組照舊
  assert.equal(isPersonalTx(tx({ source: { type: 'recurring' } }) as never, excluded), true)
})
