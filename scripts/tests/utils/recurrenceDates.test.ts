import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scheduledDates, addDays, MAX_END_COUNT } from '../../../src/utils/recurrenceDates.ts'

const monthly = { frequency: 'monthly', startDate: '2026-01-31', dayOfMonth: 0 }

test('從 features/ledger/recurring.js 重新匯出的是同一個函式（個人記帳不受影響）', async () => {
  const mod = await import('../../../src/features/ledger/recurring.ts')
  assert.equal(mod.scheduledDates, scheduledDates)
  assert.equal(mod.addDays, addDays)
})

test('次數結束：每月月末，共 3 次', () => {
  const rule = { ...monthly, endCount: 3 }
  assert.deepEqual(scheduledDates(rule, { upTo: '2030-12-31' }), ['2026-01-31', '2026-02-28', '2026-03-31'])
})

test('次數結束：每日、每週、每年', () => {
  assert.deepEqual(scheduledDates({ frequency: 'daily', startDate: '2026-03-01', endCount: 4 }, { upTo: '2030-01-01' }), ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-04'])
  assert.deepEqual(scheduledDates({ frequency: 'weekly', startDate: '2026-03-02', endCount: 3 }, { upTo: '2030-01-01' }), ['2026-03-02', '2026-03-09', '2026-03-16'])
  assert.deepEqual(scheduledDates({ frequency: 'yearly', startDate: '2024-02-29', endCount: 3 }, { upTo: '2030-01-01' }), ['2024-02-29', '2025-02-28', '2026-02-28'])
})

test('次數為 1：只有起始日那一次', () => {
  assert.deepEqual(scheduledDates({ frequency: 'daily', startDate: '2026-03-01', endCount: 1 }, { upTo: '2030-01-01' }), ['2026-03-01'])
})

test('次數結束：上限日期還沒到時，只補到今天', () => {
  const rule = { ...monthly, endCount: 6 }
  assert.deepEqual(scheduledDates(rule, { upTo: '2026-03-15' }), ['2026-01-31', '2026-02-28'])
})

test('次數結束：已產生到某日，只剩餘下的次數；全部產生過就沒有了', () => {
  const rule = { ...monthly, endCount: 3 }
  assert.deepEqual(scheduledDates(rule, { after: '2026-02-28', upTo: '2030-12-31' }), ['2026-03-31'])
  assert.deepEqual(scheduledDates(rule, { after: '2026-03-31', upTo: '2030-12-31' }), [])
})

test('次數與結束日並存：先到者為準', () => {
  assert.deepEqual(scheduledDates({ ...monthly, endCount: 5, endDate: '2026-03-30' }, { upTo: '2030-12-31' }), ['2026-01-31', '2026-02-28'])
  assert.deepEqual(scheduledDates({ ...monthly, endCount: 2, endDate: '2030-01-01' }, { upTo: '2030-12-31' }), ['2026-01-31', '2026-02-28'])
})

test('次數結束與上限 limit 並用：照樣由早到晚截斷', () => {
  assert.deepEqual(scheduledDates({ ...monthly, endCount: 5 }, { upTo: '2030-12-31', limit: 2 }), ['2026-01-31', '2026-02-28'])
})

test('沒有次數也沒有結束日：照舊，永不結束', () => {
  assert.equal(scheduledDates({ frequency: 'daily', startDate: '2026-01-01' }, { upTo: '2026-01-10' }).length, 10)
  assert.equal(scheduledDates({ frequency: 'daily', startDate: '2026-01-01', endCount: 0 }, { upTo: '2026-01-10' }).length, 10)
})

test('次數超過內部上限時以上限計，不會跑太久', () => {
  const dates = scheduledDates({ frequency: 'daily', startDate: '2000-01-01', endCount: 1e9 }, { upTo: '9999-12-31', limit: MAX_END_COUNT + 5 })
  assert.equal(dates.length, MAX_END_COUNT)
})
