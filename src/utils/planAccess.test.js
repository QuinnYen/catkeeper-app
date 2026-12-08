import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canExportCsv } from './planAccess.js'

test('canExportCsv：paid、vip、admin 可以；free 與不認得的值不行', () => {
  for (const r of ['paid', 'vip', 'admin']) assert.equal(canExportCsv(r), true, r)
  for (const r of ['free', undefined, null, '', 'root']) assert.equal(canExportCsv(r), false, String(r))
})
