// driveBackups/{uid}：雲端備份的 refresh token，客戶端（含本人）一律不能讀寫；需要 firestore emulator，用 npm run test:rules 執行
import { test, before, beforeEach, after } from 'node:test'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertFails } from '@firebase/rules-unit-testing'
import { doc, setDoc, getDoc, deleteDoc } from 'firebase/firestore'
import type { Doc } from '../tests/helpers/loose.ts'
import type { Firestore } from 'firebase/firestore'
import { asModular, type ModularEnv } from '../tests/helpers/rulesEnv.ts'

let env: ModularEnv
before(async () => {
  env = asModular(await initializeTestEnvironment({ projectId: 'demo-catsplit-drivebackups', firestore: { rules: readFileSync('firestore.rules', 'utf8') } }))
})
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'driveBackups', 'u_me'), { refreshToken: 'x', enabled: true }) })
})
after(async () => { await env?.cleanup() })

const me = () => env.authenticatedContext('u_me').firestore()

test('本人不能讀自己的備份憑證', async () => { await assertFails(getDoc(doc(me(), 'driveBackups', 'u_me'))) })
test('本人不能寫或刪', async () => {
  await assertFails(setDoc(doc(me(), 'driveBackups', 'u_me'), { refreshToken: 'evil' }))
  await assertFails(deleteDoc(doc(me(), 'driveBackups', 'u_me')))
})
test('別人與未登入都不能讀', async () => {
  await assertFails(getDoc(doc(env.authenticatedContext('u_other').firestore(), 'driveBackups', 'u_me')))
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'driveBackups', 'u_me')))
})
