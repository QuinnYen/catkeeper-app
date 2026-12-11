import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isValidUid, canReadPayeeMethods, publicMethodView, sortPublicMethods } from './payInfo.ts'
import { loose } from '../scripts/tests/helpers/loose.ts'

test('isValidUid：LINE userId 與內部 uid 可以，帶路徑符號或過長都不行', () => {
  assert.equal(isValidUid('U' + 'a'.repeat(32)), true)
  assert.equal(isValidUid('u_00000000000000000001'), true)
  for (const bad of ['', 'a/b', '../x', 'a b', 'x'.repeat(129), 123, null, undefined, { a: 1 }]) assert.equal(isValidUid(bad), false, String(bad))
})

const group = { members: ['U_caller', 'U_payee', 'p_guest1'] }

test('canReadPayeeMethods：兩個人都在群組才行', () => {
  assert.deepEqual(canReadPayeeMethods({ group, callerUid: 'U_caller', payeeUid: 'U_payee' }), { ok: true })
  // 訪客（p_）也能看收款人的收款方式
  assert.deepEqual(canReadPayeeMethods({ group, callerUid: 'p_guest1', payeeUid: 'U_payee' }), { ok: true })
})

test('canReadPayeeMethods：群組不存在、呼叫者不在群組、收款人不在群組、收款人是虛擬成員都拒絕', () => {
  assert.equal(loose(canReadPayeeMethods({ group: null, callerUid: 'U_caller', payeeUid: 'U_payee' })).reason, 'group_not_found')
  assert.equal(loose(canReadPayeeMethods({ group: {} as never, callerUid: 'U_caller', payeeUid: 'U_payee' })).reason, 'group_not_found')
  assert.equal(loose(canReadPayeeMethods({ group, callerUid: 'U_outsider', payeeUid: 'U_payee' })).reason, 'not_a_member')
  assert.equal(loose(canReadPayeeMethods({ group, callerUid: 'U_caller', payeeUid: 'U_other' })).reason, 'payee_not_member')
  assert.equal(loose(canReadPayeeMethods({ group, callerUid: 'U_caller', payeeUid: 'p_guest1' })).reason, 'no_account')
})

test('publicMethodView：只回傳需要的字串欄位，不帶 createdAt、isPublic 與其他欄位', () => {
  const view = publicMethodView('m1', { providerId: 'bank', value: '123', label: '主帳戶', bankCode: '004', isPublic: true, createdAt: { x: 1 }, secret: 'no', customName: 5 })
  assert.deepEqual(view, { id: 'm1', providerId: 'bank', value: '123', label: '主帳戶', bankCode: '004' })
})

test('publicMethodView：自行輸入的 qr 與 order 會帶出', () => {
  const view = publicMethodView('m2', { providerId: 'custom', customName: '支付寶', value: '', qr: 'https://qr.alipay.com/x', order: 2, isPublic: true })
  assert.deepEqual(view, { id: 'm2', providerId: 'custom', value: '', customName: '支付寶', qr: 'https://qr.alipay.com/x', order: 2 })
})

test('sortPublicMethods：依 order，沒有 order 的排後面，同順序依 id', () => {
  const sorted = sortPublicMethods([{ id: 'z' }, { id: 'b', order: 1 }, { id: 'a' }, { id: 'c', order: 0 }])
  assert.deepEqual(sorted.map(m => m.id), ['c', 'b', 'a', 'z'])
})
