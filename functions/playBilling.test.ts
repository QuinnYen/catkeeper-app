import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parsePurchaseRequest, purchaseDocId, fetchPurchase, acknowledgePurchase, checkPurchaseState, PLAY_PACKAGE } from './playBilling.ts'

const errorOf = (fn: () => unknown) => { try { fn() } catch (e) { return e as { code?: string; status?: number } } assert.fail('expected an error') }
const asyncErrorOf = async (p: Promise<unknown>) => { try { await p } catch (e) { return e as { code?: string; status?: number } } assert.fail('expected an error') }

test('parsePurchaseRequest：商品要在對照表內、代碼要是長度合理的字串', () => {
  assert.deepEqual(parsePurchaseRequest({ productId: 'pro_unlock_100', purchaseToken: 'tok' }), { productId: 'pro_unlock_100', purchaseToken: 'tok' })
  for (const bad of [null, undefined, {}, { productId: 'other', purchaseToken: 'tok' }, { productId: '__proto__', purchaseToken: 'tok' }, { productId: 123, purchaseToken: 'tok' }]) {
    assert.equal(errorOf(() => parsePurchaseRequest(bad as never))?.code, 'product_invalid')
  }
  for (const bad of ['', 'x'.repeat(1001), 5, null]) {
    assert.equal(errorOf(() => parsePurchaseRequest({ productId: 'pro_unlock_100', purchaseToken: bad as never }))?.code, 'purchase_invalid')
  }
})

test('purchaseDocId：同一個代碼同一個 id，不同代碼不同 id，只含十六進位字元', () => {
  assert.equal(purchaseDocId('a'), purchaseDocId('a'))
  assert.notEqual(purchaseDocId('a'), purchaseDocId('b'))
  assert.match(purchaseDocId('a/b?c'), /^[0-9a-f]{64}$/)
})

test('checkPurchaseState：已購買通過；處理中、已取消、缺欄位都不行', () => {
  assert.doesNotThrow(() => checkPurchaseState({ purchaseState: 0 }))
  assert.equal(errorOf(() => checkPurchaseState({ purchaseState: 2 }))?.code, 'purchase_pending')
  assert.equal(errorOf(() => checkPurchaseState({ purchaseState: 1 }))?.code, 'purchase_invalid')
  assert.equal(errorOf(() => checkPurchaseState({}))?.code, 'purchase_invalid')
})

const fakeFetch = (status: number, body: unknown = {}) => {
  const calls: { url: string; init?: RequestInit }[] = []
  const fn = (async (url: string, init?: RequestInit) => { calls.push({ url, init }); return new Response(status === 204 ? null : JSON.stringify(body), { status }) }) as unknown as typeof fetch
  return { fn, calls }
}

test('fetchPurchase：用 Bearer 憑證查 Google，網址帶套件、商品與編碼後的代碼', async () => {
  const f = fakeFetch(200, { purchaseState: 0 })
  assert.deepEqual(await fetchPurchase({ productId: 'pro_unlock_100', purchaseToken: 'a/b', accessToken: 'AT', fetchFn: f.fn }), { purchaseState: 0 })
  assert.equal(f.calls[0].url, `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PLAY_PACKAGE}/purchases/products/pro_unlock_100/tokens/a%2Fb`)
  assert.equal((f.calls[0].init!.headers as Record<string, string>).Authorization, 'Bearer AT')
})

test('fetchPurchase：Google 說找不到＝purchase_invalid；其他失敗＝play_unavailable（可重試）', async () => {
  for (const status of [400, 404, 410]) {
    const e = await asyncErrorOf(fetchPurchase({ productId: 'pro_unlock_100', purchaseToken: 't', accessToken: 'AT', fetchFn: fakeFetch(status).fn }))
    assert.deepEqual([e?.code, e?.status], ['purchase_invalid', 400])
  }
  for (const status of [401, 403, 500, 503]) {
    const e = await asyncErrorOf(fetchPurchase({ productId: 'pro_unlock_100', purchaseToken: 't', accessToken: 'AT', fetchFn: fakeFetch(status).fn }))
    assert.deepEqual([e?.code, e?.status], ['play_unavailable', 502])
  }
})

test('acknowledgePurchase：POST 到 :acknowledge；失敗＝play_unavailable', async () => {
  const f = fakeFetch(204)
  await acknowledgePurchase({ productId: 'pro_unlock_100', purchaseToken: 't', accessToken: 'AT', fetchFn: f.fn })
  assert.ok(f.calls[0].url.endsWith('/tokens/t:acknowledge'))
  assert.equal(f.calls[0].init!.method, 'POST')
  const e = await asyncErrorOf(acknowledgePurchase({ productId: 'pro_unlock_100', purchaseToken: 't', accessToken: 'AT', fetchFn: fakeFetch(500).fn }))
  assert.equal(e?.code, 'play_unavailable')
})
