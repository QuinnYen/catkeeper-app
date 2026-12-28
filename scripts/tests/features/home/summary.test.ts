import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitCounts, todayTotals, goalsOverview, tripRate, lastCalcRate, currentTrip } from '../../../../src/features/home/summary.ts'

const g = (o: Record<string, unknown>) => ({ baseCurrency: 'TWD', memberBalances: {}, ...o })
const me = () => 'me'

test('splitCounts：待收、待付、總數；封存不算', () => {
  const groups = [
    g({ memberBalances: { me: 100 } }),
    g({ memberBalances: { me: -50 } }),
    g({ memberBalances: { me: 0 } }),
    g({ memberBalances: { me: 500 }, archived: true }),
    g({ memberBalances: { me: 30 } }),
  ]
  assert.deepEqual(splitCounts(groups as never, me), { total: 4, receive: 2, pay: 1 })
})
test('splitCounts：餘額欄位沒有的不算；日圓尾差視為已結清；空與 null', () => {
  assert.deepEqual(splitCounts([g({}) as never], me), { total: 1, receive: 0, pay: 0 })
  assert.deepEqual(splitCounts([g({ baseCurrency: 'JPY', memberBalances: { me: 0.4 } }) as never], me), { total: 1, receive: 0, pay: 0 })
  assert.deepEqual(splitCounts([], me), { total: 0, receive: 0, pay: 0 })
  assert.deepEqual(splitCounts(null, me), { total: 0, receive: 0, pay: 0 })
})
test('splitCounts：訪客每個群組用自己的名字 id', () => {
  const groups = [g({ id: 'a', memberBalances: { x1: 10 } }), g({ id: 'b', memberBalances: { y2: -10 } })]
  const ids: Record<string, string> = { a: 'x1', b: 'y2' }
  assert.deepEqual(splitCounts(groups as never, (grp) => ids[grp.id as string]), { total: 2, receive: 1, pay: 1 })
})

const tx = (o: Record<string, unknown>) => ({ type: 'expense', baseAmount: 100, ...o })
test('todayTotals：支出收入分開加，轉帳不計', () => {
  const r = todayTotals([tx({}) as never, tx({ baseAmount: 50.5 }) as never, tx({ type: 'income', baseAmount: 300 }) as never, tx({ type: 'transfer', baseAmount: 999 }) as never], new Set())
  assert.equal(r.expense, 150.5)
  assert.equal(r.income, 300)
})
test('todayTotals：看不到的旅程帳目被濾掉；沒有帳目是 0', () => {
  const hidden = new Set(['t1'])
  assert.equal(todayTotals([tx({ tripId: 't1' }) as never, tx({ tripId: 't2' }) as never], hidden).expense, 100)
  assert.deepEqual(todayTotals([], hidden), { expense: 0, income: 0, count: 0 })
  assert.deepEqual(todayTotals(null, hidden), { expense: 0, income: 0, count: 0 })
})

const ts = (ms: number) => ({ toMillis: () => ms })
test('goalsOverview：分進行中與已達成；最接近達成取進行中百分比最高者', () => {
  assert.deepEqual(goalsOverview([]), { active: 0, achieved: 0, nearest: null })
  const g = (title: string, saved: number) => ({ title, targetAmount: 1000, saved })
  assert.deepEqual(goalsOverview([g('a', 100), g('b', 1000), g('c', 720)]), { active: 2, achieved: 1, nearest: { name: 'c', percent: 72 } })
  assert.equal(goalsOverview([g('b', 1200)]).nearest, null)
})

test('tripRate／lastCalcRate：有匯率、缺匯率、列數不足', () => {
  const rates = { USD: 1, JPY: 150, TWD: 30 }
  const r = tripRate({ name: '東京', currency: 'JPY', homeCurrency: 'TWD' }, rates)
  assert.equal(r.name, '東京')
  assert.equal(r.rate, 0.2)
  assert.equal(tripRate({ name: '首爾', currency: 'KRW', homeCurrency: 'TWD' }, rates).rate, null)
  assert.equal(lastCalcRate(['TWD', 'JPY'], rates)!.rate, 0.2)
  assert.equal(lastCalcRate(['TWD'], rates), null)
  assert.equal(lastCalcRate(null, rates), null)
})
test('currentTrip：沒選、不存在、在垃圾桶都是 null', () => {
  const trips = [{ id: 'a' }, { id: 'b', deletedAt: 1 }]
  assert.equal(currentTrip(trips as never, 'a')!.id, 'a')
  assert.equal(currentTrip(trips as never, 'b'), null)
  assert.equal(currentTrip(trips as never, 'zzz'), null)
  assert.equal(currentTrip(trips as never, null), null)
  assert.equal(currentTrip(null, 'a'), null)
})
