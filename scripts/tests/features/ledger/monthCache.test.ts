import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { MONTH_CACHE_MS, monthCacheKey, getCachedMonth, setCachedMonth, invalidateMonthCache, clearMonthCache } from '../../../../src/features/ledger/monthCache.ts'

beforeEach(() => clearMonthCache())

test('快取：存進去讀得到，沒存過或過期讀不到', () => {
  const key = monthCacheKey('u1', 'l1', 1, '2026-11')
  assert.equal(getCachedMonth(key, 0), null)
  setCachedMonth(key, [{ id: 'a' } as never], 1000)
  assert.deepEqual(getCachedMonth(key, 1000 + MONTH_CACHE_MS - 1), [{ id: 'a' }])
  assert.equal(getCachedMonth(key, 1000 + MONTH_CACHE_MS), null) // 過期就丟掉
})

test('快取：失效只清這個帳本，別的帳本與別的使用者不受影響', () => {
  const a = monthCacheKey('u1', 'l1', 1, '2026-11')
  const a2 = monthCacheKey('u1', 'l1', 5, '2026-10') // 同帳本、不同月起始日
  const b = monthCacheKey('u1', 'l2', 1, '2026-11')
  const c = monthCacheKey('u2', 'l1', 1, '2026-11')
  for (const k of [a, a2, b, c]) setCachedMonth(k, [], 0)
  invalidateMonthCache('u1', 'l1')
  assert.equal(getCachedMonth(a, 0), null)
  assert.equal(getCachedMonth(a2, 0), null)
  assert.deepEqual(getCachedMonth(b, 0), [])
  assert.deepEqual(getCachedMonth(c, 0), [])
})

test('快取：帳本 id 開頭相同也不會被誤清（l1 與 l10）', () => {
  const k10 = monthCacheKey('u1', 'l10', 1, '2026-11')
  setCachedMonth(k10, [], 0)
  invalidateMonthCache('u1', 'l1')
  assert.deepEqual(getCachedMonth(k10, 0), [])
})
