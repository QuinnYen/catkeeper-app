import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextWindowState, clientIpFrom, hashIp, limitKey } from './rateLimit.ts'

const W = 60_000

test('nextWindowState：第一次、窗內累計、到上限拒絕並回傳還要等多久', () => {
  let r = nextWindowState({ state: null, now: 1000, limit: 3, windowMs: W })
  assert.deepEqual(r, { allowed: true, state: { start: 1000, count: 1 }, retryAfterMs: 0 })
  r = nextWindowState({ state: r.state, now: 2000, limit: 3, windowMs: W })
  r = nextWindowState({ state: r.state, now: 3000, limit: 3, windowMs: W })
  assert.deepEqual(r.state, { start: 1000, count: 3 })
  assert.equal(r.allowed, true)
  r = nextWindowState({ state: r.state, now: 4000, limit: 3, windowMs: W })
  assert.equal(r.allowed, false)
  assert.equal(r.retryAfterMs, 1000 + W - 4000)
  assert.deepEqual(r.state, { start: 1000, count: 3 }, '被拒絕時不再累計')
})

test('nextWindowState：時間窗過了重新計、時鐘倒退與壞資料也重新計', () => {
  const full = { start: 1000, count: 3 }
  assert.deepEqual(nextWindowState({ state: full, now: 1000 + W, limit: 3, windowMs: W }).state, { start: 1000 + W, count: 1 })
  assert.equal(nextWindowState({ state: full, now: 500, limit: 3, windowMs: W }).allowed, true)
  assert.equal(nextWindowState({ state: { start: 'x', count: 1 } as never, now: 5000, limit: 1, windowMs: W }).allowed, true)
  assert.equal(nextWindowState({ state: {} as never, now: 5000, limit: 1, windowMs: W }).allowed, true)
})

test('clientIpFrom：取 X-Forwarded-For 最後一個（前面的可偽造），沒有就用 req.ip，再沒有是 unknown', () => {
  assert.equal(clientIpFrom({ forwardedFor: '1.1.1.1, 2.2.2.2, 3.3.3.3' }), '3.3.3.3')
  assert.equal(clientIpFrom({ forwardedFor: ' 9.9.9.9 ' }), '9.9.9.9')
  assert.equal(clientIpFrom({ forwardedFor: '', ip: '4.4.4.4' }), '4.4.4.4')
  assert.equal(clientIpFrom({ forwardedFor: undefined, ip: undefined }), 'unknown')
  assert.equal(clientIpFrom({ forwardedFor: ['x'], ip: '5.5.5.5' }), '5.5.5.5')
})

test('hashIp 與 limitKey：IP 不存原文，key 只含英數與底線', () => {
  assert.match(hashIp('1.2.3.4'), /^[0-9a-f]{24}$/)
  assert.notEqual(hashIp('1.2.3.4'), hashIp('1.2.3.5'))
  assert.equal(limitKey('guestNew', 'ip', 'abc123'), 'guestNew_ip_abc123')
  assert.equal(limitKey('g', 'a/b..c'), 'g_abc')
})
