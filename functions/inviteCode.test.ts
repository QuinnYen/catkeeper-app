import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeCode, formatCode, planRedeem, GRANTABLE_ROLES, CODE_LENGTH } from './inviteCode.ts'
import { isUpgrade } from './plan.ts'
import { loose } from '../scripts/tests/helpers/loose.ts'

const NOW = 1_800_000_000_000
const base = { role: 'vip', maxUses: 1, usedCount: 0, usedBy: [], expireAtMs: NOW + 1000 }
const plan = (over: Record<string, unknown> = {}, ctx: Record<string, unknown> = {}) => loose(planRedeem({ codeData: { ...base, ...over } as never, uid: 'u1', currentRole: 'free', nowMs: NOW, ...ctx }))

test('normalizeCode：去掉空白與連字號、轉大寫；格式或字元不對回傳 null', () => {
  assert.equal(normalizeCode('abcd-efgh-jkmn'), 'ABCDEFGHJKMN')
  assert.equal(normalizeCode('  ABCD EFGH JKMN '), 'ABCDEFGHJKMN')
  for (const bad of ['', 'ABCDEFGHJKM', 'ABCDEFGHJKMNP', 'ABCDEFGHJKM0', 'ABCDEFGHJKMI', 'ABCDEFGHJK/N', '../x/../y/z!', null, undefined, 123, {}]) {
    assert.equal(normalizeCode(bad), null, String(bad))
  }
  assert.equal(normalizeCode('A'.repeat(CODE_LENGTH)), 'A'.repeat(CODE_LENGTH))
})

test('formatCode：每四碼一組', () => {
  assert.equal(formatCode('ABCDEFGHJKMN'), 'ABCD-EFGH-JKMN')
})

test('GRANTABLE_ROLES 只有 vip、paid（不能用碼發 admin 與 free）', () => {
  assert.deepEqual([...GRANTABLE_ROLES].sort(), ['paid', 'vip'])
})

test('planRedeem：正常兌換，最後一個名額標記 usedUp', () => {
  assert.deepEqual(plan(), { ok: true, role: 'vip', usedUp: true })
  assert.deepEqual(plan({ maxUses: 5, usedCount: 2 }), { ok: true, role: 'vip', usedUp: false })
  assert.deepEqual(plan({ maxUses: 5, usedCount: 4 }), { ok: true, role: 'vip', usedUp: true })
})

test('planRedeem：不存在、碼本身不合法、過期、用完、已用過', () => {
  assert.equal(loose(planRedeem({ codeData: null, uid: 'u1', currentRole: 'free', nowMs: NOW })).error, 'code_not_found')
  assert.equal(plan({ role: 'admin' }).error, 'code_invalid')
  assert.equal(plan({ role: 'free' }).error, 'code_invalid')
  assert.equal(plan({ role: 'root' }).error, 'code_invalid')
  assert.equal(plan({ maxUses: 0 }).error, 'code_invalid')
  assert.equal(plan({ expireAtMs: NOW }).error, 'code_expired')
  assert.equal(plan({ expireAtMs: NOW - 1 }).error, 'code_expired')
  assert.equal(plan({ maxUses: 2, usedCount: 2 }).error, 'code_used_up')
  assert.equal(plan({ maxUses: 5, usedCount: 1, usedBy: ['u1'] }).error, 'already_redeemed')
})

test('planRedeem：只升不降（同級、較低、管理員都不是升級）', () => {
  assert.equal(plan({ role: 'paid' }, { currentRole: 'vip' }).error, 'not_an_upgrade')
  assert.equal(plan({ role: 'vip' }, { currentRole: 'vip' }).error, 'not_an_upgrade')
  assert.equal(plan({ role: 'vip' }, { currentRole: 'admin' }).error, 'not_an_upgrade')
  assert.equal(plan({ role: 'vip' }, { currentRole: 'paid' }).ok, true)
  assert.equal(plan({ role: 'paid' }, { currentRole: 'bogus' }).ok, true)
})

test('isUpgrade', () => {
  assert.equal(isUpgrade('free', 'paid'), true)
  assert.equal(isUpgrade('vip', 'paid'), false)
  assert.equal(isUpgrade('admin', 'vip'), false)
})
