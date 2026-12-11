import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canExportCsv, csvAccessStatus } from '../../../src/utils/planAccess.ts'

test('canExportCsv：paid、vip、admin 可以；free 與不認得的值不行', () => {
  for (const r of ['paid', 'vip', 'admin']) assert.equal(canExportCsv(r), true, r)
  for (const r of ['free', undefined, null, '', 'root']) assert.equal(canExportCsv(r), false, String(r))
})

test('csvAccessStatus：載入中一律 loading；載入後依方案分 unlocked 與 locked', () => {
  assert.equal(csvAccessStatus('free', false), 'loading')
  assert.equal(csvAccessStatus('paid', false), 'loading')
  for (const r of ['paid', 'vip', 'admin']) assert.equal(csvAccessStatus(r, true), 'unlocked', r)
  for (const r of ['free', undefined, 'root']) assert.equal(csvAccessStatus(r, true), 'locked', String(r))
})
