import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SYNC_INTERVAL_MS, shouldSyncGroup, readLastSync, writeLastSync, markGroupChanged } from '../../../../src/features/ledger/syncInterval.ts'

const fakeStorage = () => {
  const m = new Map()
  return { getItem: (k: string) => (m.has(k) ? m.get(k) : null), setItem: (k: string, v: unknown) => m.set(k, String(v)), removeItem: (k: string) => m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size } }
}

test('shouldSyncGroup：間隔內不同步，超過間隔、沒記錄、時鐘倒退、強制都要同步', () => {
  const now = 1_000_000_000_000
  assert.equal(SYNC_INTERVAL_MS, 10 * 60 * 1000)
  assert.equal(shouldSyncGroup({ lastAt: now - 1000, now }), false)
  assert.equal(shouldSyncGroup({ lastAt: now - SYNC_INTERVAL_MS + 1, now }), false)
  assert.equal(shouldSyncGroup({ lastAt: now - SYNC_INTERVAL_MS, now }), true)
  assert.equal(shouldSyncGroup({ lastAt: null, now }), true)
  assert.equal(shouldSyncGroup({ lastAt: undefined, now }), true)
  assert.equal(shouldSyncGroup({ lastAt: now + 5000, now }), true) // 時鐘被調回：不信任
  assert.equal(shouldSyncGroup({ lastAt: now - 1000, now, force: true }), true)
})

test('讀寫紀錄：寫入後讀得到；沒寫過、壞資料、儲存空間壞掉都回 null 或不拋錯', () => {
  const s = fakeStorage()
  assert.equal(readLastSync(s, 'u1', 'l1', 'g1'), null)
  writeLastSync(s, 'u1', 'l1', 'g1', 123456)
  assert.equal(readLastSync(s, 'u1', 'l1', 'g1'), 123456)
  s.setItem('catsplit-group-sync/u1/l1/g2', 'abc')
  assert.equal(readLastSync(s, 'u1', 'l1', 'g2'), null)
  const broken = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } }
  assert.equal(readLastSync(broken as never, 'u1', 'l1', 'g1'), null)
  assert.doesNotThrow(() => writeLastSync(broken as never, 'u1', 'l1', 'g1', 1))
})

test('markGroupChanged：清掉這個群組所有使用者與帳本的紀錄，不動別的群組與別的 key', () => {
  const s = fakeStorage()
  writeLastSync(s, 'u1', 'l1', 'g1', 1)
  writeLastSync(s, 'u1', 'l2', 'g1', 2)
  writeLastSync(s, 'u2', 'l1', 'g1', 3)
  writeLastSync(s, 'u1', 'l1', 'g10', 4) // id 開頭相同的別的群組
  writeLastSync(s, 'u1', 'l1', 'xg1', 5) // id 結尾相同但不是同一個群組
  s.setItem('other-key/g1', 'keep')
  markGroupChanged(s as never, 'g1')
  assert.equal(readLastSync(s, 'u1', 'l1', 'g1'), null)
  assert.equal(readLastSync(s, 'u1', 'l2', 'g1'), null)
  assert.equal(readLastSync(s, 'u2', 'l1', 'g1'), null)
  assert.equal(readLastSync(s, 'u1', 'l1', 'g10'), 4)
  assert.equal(readLastSync(s, 'u1', 'l1', 'xg1'), 5)
  assert.equal(s.getItem('other-key/g1'), 'keep')
})
