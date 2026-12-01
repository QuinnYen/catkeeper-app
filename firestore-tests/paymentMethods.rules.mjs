// 個人收款方式（users/{uid}/paymentMethods）的 rules 測試；需要 firestore emulator，用 npm run test:rules 執行。
// 重點：別人（含訪客）不能直接讀，即使是「公開顯示」的；別人要看公開收款方式只能走雲端函式 getPayeeMethods（驗證同一個群組）
import { test, before, beforeEach, after } from 'node:test'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, getDocs, collection, query, where, deleteDoc } from 'firebase/firestore'

let env
const dbAs = (uid, claims) => env.authenticatedContext(uid, claims).firestore()
const methodDoc = (db, uid, id = 'm1') => doc(db, 'users', uid, 'paymentMethods', id)
const method = (over = {}) => ({ providerId: 'bank', value: '123456', isPublic: true, ...over })

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-catsplit-paymethods',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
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
