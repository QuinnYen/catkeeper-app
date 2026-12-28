import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toMonthKey, monthRange, shiftMonth, latestMonthKey, defaultMonthKey, earliestMonthKey, isMonthInRange, summarizeLoaded } from '../../../src/utils/monthRange.ts'

test('toMonthKey：月份補零', () => {
  assert.equal(toMonthKey(new Date(2026, 0, 31)), '2026-01')
  assert.equal(toMonthKey(new Date(2026, 10, 1)), '2026-11')
})

test('monthRange：[當月 1 日, 下月 1 日)，12 月會進位到隔年', () => {
  const { start, end } = monthRange('2026-12')
  assert.deepEqual([start.getFullYear(), start.getMonth(), start.getDate()], [2026, 11, 1])
  assert.deepEqual([end.getFullYear(), end.getMonth(), end.getDate()], [2027, 0, 1])
})

test('monthRange：月底最後一刻屬於當月，下月 1 日 0 點屬於下月', () => {
  const { start, end } = monthRange('2026-02')
  const lastMoment = new Date(2026, 1, 28, 23, 59, 59)
  assert.ok(lastMoment >= start && lastMoment < end)
  assert.ok(!(new Date(2026, 2, 1, 0, 0, 0) < end))
})

test('shiftMonth：跨年前後移動', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2026-11', 0), '2026-11')
})

test('latestMonthKey：取最晚的帳所在月份，沒有帳用現在', () => {
  const a = new Date(2026, 8, 15).getTime()
  const b = new Date(2026, 9, 3).getTime()
  assert.equal(latestMonthKey([a, b], 0), '2026-10')
  assert.equal(latestMonthKey([], new Date(2026, 10, 9).getTime()), '2026-11')
})

test('summarizeLoaded：贊助不算收入', () => {
  const r = summarizeLoaded(
    [{ amount: 100 }, { amount: 50 }],
    [{ amount: 30 }, { amount: 999, isSponsorship: true }],
  )
  assert.deepEqual(r, { count: 2, expenseTotal: 150, incomeTotal: 30 })
})

test('earliestMonthKey：取最早的帳所在月份，沒有帳回傳 null', () => {
  const a = new Date(2026, 8, 15).getTime()
  const b = new Date(2026, 9, 3).getTime()
  assert.equal(earliestMonthKey([b, a]), '2026-09')
  assert.equal(earliestMonthKey([]), null)
})

test('isMonthInRange：含兩端，缺漏代表不限制', () => {
  assert.equal(isMonthInRange('2026-09', '2026-09', '2026-10'), true)
  assert.equal(isMonthInRange('2026-10', '2026-09', '2026-10'), true)
  assert.equal(isMonthInRange('2026-11', '2026-09', '2026-10'), false)
  assert.equal(isMonthInRange('2025-12', '2026-09', '2026-10'), false)
  assert.equal(isMonthInRange('2020-01', undefined, undefined), true)
})

test('defaultMonthKey：預設當前月份，限制在有帳的起訖月份內', () => {
  const now = new Date(2026, 11, 28).getTime()
  assert.equal(defaultMonthKey('2026-10', '2027-03', now), '2026-12') // 未來 3 月有帳，仍停在當前月份
  assert.equal(defaultMonthKey('2026-12', '2026-12', now), '2026-12')
  assert.equal(defaultMonthKey('2025-01', '2026-06', now), '2026-06') // 舊群組停在最後有帳的月份
  assert.equal(defaultMonthKey('2027-02', '2027-03', now), '2027-02') // 帳都在未來
})
