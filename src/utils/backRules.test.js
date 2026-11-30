import { test } from 'node:test'
import assert from 'node:assert/strict'
import { backTarget } from './backRules.js'

test('返回規則：功能區根頁要詢問是否離開', () => {
  for (const p of ['/home', '/split', '/ledger', '/savings', '/fx', '/fx/', '/ledger/']) assert.deepEqual(backTarget(p), { type: 'exit' }, p)
})

test('返回規則：匯率子頁回上一層', () => {
  for (const p of ['/fx/trips', '/fx/settings', '/fx/currencies']) assert.deepEqual(backTarget(p), { type: 'to', path: '/fx' }, p)
  for (const p of ['/fx/trips/abc123', '/fx/trash']) assert.deepEqual(backTarget(p), { type: 'to', path: '/fx/trips' }, p)
})

test('返回規則：沒有規則的頁面回 null（用系統預設）', () => {
  for (const p of ['/', '/group/g1', '/ledger/stats', '/savings/new', '/settings', '/create', '/fx/unknown/x']) assert.equal(backTarget(p), null, p)
})
