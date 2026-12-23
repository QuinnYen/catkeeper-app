import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarizeClientError } from './clientError.ts'

test('summarizeClientError：只留需要的欄位，網址去掉查詢字串與 #', () => {
  const r = summarizeClientError(JSON.stringify({ kind: 'boundary', message: 'boom', stack: 'at x', page: 'https://catkeeper.org/group/abc?code=SECRET#f', ua: 'UA', extra: 'drop' }))
  assert.deepEqual(r, { kind: 'boundary', message: 'boom', stack: 'at x', page: 'https://catkeeper.org/group/abc', ua: 'UA' })
})

test('summarizeClientError：未知的 kind 視為 error；欄位過長會截斷', () => {
  const r = summarizeClientError(JSON.stringify({ kind: 'x', message: 'm'.repeat(999), stack: 's'.repeat(9999).slice(0, 5000) }))!
  assert.equal(r.kind, 'error')
  assert.equal(r.message.length, 300)
  assert.equal(r.stack!.length, 2000)
})

test('summarizeClientError：壞資料、太大、沒有 message 回傳 null', () => {
  for (const bad of [undefined, '', 'not json', '[]', '{}', JSON.stringify({ message: '' }), JSON.stringify({ message: 1 }), 'x'.repeat(9000)]) assert.equal(summarizeClientError(bad), null)
})
