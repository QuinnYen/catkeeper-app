import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apiUrl, createIdentityApi, ApiError } from '../../../src/utils/identityApi.ts'

const BASE = 'https://asia-east1-catsplit-app.cloudfunctions.net/lineLogin'

test('apiUrl：把 lineLogin 換成函式名稱；沒設定時回 null', () => {
  assert.equal(apiUrl('bindIdentity', BASE), 'https://asia-east1-catsplit-app.cloudfunctions.net/bindIdentity')
  assert.equal(apiUrl('listIdentities', 'http://127.0.0.1:5001/demo/asia-east1/lineLogin'), 'http://127.0.0.1:5001/demo/asia-east1/listIdentities')
  assert.equal(apiUrl('x', undefined), null)
})

type FakeInit = { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }
const fakeFetch = (response: Error | { status: number; body: unknown }) => {
  const calls: { url: string; init: FakeInit }[] = []
  const fn = async (url: string, init: FakeInit) => {
    calls.push({ url, init })
    if (response instanceof Error) throw response
    return { ok: response.status < 400, status: response.status, json: async () => response.body }
  }
  return { fn, calls }
}

test('每個呼叫都帶 Bearer、JSON body，打到對應的函式網址', async () => {
  const { fn, calls } = fakeFetch({ status: 200, body: { ok: true } })
  const api = createIdentityApi({ baseUrl: BASE, fetchFn: fn as never })
  await api.listIdentities('tok')
  await api.bindIdentity('tok', { provider: 'google', idToken: 'g' })
  await api.executeMerge('tok', 'a.b', { 'settings/profile': 'keep' })
  await api.unbindIdentity('tok', 'google:1')
  assert.deepEqual(calls.map((c) => c.url.split('/').pop()), ['listIdentities', 'bindIdentity', 'executeMerge', 'unbindIdentity'])
  assert.ok(calls.every((c) => c.init.method === 'POST' && c.init.headers.Authorization === 'Bearer tok' && c.init.headers['Content-Type'] === 'application/json'))
  assert.deepEqual(JSON.parse(calls[1].init.body as never), { provider: 'google', idToken: 'g' })
  assert.deepEqual(JSON.parse(calls[2].init.body as never), { mergeId: 'a.b', resolutions: { 'settings/profile': 'keep' } })
  assert.deepEqual(JSON.parse(calls[3].init.body as never), { identityId: 'google:1' })
})

test('createLinkCode 帶 Bearer；redeemLinkCode 不需要登入，沒有 Authorization 標頭，只送碼', async () => {
  const { fn, calls } = fakeFetch({ status: 200, body: { ok: true } })
  const api = createIdentityApi({ baseUrl: BASE, fetchFn: fn as never })
  await api.createLinkCode('tok')
  await api.redeemLinkCode('the-code')
  assert.deepEqual(calls.map((c) => c.url.split('/').pop()), ['createLinkCode', 'redeemLinkCode'])
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok')
  assert.equal('Authorization' in calls[1].init.headers, false)
  assert.deepEqual(JSON.parse(calls[1].init.body as never), { code: 'the-code' })
})

test('成功時回傳 JSON', async () => {
  const { fn } = fakeFetch({ status: 200, body: { status: 'bound' } })
  assert.deepEqual(await createIdentityApi({ baseUrl: BASE, fetchFn: fn as never }).bindIdentity('t', {}), { status: 'bound' })
})

test('失敗時丟 ApiError，帶雲端函式的錯誤碼、狀態與其他欄位', async () => {
  const { fn } = fakeFetch({ status: 409, body: { error: 'merge_in_progress', mergeId: 'x' } })
  const err = await createIdentityApi({ baseUrl: BASE, fetchFn: fn as never }).executeMerge('t', 'x').catch((e: ApiError) => e)
  assert.ok(err instanceof ApiError)
  assert.deepEqual([err.code, err.status, (err.data as { mergeId: string }).mergeId], ['merge_in_progress', 409, 'x'])
})

test('請求超過 timeoutMs 就中止並丟 timeout，不會永遠等下去；正常回應不受影響', async () => {
  // 一個會一直等、直到被中止才失敗的 fetch
  const hanging = (url: string, init: FakeInit) => new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => reject(new Error('aborted')))
  })
  const slow = createIdentityApi({ baseUrl: BASE, fetchFn: hanging as never, timeoutMs: 20 })
  const err = await slow.createLinkCode('tok').catch((e) => e)
  assert.ok(err instanceof ApiError)
  assert.deepEqual([err.code, err.status], ['timeout', 0])

  const { fn } = fakeFetch({ status: 200, body: { ok: true } })
  assert.deepEqual(await createIdentityApi({ baseUrl: BASE, fetchFn: fn as never, timeoutMs: 20 }).listIdentities('t'), { ok: true })
})

test('回應不是 JSON 時用 http 狀態當錯誤碼；網路失敗是 network；沒設定網址是 not_configured', async () => {
  const noJson = { ok: false, status: 502, json: async () => { throw new Error('not json') } }
  const err1 = await createIdentityApi({ baseUrl: BASE, fetchFn: (async () => noJson as never) }).listIdentities('t').catch((e) => e)
  assert.equal(err1.code, 'http_502')
  const { fn } = fakeFetch(new Error('offline'))
  const err2 = await createIdentityApi({ baseUrl: BASE, fetchFn: fn as never }).listIdentities('t').catch((e) => e)
  assert.deepEqual([err2.code, err2.status], ['network', 0])
  const err3 = await createIdentityApi({ baseUrl: undefined, fetchFn: fn as never }).listIdentities('t').catch((e) => e)
  assert.equal(err3.code, 'not_configured')
})
