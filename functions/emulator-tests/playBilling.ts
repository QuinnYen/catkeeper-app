// playBilling.ts 的 Firestore 整合測試：升權限、冪等、一個代碼只能綁一個帳號、只升不降、確認購買。
// Google 端用假的 fetch。需要 Firestore 模擬器，用 npm run test:merge 執行。
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { redeemPlayPurchase, sweepVoidedPurchases, purchaseDocId } from '../playBilling.ts'
import type { Firestore } from 'firebase-admin/firestore'

let db: Firestore
before(async () => {
  initializeApp({ projectId: 'demo-catsplit-playbilling' })
  db = getFirestore()
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-catsplit-playbilling/databases/(default)/documents', { method: 'DELETE' })
})

const NOW = 1_800_000_000_000
const errorOf = async (p: Promise<unknown>) => { try { await p } catch (e) { return e as { code?: string; status?: number } } assert.fail('expected an error') }
const roleOf = async (uid: string) => (await db.doc(`plans/${uid}`).get()).data()?.role ?? null

// 假的 Google：purchase 是 GET 的回應內容，acks 記錄確認購買的呼叫
const google = (purchase: Record<string, unknown>) => {
  const acks: string[] = []
  const fetchFn = (async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { acks.push(url); return new Response(null, { status: 204 }) }
    return new Response(JSON.stringify(purchase), { status: 200 })
  }) as unknown as typeof fetch
  return { fetchFn, acks }
}
const run = (uid: string, token: string, g: ReturnType<typeof google>, productId = 'pro_unlock_100') =>
  redeemPlayPurchase(db, { uid, body: { productId, purchaseToken: token }, getAccessToken: async () => 'AT', fetchFn: g.fetchFn, nowMs: NOW })
const bought = { purchaseState: 0, acknowledgementState: 0, orderId: 'GPA.1', purchaseTimeMillis: '1799999999000' }

test('兌換：升到 paid、記錄購買、確認購買', async () => {
  const g = google(bought)
  assert.deepEqual(await run('u1', 'tok1', g), { role: 'paid' })
  assert.equal(await roleOf('u1'), 'paid')
  assert.equal((await db.doc('plans/u1').get()).data()!.updatedBy, 'play')
  const rec = (await db.doc(`playPurchases/${purchaseDocId('tok1')}`).get()).data()!
  assert.deepEqual([rec.uid, rec.productId, rec.orderId, rec.purchaseTimeMs], ['u1', 'pro_unlock_100', 'GPA.1', 1799999999000])
  assert.equal(g.acks.length, 1)
})

test('同一個帳號重送同一個代碼：冪等；已確認的購買不再確認', async () => {
  await run('u2', 'tok2', google(bought))
  const g = google({ ...bought, acknowledgementState: 1 })
  assert.deepEqual(await run('u2', 'tok2', g), { role: 'paid' })
  assert.equal(g.acks.length, 0)
})

test('不同帳號用同一個代碼：purchase_already_used，後者不升級', async () => {
  await run('u3', 'tok3', google(bought))
  const e = await errorOf(run('u4', 'tok3', google(bought)))
  assert.deepEqual([e?.code, e?.status], ['purchase_already_used', 409])
  assert.equal(await roleOf('u4'), null)
})

test('已經比 paid 高（vip）：不降級，但購買仍記錄並確認', async () => {
  await db.doc('plans/u5').set({ role: 'vip', updatedBy: 'admin' })
  const g = google(bought)
  assert.deepEqual(await run('u5', 'tok5', g), { role: 'vip' })
  assert.equal((await db.doc('plans/u5').get()).data()!.updatedBy, 'admin')
  assert.equal((await db.doc(`playPurchases/${purchaseDocId('tok5')}`).get()).exists, true)
  assert.equal(g.acks.length, 1)
})

