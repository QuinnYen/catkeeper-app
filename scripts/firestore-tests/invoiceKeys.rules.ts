// invoiceKeys/{uid}：發票存摺金鑰，客戶端（含本人）一律不能讀寫；需要 firestore emulator，用 npm run test:rules 執行
import { test, before, beforeEach, after } from 'node:test'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, deleteDoc } from 'firebase/firestore'
import { asModular, type ModularEnv } from '../tests/helpers/rulesEnv.ts'

let env: ModularEnv
before(async () => {
  env = asModular(await initializeTestEnvironment({ projectId: 'demo-catsplit-invoicekeys', firestore: { rules: readFileSync('firestore.rules', 'utf8') } }))
})
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'invoiceKeys', 'u_me'), { key: 'inv_x' }) })
})
after(async () => { await env?.cleanup() })

const me = () => env.authenticatedContext('u_me').firestore()

test('本人不能讀、寫、刪自己的金鑰', async () => {
  await assertFails(getDoc(doc(me(), 'invoiceKeys', 'u_me')))
  await assertFails(setDoc(doc(me(), 'invoiceKeys', 'u_me'), { key: 'inv_evil' }))
  await assertFails(deleteDoc(doc(me(), 'invoiceKeys', 'u_me')))
})
