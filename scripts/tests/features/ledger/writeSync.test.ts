import test from 'node:test'
import assert from 'node:assert/strict'
import { commitBatch, onWriteFailed } from '../../../../src/features/ledger/writeSync.ts'
import type { WriteBatch } from 'firebase/firestore'

const fakeBatch = (p: Promise<void>) => ({ commit: () => p }) as unknown as WriteBatch

test('上線：等伺服器確認，失敗會丟出錯誤', async () => {
  await assert.rejects(commitBatch(fakeBatch(Promise.reject(new Error('denied'))), [], () => true), /denied/)
})

test('離線：不等伺服器，馬上完成', async () => {
  const never = new Promise<void>(() => {})
  await commitBatch(fakeBatch(never), [], () => false)
})

test('離線送出的寫入後來被拒絕：通知訂閱者，不丟錯誤', async () => {
  let n = 0
  const off = onWriteFailed(() => { n++ })
  const origErr = console.error
  console.error = () => {}
  try {
    await commitBatch(fakeBatch(Promise.reject(new Error('denied'))), [], () => false)
    await new Promise((r) => setTimeout(r, 0))
  } finally { console.error = origErr; off() }
  assert.equal(n, 1)
})
