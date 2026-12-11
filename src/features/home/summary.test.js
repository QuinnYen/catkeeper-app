import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitCounts, todayTotals, featuredGoal, goalProgress, tripRate, lastCalcRate, currentTrip } from './summary.js'

const g = (o) => ({ baseCurrency: 'TWD', memberBalances: {}, ...o })
const me = () => 'me'

test('splitCounts：待收、待付、總數；封存不算', () => {
  const groups = [
    g({ memberBalances: { me: 100 } }),
    g({ memberBalances: { me: -50 } }),
    g({ memberBalances: { me: 0 } }),
    g({ memberBalances: { me: 500 }, archived: true }),
    g({ memberBalances: { me: 30 } }),
  ]
  assert.deepEqual(splitCounts(groups, me), { total: 4, receive: 2, pay: 1 })
})
test('splitCounts：餘額欄位沒有的不算；日圓尾差視為已結清；空與 null', () => {
  assert.deepEqual(splitCounts([g({})], me), { total: 1, receive: 0, pay: 0 })
  assert.deepEqual(splitCounts([g({ baseCurrency: 'JPY', memberBalances: { me: 0.4 } })], me), { total: 1, receive: 0, pay: 0 })
  assert.deepEqual(splitCounts([], me), { total: 0, receive: 0, pay: 0 })
  assert.deepEqual(splitCounts(null, me), { total: 0, receive: 0, pay: 0 })
})
test('splitCounts：訪客每個群組用自己的名字 id', () => {
  const groups = [g({ id: 'a', memberBalances: { x1: 10 } }), g({ id: 'b', memberBalances: { y2: -10 } })]
  const ids = { a: 'x1', b: 'y2' }
  assert.deepEqual(splitCounts(groups, (grp) => ids[grp.id]), { total: 2, receive: 1, pay: 1 })
})

const tx = (o) => ({ type: 'expense', baseAmount: 100, ...o })
test('todayTotals：支出收入分開加，轉帳不計', () => {
  const r = todayTotals([tx({}), tx({ baseAmount: 50.5 }), tx({ type: 'income', baseAmount: 300 }), tx({ type: 'transfer', baseAmount: 999 })], new Set())
  assert.equal(r.expense, 150.5)
  assert.equal(r.income, 300)
})
test('todayTotals：看不到的旅程帳目被濾掉；沒有帳目是 0', () => {
  const hidden = new Set(['t1'])
  assert.equal(todayTotals([tx({ tripId: 't1' }), tx({ tripId: 't2' })], hidden).expense, 100)
  assert.deepEqual(todayTotals([], hidden), { expense: 0, income: 0, count: 0 })
  assert.deepEqual(todayTotals(null, hidden), { expense: 0, income: 0, count: 0 })
})

const ts = (ms) => ({ toMillis: () => ms })
test('featuredGoal：最新建立的；剛寫入（createdAt 空）排最前；沒有回 null', () => {
  assert.equal(featuredGoal([]), null)
  assert.equal(featuredGoal(null), null)
  assert.equal(featuredGoal([{ id: 'a', createdAt: ts(1) }, { id: 'b', createdAt: ts(5) }]).id, 'b')
  assert.equal(featuredGoal([{ id: 'a', createdAt: ts(9) }, { id: 'b', createdAt: null }]).id, 'b')
})
test('goalProgress：存提款加總、百分比、達成', () => {
  const goal = { name: '買相機', currency: 'TWD', targetAmount: 30000 }
  const r = goalProgress(goal, [{ type: 'deposit', amount: 20000 }, { type: 'withdraw', amount: 1400 }])
  assert.equal(r.saved, 18600)
  assert.equal(r.percent, 62)
  assert.equal(r.achieved, false)
  assert.equal(goalProgress(goal, [{ type: 'deposit', amount: 30000 }]).achieved, true)
  assert.equal(goalProgress(goal, []).percent, 0)
})

test('tripRate／lastCalcRate：有匯率、缺匯率、列數不足', () => {
  const rates = { USD: 1, JPY: 150, TWD: 30 }
  const r = tripRate({ name: '東京', currency: 'JPY', homeCurrency: 'TWD' }, rates)
  assert.equal(r.name, '東京')
  assert.equal(r.rate, 0.2)
  assert.equal(tripRate({ name: '首爾', currency: 'KRW', homeCurrency: 'TWD' }, rates).rate, null)
  assert.equal(lastCalcRate(['TWD', 'JPY'], rates).rate, 0.2)
  assert.equal(lastCalcRate(['TWD'], rates), null)
  assert.equal(lastCalcRate(null, rates), null)
})
test('currentTrip：沒選、不存在、在垃圾桶都是 null', () => {
  const trips = [{ id: 'a' }, { id: 'b', deletedAt: 1 }]
  assert.equal(currentTrip(trips, 'a').id, 'a')
  assert.equal(currentTrip(trips, 'b'), null)
  assert.equal(currentTrip(trips, 'zzz'), null)
  assert.equal(currentTrip(trips, null), null)
  assert.equal(currentTrip(null, 'a'), null)
})
