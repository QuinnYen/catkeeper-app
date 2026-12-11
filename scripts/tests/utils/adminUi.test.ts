import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dateToExpireMs, expireMsToDate, codeStatus, adminErrorKey } from '../../../src/utils/adminUi.ts'

test('dateToExpireMs 與 expireMsToDate：當天 23:59:59，互相轉換不會差一天', () => {
  const ms = dateToExpireMs('2026-12-31')
  const d = new Date(ms as number)
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()], [2026, 11, 31, 23, 59, 59])
  assert.equal(expireMsToDate(ms), '2026-12-31')
  assert.equal(expireMsToDate(dateToExpireMs('2027-01-01')), '2027-01-01')
})

test('dateToExpireMs：空字串或格式不對回傳 null；expireMsToDate：不是數字回傳空字串', () => {
  for (const bad of ['', null, undefined, '2026/12/31', '12-31', 'abc']) assert.equal(dateToExpireMs(bad), null)
  assert.equal(expireMsToDate(null), '')
  assert.equal(expireMsToDate(undefined), '')
})

test('codeStatus：用完優先，其次過期，其餘有效', () => {
  const NOW = 1000
  assert.equal(codeStatus({ maxUses: 2, usedCount: 1, expireAtMs: NOW + 1 }, NOW), 'active')
  assert.equal(codeStatus({ maxUses: 2, usedCount: 0, expireAtMs: NOW }, NOW), 'expired')
  assert.equal(codeStatus({ maxUses: 2, usedCount: 2, expireAtMs: NOW + 1 }, NOW), 'usedUp')
  assert.equal(codeStatus({ maxUses: 2, usedCount: 2, expireAtMs: NOW - 1 }, NOW), 'usedUp')
  assert.equal(codeStatus({ maxUses: 1, expireAtMs: null as never }, NOW), 'active')
})

test('adminErrorKey：對應各種錯誤，未知代碼是 generic', () => {
  assert.equal(adminErrorKey('forbidden'), 'admin.err.forbidden')
  assert.equal(adminErrorKey('invalid_request'), 'admin.err.invalid')
  assert.equal(adminErrorKey('invalid_request', 'expire'), 'admin.err.invalid.expire')
  assert.equal(adminErrorKey('invalid_request', 'bogus'), 'admin.err.invalid')
  assert.equal(adminErrorKey('forbidden', 'expire'), 'admin.err.forbidden')
  assert.equal(adminErrorKey('max_uses_too_low'), 'admin.err.maxUsesLow')
  assert.equal(adminErrorKey('timeout'), 'admin.err.network')
  assert.equal(adminErrorKey('http_500'), 'admin.err.generic')
})
