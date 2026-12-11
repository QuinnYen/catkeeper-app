import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RATE_FRESH_MS, RATE_STORE_PREFIX, isFresh, loadRateTable, pickRates, readStoredRates, writeStoredRates } from '../../../src/config/rateStore.ts'

const memStorage = (init: Record<string, string> = {}) => {
  const data: Record<string, string> = { ...init }
  return { getItem: (k: string) => (k in data ? data[k] : null), setItem: (k: string, v: unknown) => { data[k] = String(v) }, data }
}
const T0 = 1_800_000_000_000
const table = { USD: 1, TWD: 32.1, JPY: 156.2 }
const okFetch = (rates = table) => { const f = async () => { f.calls++; return { rates } }; f.calls = 0; return f }
const failFetch = async () => { throw new Error('offline') }

test('writeStoredRates／readStoredRates：寫入後讀得回來', () => {
  const s = memStorage()
  writeStoredRates(s, 'USD', table, T0)
  assert.deepEqual(readStoredRates(s, 'USD'), { rates: table, fetchedAt: T0 })
  assert.equal(readStoredRates(s, 'JPY'), null)
})

test('readStoredRates：壞資料當沒有（非 JSON、缺欄位、匯率不是正數）', () => {
  assert.equal(readStoredRates(memStorage({ [RATE_STORE_PREFIX + 'USD']: '{oops' }), 'USD'), null)
  assert.equal(readStoredRates(memStorage({ [RATE_STORE_PREFIX + 'USD']: JSON.stringify({ rates: table }) }), 'USD'), null)
  assert.equal(readStoredRates(memStorage({ [RATE_STORE_PREFIX + 'USD']: JSON.stringify({ at: T0, rates: { TWD: -1, JPY: 'x' } }) }), 'USD'), null)
  // 部分壞：只留正常的幣別
  const mixed = memStorage({ [RATE_STORE_PREFIX + 'USD']: JSON.stringify({ at: T0, rates: { TWD: 32, JPY: 0 } }) })
  assert.deepEqual(readStoredRates(mixed, 'USD')!.rates, { TWD: 32 })
})

test('writeStoredRates：storage 丟出錯誤（容量滿）不往外丟', () => {
  assert.doesNotThrow(() => writeStoredRates({ setItem: () => { throw new Error('quota') } } as never, 'USD', table, T0))
})

test('isFresh：新鮮期內為真，超過、沒有資料、時間在未來都是假', () => {
  const e = { fetchedAt: T0 }
  assert.equal(isFresh(e as never, T0 + RATE_FRESH_MS - 1), true)
  assert.equal(isFresh(e as never, T0 + RATE_FRESH_MS), false)
  assert.equal(isFresh(null, T0), false)
  assert.equal(isFresh(e as never, T0 - 1), false)
})

test('loadRateTable：本機的表還新鮮就不連網', async () => {
  const s = memStorage(); writeStoredRates(s, 'USD', table, T0)
  const f = okFetch({ TWD: 1 } as never)
  const got = await loadRateTable('USD', { storage: s, fetchJson: f, now: T0 + 1000 })
  assert.deepEqual(got, { rates: table, fetchedAt: T0, stale: false })
  assert.equal(f.calls, 0)
})

test('loadRateTable：沒有或過期就連網並存起來', async () => {
  const s = memStorage(); writeStoredRates(s, 'USD', { TWD: 30 }, T0)
  const f = okFetch()
  const got = await loadRateTable('USD', { storage: s, fetchJson: f, now: T0 + RATE_FRESH_MS + 5 })
  assert.deepEqual(got, { rates: table, fetchedAt: T0 + RATE_FRESH_MS + 5, stale: false })
  assert.equal(f.calls, 1)
  assert.deepEqual(readStoredRates(s, 'USD')!.rates, table)
})

test('loadRateTable：連不上時退回舊表並標示 stale；連舊表都沒有才丟錯誤', async () => {
  const s = memStorage(); writeStoredRates(s, 'USD', table, T0)
  const got = await loadRateTable('USD', { storage: s, fetchJson: failFetch, now: T0 + 5 * RATE_FRESH_MS })
  assert.deepEqual(got, { rates: table, fetchedAt: T0, stale: true })
  await assert.rejects(loadRateTable('USD', { storage: memStorage(), fetchJson: failFetch, now: T0 }), /offline/)
})

test('loadRateTable：API 回傳沒有匯率也算失敗（不會把空表存起來）', async () => {
  const s = memStorage()
  await assert.rejects(loadRateTable('USD', { storage: s, fetchJson: async () => ({ result: 'error' }) as never, now: T0 }), /exchange rate/)
  assert.equal(readStoredRates(s, 'USD'), null)
})

test('loadRateTable：沒有 storage（隱私模式取不到）照樣可用', async () => {
  const got = await loadRateTable('USD', { storage: null, fetchJson: okFetch(), now: T0 })
  assert.deepEqual(got.rates, table)
})

test('pickRates：只挑需要的幣別、固定含 USD、缺的標記 missing', () => {
  assert.deepEqual(pickRates(table, ['TWD', 'USD', 'TWD']), { rates: { USD: 1, TWD: 32.1 }, missing: false })
  assert.deepEqual(pickRates(table, ['TWD', 'XXX', '']), { rates: { USD: 1, TWD: 32.1 }, missing: true })
  assert.deepEqual(pickRates(null, ['JPY']), { rates: { USD: 1 }, missing: true })
})
