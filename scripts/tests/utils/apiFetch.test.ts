import test from 'node:test'
import assert from 'node:assert/strict'
import { apiFetch, OfflineError, isOfflineError } from '../../../src/utils/apiFetch.ts'

test('離線：不送出，直接丟 OfflineError', async () => {
  let called = false
  await assert.rejects(apiFetch('https://x', undefined, { online: () => false, fetchFn: (async () => { called = true; return new Response() }) as typeof fetch }), (e) => isOfflineError(e))
  assert.equal(called, false)
})

test('在線：照常回傳；fetch 失敗但此時已離線也轉成 OfflineError；在線的失敗原樣丟出', async () => {
  const ok = await apiFetch('https://x', undefined, { online: () => true, fetchFn: (async () => new Response('hi')) as typeof fetch })
  assert.equal(await ok.text(), 'hi')
  let online = true
  const f = (async () => { online = false; throw new TypeError('Failed to fetch') }) as typeof fetch
  await assert.rejects(apiFetch('https://x', undefined, { online: () => online, fetchFn: f }), OfflineError)
  await assert.rejects(apiFetch('https://x', undefined, { online: () => true, fetchFn: (async () => { throw new TypeError('boom') }) as typeof fetch }), TypeError)
})
