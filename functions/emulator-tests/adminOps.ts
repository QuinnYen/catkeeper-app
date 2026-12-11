// adminOps.js 的 Firestore 整合測試：只有管理員能呼叫、發放、列出、修改、刪除邀請碼，以及調整使用者權限。
// 需要 Firestore 模擬器，用 npm run test:merge 執行。
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { runAdminAction } from '../adminOps.ts'
import { redeemInviteCode, normalizeCode } from '../inviteCode.ts'
import type { Doc } from '../test-utils/mocks.ts'
import type { Firestore } from 'firebase-admin/firestore'

let db: Firestore
before(async () => {
  initializeApp({ projectId: 'demo-catsplit-adminops' })
  db = getFirestore()
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-catsplit-adminops/databases/(default)/documents', { method: 'DELETE' })
  await db.doc('plans/admin1').set({ role: 'admin' })
  await db.doc('plans/vip1').set({ role: 'vip' })
})

const NOW = 1_800_000_000_000
const DAY = 24 * 3600 * 1000
const run = async (callerUid: string, body: Doc, extra: Doc = {}): Promise<Doc> => (await runAdminAction(db, { callerUid, body, nowMs: NOW, ...extra })) as Doc
const errorOf = async (p: Promise<unknown>) => { try { await p } catch (e) { return e as { code?: string; status?: number; extra?: Record<string, unknown> } } assert.fail('expected an error') }

test('非管理員（free、vip、沒有權限文件）一律 403，什麼都不會寫', async () => {
  for (const uid of ['nobody', 'vip1']) {
    const e = await errorOf(run(uid, { action: 'createCodes', role: 'vip', count: 1 }))
    assert.deepEqual([e.code, e.status], ['forbidden', 403])
  }
  assert.equal((await db.collection('inviteCodes').get()).size, 0)
})

test('未知的 action 回 invalid_request', async () => {
  assert.equal((await errorOf(run('admin1', { action: 'dropEverything' }))).code, 'invalid_request')
  assert.equal((await errorOf(run('admin1', undefined as never))).code, 'invalid_request')
})