test('處理中、已取消、假商品：不升級、不記錄', async () => {
  const pending = await errorOf(run('u6', 'tok6', google({ ...bought, purchaseState: 2 })))
  assert.deepEqual([pending?.code, pending?.status], ['purchase_pending', 409])
  const canceled = await errorOf(run('u6', 'tok6', google({ ...bought, purchaseState: 1 })))
  assert.equal(canceled?.code, 'purchase_invalid')
  const wrong = await errorOf(run('u6', 'tok6', google(bought), 'other'))
  assert.equal(wrong?.code, 'product_invalid')
  assert.equal(await roleOf('u6'), null)
  assert.equal((await db.doc(`playPurchases/${purchaseDocId('tok6')}`).get()).exists, false)
})

test('確認購買失敗：權限已升級，回 play_unavailable，重送會補確認', async () => {
  const failing = (async (_url: string, init?: RequestInit) => (init?.method === 'POST' ? new Response('', { status: 500 }) : new Response(JSON.stringify(bought), { status: 200 }))) as unknown as typeof fetch
  const e = await errorOf(redeemPlayPurchase(db, { uid: 'u7', body: { productId: 'pro_unlock_100', purchaseToken: 'tok7' }, getAccessToken: async () => 'AT', fetchFn: failing, nowMs: NOW }))
  assert.equal(e?.code, 'play_unavailable')
  assert.equal(await roleOf('u7'), 'paid')
  const g = google(bought)
  assert.deepEqual(await run('u7', 'tok7', g), { role: 'paid' })
  assert.equal(g.acks.length, 1)
})

// ---- 退款降級 ----
const voidedFetch = (voided: Record<string, unknown>[], pages = 1) => {
  const urls: string[] = []
  const fetchFn = (async (url: string) => {
    urls.push(url)
    const page = urls.length
    return new Response(JSON.stringify({ voidedPurchases: page === 1 ? voided : [], ...(page < pages ? { tokenPagination: { nextPageToken: 'next' } } : {}) }), { status: 200 })
  }) as unknown as typeof fetch
  return { fetchFn, urls }
}
const sweep = (f: ReturnType<typeof voidedFetch>) => sweepVoidedPurchases(db, { getAccessToken: async () => 'AT', fetchFn: f.fetchFn, nowMs: NOW })

test('退款：購買被撤銷 → 標記並降回 free；再掃一次不重複處理', async () => {
  await run('v1', 'vtok1', google(bought))
  assert.equal(await roleOf('v1'), 'paid')
  const f = voidedFetch([{ purchaseToken: 'vtok1', voidedTimeMillis: '1799999999500' }])
  assert.deepEqual(await sweep(f), { voided: 1, downgraded: 1 })
  assert.equal(await roleOf('v1'), 'free')
  assert.equal((await db.doc('plans/v1').get()).data()!.updatedBy, 'play-void')
  assert.equal((await db.doc(`playPurchases/${purchaseDocId('vtok1')}`).get()).data()!.voidedAtMs, 1799999999500)
  assert.deepEqual(await sweep(voidedFetch([{ purchaseToken: 'vtok1' }])), { voided: 0, downgraded: 0 })
})

test('退款：權限已被別的管道改過（vip／邀請碼）不降級，但仍標記', async () => {
  await run('v2', 'vtok2', google(bought))
  await db.doc('plans/v2').set({ role: 'vip', updatedBy: 'admin' })
  assert.deepEqual(await sweep(voidedFetch([{ purchaseToken: 'vtok2' }])), { voided: 1, downgraded: 0 })
  assert.equal(await roleOf('v2'), 'vip')
})

test('退款：不認得的代碼與沒有代碼的項目略過；會翻頁', async () => {
  const f = voidedFetch([{ purchaseToken: 'unknown' }, {}], 2)
  assert.deepEqual(await sweep(f), { voided: 0, downgraded: 0 })
  assert.equal(f.urls.length, 2)
  assert.ok(f.urls[1].includes('token=next'))
  assert.ok(f.urls[0].includes(`startTime=${NOW - 7 * 24 * 3600 * 1000}`))
})

test('退款：Google 查詢失敗 → play_unavailable，不動任何資料', async () => {
  const e = await errorOf(sweepVoidedPurchases(db, { getAccessToken: async () => 'AT', fetchFn: (async () => new Response('', { status: 500 })) as unknown as typeof fetch, nowMs: NOW }))
  assert.equal(e?.code, 'play_unavailable')
})
