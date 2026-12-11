// 個人收款方式（users/{uid}/paymentMethods）的 rules 測試；需要 firestore emulator，用 npm run test:rules 執行。
// 重點：別人（含訪客）不能直接讀，即使是「公開顯示」的；別人要看公開收款方式只能走雲端函式 getPayeeMethods（驗證同一個群組）
import { test, before, beforeEach, after } from 'node:test'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, getDocs, collection, query, where, deleteDoc } from 'firebase/firestore'
import type { Doc } from '../tests/helpers/loose.ts'
import type { Firestore } from 'firebase/firestore'
import { asModular, type ModularEnv } from '../tests/helpers/rulesEnv.ts'

let env: ModularEnv
const dbAs = (uid: string, claims?: Record<string, unknown>) => env.authenticatedContext(uid, claims).firestore()
const methodDoc = (db: Firestore, uid: string, id = 'm1') => doc(db, 'users', uid, 'paymentMethods', id)
const method = (over: Doc = {}) => ({ providerId: 'bank', value: '123456', isPublic: true, ...over })

before(async () => {
  env = asModular(await initializeTestEnvironment({
    projectId: 'demo-catsplit-paymethods',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  }))
})

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(methodDoc(ctx.firestore(), 'u1', 'pub'), method())
    await setDoc(methodDoc(ctx.firestore(), 'u1', 'priv'), method({ isPublic: false }))
  })
})

after(async () => {
  await env?.cleanup()
})

test('本人可以讀、寫、刪自己的收款方式（公開與不公開都是）', async () => {
  const db = dbAs('u1')
  await assertSucceeds(getDoc(methodDoc(db, 'u1', 'pub')))
  await assertSucceeds(getDoc(methodDoc(db, 'u1', 'priv')))
  await assertSucceeds(getDocs(collection(db, 'users', 'u1', 'paymentMethods')))
  await assertSucceeds(setDoc(methodDoc(db, 'u1', 'new'), method()))
  await assertSucceeds(deleteDoc(methodDoc(db, 'u1', 'new')))
})

test('別人不能直接讀，連「公開顯示」的也不行（單筆與列表查詢）', async () => {
  const db = dbAs('u2')
  await assertFails(getDoc(methodDoc(db, 'u1', 'pub')))
  await assertFails(getDoc(methodDoc(db, 'u1', 'priv')))
  await assertFails(getDocs(query(collection(db, 'users', 'u1', 'paymentMethods'), where('isPublic', '==', true))))
})

test('訪客 token 不能直接讀別人的收款方式，也不能寫', async () => {
  const db = dbAs('p_guest', { guest: true })
  await assertFails(getDoc(methodDoc(db, 'u1', 'pub')))
  await assertFails(setDoc(methodDoc(db, 'p_guest'), method()))
})

test('沒登入不能讀', async () => {
  const db = env.unauthenticatedContext().firestore()
  await assertFails(getDoc(methodDoc(db, 'u1', 'pub')))
})

test('別人不能寫我的收款方式', async () => {
  await assertFails(setDoc(methodDoc(dbAs('u2'), 'u1', 'x'), method()))
  await assertFails(deleteDoc(methodDoc(dbAs('u2'), 'u1', 'pub')))
})

test('收款方式結構：只收已知 providerId，value 必填且最長 200，order 要是數字', async () => {
  const db = dbAs('u1')
  await assertSucceeds(setDoc(methodDoc(db, 'u1', 'pp'), method({ providerId: 'paypal', value: 'catkeeper', order: 2 })))
  await assertFails(setDoc(methodDoc(db, 'u1', 'bad1'), method({ providerId: 'line' })))
  await assertFails(setDoc(methodDoc(db, 'u1', 'bad2'), method({ value: '' })))
  await assertFails(setDoc(methodDoc(db, 'u1', 'bad3'), method({ value: 'x'.repeat(201) })))
  await assertFails(setDoc(methodDoc(db, 'u1', 'bad4'), method({ order: 'first' })))
  await assertFails(setDoc(methodDoc(db, 'u1', 'bad5'), method({ extra: 1 })))
})

test('自行輸入：要有名稱；有文字或 QR Code 其一即可；qr 只有自行輸入能用，最長 1000', async () => {
  const db = dbAs('u1')
  const custom = (over = {}) => ({ providerId: 'custom', customName: '支付寶', value: '', isPublic: true, ...over })
  await assertSucceeds(setDoc(methodDoc(db, 'u1', 'c1'), custom({ value: 'abc@example.com' })))
  await assertSucceeds(setDoc(methodDoc(db, 'u1', 'c2'), custom({ qr: 'https://qr.alipay.com/abc' })))
  await assertSucceeds(setDoc(methodDoc(db, 'u1', 'c3'), custom({ qr: 'x'.repeat(1000) })))
  await assertFails(setDoc(methodDoc(db, 'u1', 'c4'), custom()))
  await assertFails(setDoc(methodDoc(db, 'u1', 'c5'), custom({ customName: '', qr: 'x' })))
  await assertFails(setDoc(methodDoc(db, 'u1', 'c6'), custom({ qr: 'x'.repeat(1001) })))
  await assertFails(setDoc(methodDoc(db, 'u1', 'c7'), method({ qr: 'x' })))
  await assertFails(setDoc(methodDoc(db, 'u1', 'c8'), method({ customName: '偷塞' })))
})
