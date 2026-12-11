import { test } from 'node:test'
import assert from 'node:assert/strict'
import { backTarget } from '../../../src/utils/backRules.ts'

test('返回規則：功能區根頁要詢問是否離開', () => {
  for (const p of ['/home', '/split', '/ledger', '/savings', '/fx', '/fx/', '/ledger/']) assert.deepEqual(backTarget(p), { type: 'exit' }, p)
})

test('返回規則：匯率子頁回上一層', () => {
  for (const p of ['/fx/trips', '/fx/settings', '/fx/currencies']) assert.deepEqual(backTarget(p), { type: 'to', path: '/fx' }, p)
  for (const p of ['/fx/trips/abc123', '/fx/trash']) assert.deepEqual(backTarget(p), { type: 'to', path: '/fx/trips' }, p)
})

test('返回規則：記帳的分頁回帳本，設定的內頁回設定', () => {
  for (const p of ['/ledger/stats', '/ledger/accounts', '/ledger/settings']) assert.deepEqual(backTarget(p), { type: 'to', path: '/ledger' }, p)
  assert.deepEqual(backTarget('/ledger/settings/budget'), { type: 'to', path: '/ledger/settings' })
  assert.deepEqual(backTarget('/ledger/accounts/cash'), { type: 'to', path: '/ledger/accounts' })
})

test('返回規則：目標明細回目標列表', () => {
  assert.deepEqual(backTarget('/savings/g1'), { type: 'to', path: '/savings' })
})

test('返回規則：收款與付款方式頁回分帳', () => {
  for (const p of ['/payment-methods', '/spend-methods']) assert.deepEqual(backTarget(p), { type: 'to', path: '/split' }, p)
})

test('返回規則：沒有規則的頁面回 null（用系統預設）', () => {
  for (const p of ['/', '/group/g1', '/settings', '/create', '/fx/unknown/x']) assert.equal(backTarget(p), null, p)
})
