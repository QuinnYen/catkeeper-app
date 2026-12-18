import test from 'node:test'
import assert from 'node:assert/strict'
import { OUTBOX_KEY, readOutbox, addToOutbox, removeFromOutbox, findRejected } from '../../../../src/features/ledger/outbox.ts'
import { commitBatch } from '../../../../src/features/ledger/writeSync.ts'
import type { WriteBatch } from 'firebase/firestore'

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } }

test('待送出紀錄：新增、移除、壞資料當作空', () => {
  const s = mem()
  assert.deepEqual(readOutbox(s), [])
  addToOutbox(s, { id: 'a', at: 1, checks: [{ path: 'x/1', op: 'create' }] })
  addToOutbox(s, { id: 'b', at: 2, checks: [] })
  assert.deepEqual(readOutbox(s).map((e) => e.id), ['a', 'b'])
  removeFromOutbox(s, 'a')
  assert.deepEqual(readOutbox(s).map((e) => e.id), ['b'])
  s.setItem(OUTBOX_KEY, '{壞掉')
  assert.deepEqual(readOutbox(s), [])
})

test('找出被拒絕的寫入：新增的文件不在、刪除的文件還在；查不到的略過', async () => {
  const server = new Set(['tx/ok', 'tx/stillThere'])
  const exists = async (p: string) => { if (p === 'tx/boom') throw new Error('net'); return server.has(p) }
  const entries = [
    { id: '1', at: 1, checks: [{ path: 'tx/ok', op: 'create' as const }] },
    { id: '2', at: 2, checks: [{ path: 'tx/missing', op: 'create' as const }] },
    { id: '3', at: 3, checks: [{ path: 'tx/stillThere', op: 'delete' as const }] },
    { id: '4', at: 4, checks: [{ path: 'tx/gone', op: 'delete' as const }] },
    { id: '5', at: 5, checks: [{ path: 'tx/boom', op: 'create' as const }] },
  ]
  assert.deepEqual((await findRejected(entries, exists)).map((e) => e.id), ['2', '3'])
})

test('commitBatch 離線：記進待送出紀錄，確認後移除', async () => {
  const store = mem()
  ;(globalThis as { localStorage?: unknown }).localStorage = store
  try {
    let resolve!: () => void
    const p = new Promise<void>((r) => { resolve = r })
    await commitBatch({ commit: () => p } as unknown as WriteBatch, [{ path: 'a/b', op: 'create' }], () => false)
    assert.equal(readOutbox(store).length, 1)
    resolve()
    await new Promise((r) => setTimeout(r, 0))
    assert.equal(readOutbox(store).length, 0)
  } finally { delete (globalThis as { localStorage?: unknown }).localStorage }
})
