// plans/{uid}：使用者權限。本人只能讀自己的，任何人（含本人）都不能從客戶端寫；需要 firestore emulator，用 npm run test:rules 執行
import { test, before, beforeEach, after } from 'node:test'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, deleteDoc, updateDoc } from 'firebase/firestore'
import type { Doc } from '../tests/helpers/loose.ts'
import type { Firestore } from 'firebase/firestore'
import { asModular, type ModularEnv } from '../tests/helpers/rulesEnv.ts'

let env: ModularEnv
const dbAs = (uid: string, claims?: Record<string, unknown>) => env.authenticatedContext(uid, claims).firestore()
const anon = () => env.unauthenticatedContext().firestore()

before(async () => {
  env = asModular(await initializeTestEnvironment({
    projectId: 'demo-catsplit-plans',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  }))
})

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'plans', 'u_me'), { role: 'free' })
    await setDoc(doc(ctx.firestore(), 'plans', 'u_other'), { role: 'vip' })
  })
})

after(async () => {
  await env?.cleanup()
})

test('本人可以讀自己的權限', async () => {
  await assertSucceeds(getDoc(doc(dbAs('u_me'), 'plans', 'u_me')))
})

test('不能讀別人的權限', async () => {
  await assertFails(getDoc(doc(dbAs('u_me'), 'plans', 'u_other')))
})

test('未登入不能讀', async () => {
  await assertFails(getDoc(doc(anon(), 'plans', 'u_me')))
})

test('本人不能自己改權限（升級、新建、刪除都拒絕）', async () => {
  const me = dbAs('u_me')
  await assertFails(updateDoc(doc(me, 'plans', 'u_me'), { role: 'admin' }))
  await assertFails(setDoc(doc(me, 'plans', 'u_me'), { role: 'admin' }))
  await assertFails(deleteDoc(doc(me, 'plans', 'u_me')))
  await assertFails(setDoc(doc(dbAs('u_new'), 'plans', 'u_new'), { role: 'vip' }))
})

test('帶 guest claim 的訪客一樣不能寫', async () => {
  await assertFails(setDoc(doc(dbAs('p_guest', { guest: true }), 'plans', 'p_guest'), { role: 'vip' }))
})
