import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ROLES, normalizeRole, higherRole, hasUnlimitedScan, hasCsvExport, getRole } from './plan.ts'
import type { Firestore } from 'firebase-admin/firestore'

test('normalizeRole：認得的原樣回傳，其他一律 free', () => {
  for (const r of ROLES) assert.equal(normalizeRole(r), r)
  for (const bad of [undefined, null, '', 'root', 'ADMIN', 'toString', '__proto__']) assert.equal(normalizeRole(bad), 'free')
})

test('higherRole：取較高的；不認得的視為 free', () => {
  assert.equal(higherRole('free', 'paid'), 'paid')
  assert.equal(higherRole('vip', 'paid'), 'vip')
  assert.equal(higherRole('admin', 'vip'), 'admin')
  assert.equal(higherRole('free', undefined), 'free')
  assert.equal(higherRole('bogus', 'paid'), 'paid')
})

test('hasUnlimitedScan：vip 與 admin 才不限次數', () => {
  assert.equal(hasUnlimitedScan('admin'), true)
  assert.equal(hasUnlimitedScan('vip'), true)
  assert.equal(hasUnlimitedScan('paid'), false)
  assert.equal(hasUnlimitedScan('free'), false)
  assert.equal(hasUnlimitedScan(undefined), false)
})

test('hasCsvExport：paid 以上可以，free 與不認得的值不行', () => {
  for (const r of ['admin', 'vip', 'paid']) assert.equal(hasCsvExport(r), true, r)
  for (const r of ['free', undefined, 'root']) assert.equal(hasCsvExport(r), false, String(r))
})

const fakeDb = (impl: () => Promise<unknown>) => ({ doc: () => ({ get: impl }) }) as unknown as Firestore

test('getRole：有文件回傳 role，沒文件或值不認得是 free，讀取出錯也是 free', async () => {
  assert.equal(await getRole(fakeDb(async () => ({ exists: true, data: () => ({ role: 'vip' }) })), 'u1'), 'vip')
  assert.equal(await getRole(fakeDb(async () => ({ exists: false })), 'u1'), 'free')
  assert.equal(await getRole(fakeDb(async () => ({ exists: true, data: () => ({ role: 'god' }) })), 'u1'), 'free')
  const orig = console.error
  console.error = () => {}
  try {
    assert.equal(await getRole(fakeDb(async () => { throw new Error('boom') }), 'u1'), 'free')
  } finally {
    console.error = orig
  }
})