test('發放：寫入指定數量，每組碼都能被兌換流程正規化；欄位正確', async () => {
  const r = await run('admin1', { action: 'createCodes', role: 'vip', count: 3, maxUses: 5, expireAtMs: NOW + 10 * DAY, note: '活動 A' })
  assert.equal(r.codes.length, 3)
  assert.equal(new Set(r.codes).size, 3)
  for (const c of r.codes) {
    assert.match(c, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    const d = (await db.doc(`inviteCodes/${normalizeCode(c)}`).get()).data()!
    assert.deepEqual([d.role, d.maxUses, d.usedCount, d.usedBy, d.expireAtMs, d.createdBy, d.note], ['vip', 5, 0, [], NOW + 10 * DAY, 'admin1', '活動 A'])
  }
})

test('發放輸入不合法時，錯誤帶有是哪一欄（field）', async () => {
  const field = async (body: Doc) => (await errorOf(run('admin1', { action: 'createCodes', ...body }))).extra?.field
  assert.equal(await field({ role: 'vip', count: 99 }), 'count')
  assert.equal(await field({ role: 'vip', count: 1, maxUses: 5000 }), 'maxUses')
  assert.equal(await field({ role: 'vip', count: 1, expireAtMs: NOW - 1 }), 'expire')
  assert.equal(await field({ role: 'admin', count: 1 }), 'role')
  assert.equal(await field({ role: 'vip', count: 1, note: 'x'.repeat(31) }), 'note')
})

test('發放：碰到已存在的碼會重抽，不會覆蓋', async () => {
  await db.doc('inviteCodes/AAAAAAAAAAAA').set({ role: 'paid', maxUses: 1, usedCount: 0, usedBy: [], expireAtMs: NOW + DAY, createdAtMs: 1, createdBy: 'x', note: 'keep' })
  let n = 0
  const rng = (max: number) => (n++ < 12 ? 0 : (n % (max - 1)) + 1) // 第一組先抽到已存在的 AAAAAAAAAAAA，之後才抽別的
  const r = await run('admin1', { action: 'createCodes', role: 'vip', count: 1 }, { rng })
  assert.notEqual(normalizeCode(r.codes[0]), 'AAAAAAAAAAAA')
  assert.equal((await db.doc('inviteCodes/AAAAAAAAAAAA').get()).data()!.note, 'keep')
})

test('管理：列出（新到舊）、改到期日與次數、次數不能低於已使用、刪除', async () => {
  await db.doc('inviteCodes/CCCCCCCCCCCC').set({ role: 'paid', maxUses: 3, usedCount: 2, usedBy: ['a', 'b'], expireAtMs: NOW + DAY, createdAtMs: NOW + 999_999, createdBy: 'admin1', note: null })
  const list = (await run('admin1', { action: 'listCodes' })).codes
  assert.equal(list[0].code, 'CCCC-CCCC-CCCC') // 最新的排最前面
  assert.deepEqual([list[0].role, list[0].maxUses, list[0].usedCount], ['paid', 3, 2])

  await run('admin1', { action: 'updateCode', code: 'cccc-cccc-cccc', expireAtMs: NOW + 5 * DAY, maxUses: 10 })
  const d = (await db.doc('inviteCodes/CCCCCCCCCCCC').get()).data()!
  assert.deepEqual([d.expireAtMs, d.maxUses], [NOW + 5 * DAY, 10])

  assert.equal((await errorOf(run('admin1', { action: 'updateCode', code: 'CCCCCCCCCCCC', maxUses: 1 }))).code, 'max_uses_too_low')
  assert.equal((await errorOf(run('admin1', { action: 'updateCode', code: 'CCCCCCCCCCCC', expireAtMs: NOW - 1 }))).code, 'invalid_request')
  assert.equal((await errorOf(run('admin1', { action: 'updateCode', code: 'DDDDDDDDDDDD', maxUses: 2 }))).code, 'code_not_found')
  assert.equal((await errorOf(run('admin1', { action: 'updateCode', code: 'CCCCCCCCCCCC' }))).code, 'invalid_request')

  await run('admin1', { action: 'deleteCode', code: 'CCCC-CCCC-CCCC' })
  assert.equal((await db.doc('inviteCodes/CCCCCCCCCCCC').get()).exists, false)
  await run('admin1', { action: 'deleteCode', code: 'CCCCCCCCCCCC' }) // 重複刪除不出錯
})

test('發出去的碼能被兌換，兌換後使用者出現在權限清單', async () => {
  const { codes } = await run('admin1', { action: 'createCodes', role: 'paid', count: 1 })
  await redeemInviteCode(db, { uid: 'newbie', code: codes[0], nowMs: NOW })
  await db.doc('users/newbie').set({ name: 'LINE 名' })
  const { users } = await run('admin1', { action: 'listPlans' })
  const me = users.find((u: Doc) => u.uid === 'newbie')
  assert.deepEqual([me.role, me.name], ['paid', 'LINE 名'])
  assert.deepEqual(users.map((u: Doc) => u.role).slice(0, 2), ['admin', 'vip']) // admin 最前面
  await db.doc('users/newbie/settings/profile').set({ nickname: '暱稱' })
  assert.equal((await run('admin1', { action: 'listPlans' })).users.find((u: Doc) => u.uid === 'newbie').name, '暱稱') // 暱稱優先
})

test('調整權限：降級、升級、設成 free 會刪掉文件；不能改管理員與自己，不能設成 admin', async () => {
  await run('admin1', { action: 'setUserRole', uid: 'vip1', role: 'paid' })
  const d = (await db.doc('plans/vip1').get()).data()!
  assert.deepEqual([d.role, d.updatedBy], ['paid', 'admin1'])
  await run('admin1', { action: 'setUserRole', uid: 'vip1', role: 'vip' })
  assert.equal((await db.doc('plans/vip1').get()).data()!.role, 'vip')
  await run('admin1', { action: 'setUserRole', uid: 'vip1', role: 'free' })
  assert.equal((await db.doc('plans/vip1').get()).exists, false)
  await run('admin1', { action: 'setUserRole', uid: 'fresh', role: 'vip' }) // 沒有文件的人也能直接設
  assert.equal((await db.doc('plans/fresh').get()).data()!.role, 'vip')

  assert.equal((await errorOf(run('admin1', { action: 'setUserRole', uid: 'admin1', role: 'free' }))).code, 'cannot_change_admin')
  await db.doc('plans/admin2').set({ role: 'admin' })
  assert.equal((await errorOf(run('admin1', { action: 'setUserRole', uid: 'admin2', role: 'paid' }))).code, 'cannot_change_admin')
  assert.equal((await db.doc('plans/admin2').get()).data()!.role, 'admin')
  for (const body of [{ uid: 'x', role: 'admin' }, { uid: 'x', role: 'root' }, { uid: '', role: 'vip' }, { uid: 'a/b', role: 'vip' }, { role: 'vip' }]) {
    assert.equal((await errorOf(run('admin1', { action: 'setUserRole', ...body }))).code, 'invalid_request', JSON.stringify(body))
  }
})
