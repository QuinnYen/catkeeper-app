// rateLimit.ts 的 Firestore 整合測試：計數、拒絕、時間窗過了重新開始、不同 key 互不影響、並發不會超過上限。
// 需要 Firestore 模擬器，用 npm run test:merge 執行。
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { checkRateLimit } from '../rateLimit.ts'
import type { Firestore } from 'firebase-admin/firestore'

let db: Firestore
before(async () => {
  initializeApp({ projectId: 'demo-catsplit-ratelimit' })
  db = getFirestore()
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-catsplit-ratelimit/databases/(default)/documents', { method: 'DELETE' })
})

const W = 60_000

test('到上限後拒絕，時間窗過了重新開始', async () => {
  const key = 'seq'
  for (let i = 0; i < 3; i++) assert.equal((await checkRateLimit(db, { key, limit: 3, windowMs: W, now: 1000 + i })).allowed, true)
  const denied = await checkRateLimit(db, { key, limit: 3, windowMs: W, now: 2000 })
  assert.equal(denied.allowed, false)
  assert.equal(denied.retryAfterMs, 1000 + W - 2000)
  assert.equal((await checkRateLimit(db, { key, limit: 3, windowMs: W, now: 1000 + W })).allowed, true)
})

test('不同 key 各自計數', async () => {
  assert.equal((await checkRateLimit(db, { key: 'a', limit: 1, windowMs: W, now: 1 })).allowed, true)
  assert.equal((await checkRateLimit(db, { key: 'a', limit: 1, windowMs: W, now: 2 })).allowed, false)
  assert.equal((await checkRateLimit(db, { key: 'b', limit: 1, windowMs: W, now: 2 })).allowed, true)
})

test('並發 20 次、上限 5：只會放行 5 次', async () => {
  const results = await Promise.all(Array.from({ length: 20 }, () => checkRateLimit(db, { key: 'burst', limit: 5, windowMs: W, now: 10_000 })))
  assert.equal(results.filter((r) => r.allowed).length, 5)
})

test('文件帶 expireAt（給 Firestore TTL 政策用），而且不存原始 IP 之類的資料', async () => {
  const data = (await db.doc('rateLimits/seq').get()).data()!
  assert.deepEqual(Object.keys(data!).sort(), ['count', 'expireAt', 'start'])
  assert.ok(data!.expireAt.toMillis() > data!.start)
})
