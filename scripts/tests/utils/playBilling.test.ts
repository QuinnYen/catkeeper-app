import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buyAndRedeem, formatPrice, playErrorKey, isUserCancel, loadProduct, PLAY_PRODUCT_ID, PLAY_BILLING_URL } from '../../../src/utils/playBilling.ts'
import type { DigitalGoodsService, PaymentResponseLike, PaymentRequestFactory } from '../../../src/utils/playBilling.ts'

const product = { itemId: PLAY_PRODUCT_ID, title: '貓掌櫃贊助', price: { currency: 'TWD', value: '100' } }
const service = (purchases: { itemId: string; purchaseToken: string }[] = [], items = [product]): DigitalGoodsService => ({
  getDetails: async () => items,
  listPurchases: async () => purchases,
})
const setup = ({ token = 'tok', show }: { token?: string; show?: () => Promise<PaymentResponseLike> } = {}) => {
  const completed: string[] = []
  const requests: unknown[] = []
  const response: PaymentResponseLike = { details: { purchaseToken: token }, complete: async (r) => { completed.push(r) } }
  const createRequest: PaymentRequestFactory = (methods, details) => { requests.push({ methods, details }); return { show: show ?? (async () => response) } }
  return { completed, requests, createRequest }
}

test('loadProduct：回傳第一個商品；Console 沒建商品回 null', async () => {
  assert.deepEqual(await loadProduct(service()), product)
  assert.equal(await loadProduct(service([], [])), null)
})

test('buyAndRedeem：沒買過 → 跳出 Play 付款、兌換成功後通知 success', async () => {
  const s = setup()
  const redeemed: string[] = []
  const r = await buyAndRedeem({ service: service(), product, createRequest: s.createRequest, redeem: async (t) => { redeemed.push(t) } })
  assert.equal(r, 'purchased')
  assert.deepEqual(redeemed, ['tok'])
  assert.deepEqual(s.completed, ['success'])
  assert.deepEqual(s.requests, [{ methods: [{ supportedMethods: PLAY_BILLING_URL, data: { sku: PLAY_PRODUCT_ID } }], details: { total: { label: '貓掌櫃贊助', amount: { currency: 'TWD', value: '100' } } } }])
})

test('buyAndRedeem：Play 上已經買過 → 不跳付款畫面，直接用舊代碼兌換', async () => {
  const s = setup()
  const redeemed: string[] = []
  const r = await buyAndRedeem({ service: service([{ itemId: PLAY_PRODUCT_ID, purchaseToken: 'old' }, { itemId: 'other', purchaseToken: 'x' }]), product, createRequest: s.createRequest, redeem: async (t) => { redeemed.push(t) } })
  assert.equal(r, 'restored')
  assert.deepEqual(redeemed, ['old'])
  assert.equal(s.requests.length, 0)
})

test('buyAndRedeem：兌換失敗 → 通知 Play 付款失敗並把錯誤往外丟', async () => {
  const s = setup()
  await assert.rejects(buyAndRedeem({ service: service(), product, createRequest: s.createRequest, redeem: async () => { throw Object.assign(new Error('x'), { code: 'play_unavailable' }) } }), { code: 'play_unavailable' })
  assert.deepEqual(s.completed, ['fail'])
})

test('buyAndRedeem：沒有購買代碼 → 失敗，不呼叫兌換', async () => {
  const s = setup({ token: '' })
  let called = false
  await assert.rejects(buyAndRedeem({ service: service(), product, createRequest: s.createRequest, redeem: async () => { called = true } }))
  assert.equal(called, false)
  assert.deepEqual(s.completed, ['fail'])
})

test('buyAndRedeem：使用者取消付款（AbortError）原樣丟出，不呼叫兌換', async () => {
  const s = setup({ show: async () => { throw Object.assign(new Error('cancel'), { name: 'AbortError' }) } })
  let called = false
  const err = await buyAndRedeem({ service: service(), product, createRequest: s.createRequest, redeem: async () => { called = true } }).catch((e) => e)
  assert.equal(isUserCancel(err), true)
  assert.equal(called, false)
})

test('playErrorKey 與 isUserCancel', () => {
  assert.equal(playErrorKey('purchase_pending'), 'support.play.err.pending')
  assert.equal(playErrorKey('purchase_already_used'), 'support.play.err.used')
  assert.equal(playErrorKey('timeout'), 'support.play.err.network')
  assert.equal(playErrorKey('whatever'), 'support.play.err.generic')
  assert.equal(isUserCancel(null), false)
  assert.equal(isUserCancel(new Error('x')), false)
})

test('formatPrice：用幣別格式化；幣別代碼不合法時退成「代碼 金額」', () => {
  assert.match(formatPrice({ currency: 'TWD', value: '100' }, 'zh-TW'), /100/)
  assert.equal(formatPrice({ currency: 'not-a-code', value: '3' }, 'en'), 'not-a-code 3')
})
