// 群組固定項目規則（groups/{id}/recurring/{ruleId}）的 rules 測試；需要 firestore emulator，用 npm run test:rules 執行
import { test, before, beforeEach, after } from 'node:test'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, deleteDoc, updateDoc } from 'firebase/firestore'
import type { Doc } from '../tests/helpers/loose.ts'
import type { Firestore } from 'firebase/firestore'
import { asModular, type ModularEnv } from '../tests/helpers/rulesEnv.ts'

let env: ModularEnv
const dbAs = (uid: string, claims?: Record<string, unknown>) => env.authenticatedContext(uid, claims).firestore()
const ruleRef = (db: Firestore, id = 'r1') => doc(db, 'groups', 'g1', 'recurring', id)
const rule = (extra: Doc = {}) => ({ kind: 'expense', title: '房租', frequency: 'monthly', amount: 20000, enabled: true, ...extra })

before(async () => {
  env = asModular(await initializeTestEnvironment({
    projectId: 'demo-catsplit-recurring',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  }))
})

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'groups', 'g1'), { name: '合租', members: ['u1', 'u2'], createdBy: 'u1' })
  })
})

after(async () => {
  await env?.cleanup()
})

test('成員（含非建立者）可建立、讀取、更新、刪除規則', async () => {
  const db = dbAs('u2')
  await assertSucceeds(setDoc(ruleRef(db), rule()))
  await assertSucceeds(getDoc(ruleRef(db)))
  await assertSucceeds(updateDoc(ruleRef(db), { generatedThrough: '2026-12-01' }))
  await assertSucceeds(deleteDoc(ruleRef(db)))
})

test('收入規則與四種頻率都允許', async () => {
  const db = dbAs('u1')
  for (const [i, frequency] of ['daily', 'weekly', 'monthly', 'yearly'].entries()) {
    await assertSucceeds(setDoc(ruleRef(db, `r${i}`), rule({ kind: 'income', frequency })))
  }
})

test('非成員、未登入不能讀寫', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(ruleRef(ctx.firestore()), rule()) })
  const other = dbAs('u3')
  await assertFails(getDoc(ruleRef(other)))
  await assertFails(setDoc(ruleRef(other, 'r2'), rule()))
  await assertFails(updateDoc(ruleRef(other), { enabled: false }))
  await assertFails(deleteDoc(ruleRef(other)))
  const anon = env.unauthenticatedContext().firestore()
  await assertFails(getDoc(ruleRef(anon)))
  await assertFails(setDoc(ruleRef(anon, 'r2'), rule()))
})

test('形狀不合被拒：kind、title、frequency、amount', async () => {
  const db = dbAs('u1')
  await assertFails(setDoc(ruleRef(db), rule({ kind: 'transfer' })))
  await assertFails(setDoc(ruleRef(db), rule({ title: '' })))
  await assertFails(setDoc(ruleRef(db), rule({ title: 'x'.repeat(101) })))
  await assertFails(setDoc(ruleRef(db), rule({ title: 123 })))
  await assertFails(setDoc(ruleRef(db), rule({ frequency: 'hourly' })))
  await assertFails(setDoc(ruleRef(db), rule({ amount: 0 })))
  await assertFails(setDoc(ruleRef(db), rule({ amount: '100' })))
})

test('更新成不合形狀也被拒', async () => {
  const db = dbAs('u1')
  await assertSucceeds(setDoc(ruleRef(db), rule()))
  await assertFails(updateDoc(ruleRef(db), { frequency: 'hourly' }))
  await assertFails(updateDoc(ruleRef(db), { amount: -5 }))
})

test('成員補入時可更新群組彙總欄位（沿用 memberUpdateOk）', async () => {
  const db = dbAs('u2')
  await assertSucceeds(updateDoc(doc(db, 'groups', 'g1'), { totalAmount: 20000, totalExpenses: 1, 'memberBalances.u1': 10000, 'memberBalances.u2': -10000 }))
})
