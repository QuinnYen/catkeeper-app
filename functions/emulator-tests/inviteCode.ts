// inviteCode.ts 的 Firestore 整合測試：兌換、次數、過期、並發搶最後名額、只升不降、清除。
// 需要 Firestore 模擬器，用 npm run test:merge 執行。
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { redeemInviteCode, USED_UP_KEEP_MS } from '../inviteCode.ts'
import { purgeExpired } from '../mergeFlow.ts'
import type { Firestore } from 'firebase-admin/firestore'

let db: Firestore
before(async () => {
  initializeApp({ projectId: 'demo-catsplit-invite' })
  db = getFirestore()
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-catsplit-invite/databases/(default)/documents', { method: 'DELETE' })
})

const NOW = 1_800_000_000_000
const seed = (code: string, over: Record<string, unknown> = {}) => db.doc(`inviteCodes/${code}`).set({ role: 'vip', maxUses: 1, usedCount: 0, usedBy: [], expireAtMs: NOW + 86_400_000 * 30, createdAtMs: NOW, createdBy: 'admin', ...over })
const errorOf = async (p: Promise<unknown>) => { try { await p } catch (e) { return e as { code?: string; status?: number; extra?: Record<string, unknown> } } assert.fail('expected an error') }
const roleOf = async (uid: string) => (await db.doc(`plans/${uid}`).get()).data()?.role ?? null

test('兌換：寫入權限、扣次數、記下誰用過；格式寬鬆（小寫、連字號）', async () => {
  await seed('AAAAAAAAAAA2', { maxUses: 3 })
  const r = await redeemInviteCode(db, { uid: 'u1', code: 'aaaa-aaaa-aaa2', nowMs: NOW })
  assert.deepEqual(r, { role: 'vip' })
  assert.equal(await roleOf('u1'), 'vip')
  assert.equal((await db.doc('plans/u1').get()).data()!.updatedBy, 'invite')
  const c = (await db.doc('inviteCodes/AAAAAAAAAAA2').get()).data()!
  assert.deepEqual([c.usedCount, c.usedBy], [1, ['u1']])
})

test('同一個人不能重複兌換同一組碼；失敗不扣次數', async () => {
  await seed('AAAAAAAAAAA3', { maxUses: 3, role: 'paid' })
  await redeemInviteCode(db, { uid: 'u2', code: 'AAAAAAAAAAA3', nowMs: NOW })
  const e = await errorOf(redeemInviteCode(db, { uid: 'u2', code: 'AAAAAAAAAAA3', nowMs: NOW }))
  assert.deepEqual([e.code, e.status], ['already_redeemed', 409])
  assert.equal((await db.doc('inviteCodes/AAAAAAAAAAA3').get()).data()!.usedCount, 1)
})

test('用完最後一次：到期日縮短到一天後；之後再用是 code_used_up', async () => {
  await seed('AAAAAAAAAAA4', { maxUses: 1 })
  await redeemInviteCode(db, { uid: 'u3', code: 'AAAAAAAAAAA4', nowMs: NOW })
  assert.equal((await db.doc('inviteCodes/AAAAAAAAAAA4').get()).data()!.expireAtMs, NOW + USED_UP_KEEP_MS)
  const e = await errorOf(redeemInviteCode(db, { uid: 'u4', code: 'AAAAAAAAAAA4', nowMs: NOW }))
  assert.deepEqual([e.code, e.status], ['code_used_up', 410])
  assert.equal(await roleOf('u4'), null)
})

test('並發搶最後一個名額：只有一個人成功，次數不會超過上限', async () => {
  await seed('AAAAAAAAAAA5', { maxUses: 1 })
  const results = await Promise.allSettled(['c1', 'c2', 'c3', 'c4', 'c5'].map((uid) => redeemInviteCode(db, { uid, code: 'AAAAAAAAAAA5', nowMs: NOW })))
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  const c = (await db.doc('inviteCodes/AAAAAAAAAAA5').get()).data()!
  assert.equal(c.usedCount, 1)
  assert.equal(c.usedBy.length, 1)
})

test('不存在、格式不對、過期、碼本身發了 admin 都拒絕，且不改權限', async () => {
  await seed('AAAAAAAAAAA6', { expireAtMs: NOW })
  await seed('AAAAAAAAAAA7', { role: 'admin' })
  const cases = [['AAAAAAAAAAAA', 'code_not_found'], ['nope', 'code_not_found'], ['AAAAAAAAAAA6', 'code_expired'], ['AAAAAAAAAAA7', 'code_invalid']]
  for (const [code, want] of cases) {
    const e = await errorOf(redeemInviteCode(db, { uid: 'u5', code, nowMs: NOW }))
    assert.equal(e.code, want, code)
  }
  assert.equal(await roleOf('u5'), null)
})

test('只升不降：vip 輸入 paid 碼、管理員輸入任何碼，權限都不變，次數不扣', async () => {
  await seed('AAAAAAAAAAA8', { role: 'paid', maxUses: 5 })
  await db.doc('plans/v1').set({ role: 'vip' })
  await db.doc('plans/a1').set({ role: 'admin' })
  for (const uid of ['v1', 'a1']) {
    const e = await errorOf(redeemInviteCode(db, { uid, code: 'AAAAAAAAAAA8', nowMs: NOW }))
    assert.equal(e.code, 'not_an_upgrade')
  }
  assert.equal(await roleOf('v1'), 'vip')
  assert.equal(await roleOf('a1'), 'admin')
  assert.equal((await db.doc('inviteCodes/AAAAAAAAAAA8').get()).data()!.usedCount, 0)
})

test('paid 可以用 vip 碼升級', async () => {
  await seed('AAAAAAAAAAA9', { role: 'vip' })
  await db.doc('plans/p1').set({ role: 'paid' })
  await redeemInviteCode(db, { uid: 'p1', code: 'AAAAAAAAAAA9', nowMs: NOW })
  assert.equal(await roleOf('p1'), 'vip')
})

test('purgeExpired：過期與用完一天後的邀請碼被清掉，沒過期的留著', async () => {
  const now = Date.now()
  await seed('BBBBBBBBBBB2', { expireAtMs: now - 1000 })
  await seed('BBBBBBBBBBB3', { expireAtMs: now + 100_000 })
  const deleted = await purgeExpired(db, now, 50)
  assert.ok(deleted.includes('inviteCodes/BBBBBBBBBBB2'))
  assert.equal((await db.doc('inviteCodes/BBBBBBBBBBB3').get()).exists, true)
})
