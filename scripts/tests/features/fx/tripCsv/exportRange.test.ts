import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveRange, inRange, rangeLabel, RANGE_KEYS } from '../../../../../src/features/fx/tripCsv/exportRange.ts'
import { loose } from '../../../helpers/loose.ts'

const r = (key: string, today: string, period?: string, extra?: Record<string, unknown>) => resolveRange({ key, today, period: period as never, ...extra })

test('全部：不限範圍', () => assert.deepEqual(r('all', '2026-12-10'), { ok: true, range: null }))

test('本月、上個月：月開始日 1 就是日曆月（含月底、二月）', () => {
  assert.deepEqual(loose(r('thisMonth', '2026-12-10')).range, { start: '2026-12-01', end: '2026-12-31' })
  assert.deepEqual(loose(r('lastMonth', '2026-12-10')).range, { start: '2026-11-01', end: '2026-11-30' })
  assert.deepEqual(loose(r('lastMonth', '2026-03-31')).range, { start: '2026-02-01', end: '2026-02-28' })
})

test('本月、上個月：依帳本的月開始日（今天在起始日前後）', () => {
  const p = { monthStartDay: 15 }
  assert.deepEqual(loose(r('thisMonth', '2026-12-10', p as never)).range, { start: '2026-11-15', end: '2026-12-14' })
  assert.deepEqual(loose(r('thisMonth', '2026-12-15', p as never)).range, { start: '2026-12-15', end: '2027-01-14' })
  assert.deepEqual(loose(r('lastMonth', '2026-12-10', p as never)).range, { start: '2026-10-15', end: '2026-11-14' })
})

test('跨年：一月的上個月是去年十二月；月開始日 15 的一月上旬', () => {
  assert.deepEqual(loose(r('lastMonth', '2026-01-10')).range, { start: '2025-12-01', end: '2025-12-31' })
  assert.deepEqual(loose(r('thisMonth', '2026-01-10', { monthStartDay: 15 } as never)).range, { start: '2025-12-15', end: '2026-01-14' })
  assert.deepEqual(loose(r('lastMonth', '2026-01-10', { monthStartDay: 15 } as never)).range, { start: '2025-11-15', end: '2025-12-14' })
})

test('月末起算（monthStartDay 0）', () => {
  assert.deepEqual(loose(r('thisMonth', '2026-11-20', { monthStartDay: 0 } as never)).range, { start: '2026-10-31', end: '2026-11-29' })
})

test('今年：日曆年與年開始月（會計年度）', () => {
  assert.deepEqual(loose(r('thisYear', '2026-12-10')).range, { start: '2026-01-01', end: '2026-12-31' })
  assert.deepEqual(loose(r('thisYear', '2026-02-01', { yearStartMonth: 4 } as never)).range, { start: '2025-04-01', end: '2026-03-31' })
  assert.deepEqual(loose(r('thisYear', '2026-05-01', { yearStartMonth: 4 } as never)).range, { start: '2026-04-01', end: '2027-03-31' })
})

test('過去 30 天：含今天共 30 天，可跨月跨年', () => {
  assert.deepEqual(loose(r('last30', '2026-12-10')).range, { start: '2026-11-11', end: '2026-12-10' })
  assert.deepEqual(loose(r('last30', '2026-01-10')).range, { start: '2025-12-12', end: '2026-01-10' })
  assert.deepEqual(loose(r('last30', '2026-03-01')).range, { start: '2026-01-31', end: '2026-03-01' })
  const { start, end } = loose(r('last30', '2026-12-10')).range!
  assert.equal((Date.parse(end) - Date.parse(start)) / 86400000 + 1, 30)
})

test('自訂：兩個日期都要有效、起始不晚於結束；同一天可以', () => {
  assert.deepEqual(loose(r('custom', '2026-12-10', {} as never, { from: '2026-01-01', to: '2026-02-01' })).range, { start: '2026-01-01', end: '2026-02-01' })
  assert.deepEqual(loose(r('custom', '2026-12-10', {} as never, { from: '2026-05-05', to: '2026-05-05' })).range, { start: '2026-05-05', end: '2026-05-05' })
  assert.deepEqual(r('custom', '2026-12-10', {} as never, { from: '2026-02-01', to: '2026-01-01' }), { ok: false, reason: 'range' })
  assert.deepEqual(r('custom', '2026-12-10', {} as never, { from: '', to: '2026-01-01' }), { ok: false, reason: 'date' })
  assert.deepEqual(r('custom', '2026-12-10', {} as never, { from: '2026-02-30', to: '2026-03-01' }), { ok: false, reason: 'date' })
  assert.deepEqual(r('nope', '2026-12-10'), { ok: false, reason: 'range' })
})

test('inRange 含頭含尾、rangeLabel 檔名文字、RANGE_KEYS', () => {
  const range = { start: '2026-11-01', end: '2026-11-30' }
  assert.equal(inRange({ date: '2026-11-01' }, range), true)
  assert.equal(inRange({ date: '2026-11-30' }, range), true)
  assert.equal(inRange({ date: '2026-12-01' }, range), false)
  assert.equal(inRange({ date: '1999-01-01' }, null), true)
  assert.equal(rangeLabel(range), '20261101-20261130')
  assert.equal(rangeLabel(null), '')
  assert.equal(RANGE_KEYS.length, 6)
})
