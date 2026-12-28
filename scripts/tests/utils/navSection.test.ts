import { test } from 'node:test'
import assert from 'node:assert/strict'
import { navSectionOf } from '../../../src/utils/navSection.ts'

test('功能切換面板高亮：各功能的根頁與子頁', () => {
  assert.equal(navSectionOf('/home'), 'home')
  assert.equal(navSectionOf('/ledger'), 'ledger')
  assert.equal(navSectionOf('/ledger/stats'), 'ledger')
  assert.equal(navSectionOf('/ledger/accounts/a1'), 'ledger')
  assert.equal(navSectionOf('/fx'), 'fx')
  assert.equal(navSectionOf('/fx/trips/t1'), 'fx')
  assert.equal(navSectionOf('/savings'), 'goals')
  assert.equal(navSectionOf('/savings/g1'), 'goals')
  for (const p of ['/split', '/create', '/payment-methods', '/spend-methods', '/group/g1', '/group/g1/add', '/group/g1/expense/e1/edit']) assert.equal(navSectionOf(p), 'split', p)
})
test('功能切換面板高亮：結尾斜線、其他頁與前綴相近的路徑', () => {
  assert.equal(navSectionOf('/ledger/'), 'ledger')
  assert.equal(navSectionOf('/home/'), 'home')
  for (const p of ['/settings', '/support', '/merge', '/admin/invites', '/', '/ledgerx', '/groups', '/fxx']) assert.equal(navSectionOf(p), null, p)
})
