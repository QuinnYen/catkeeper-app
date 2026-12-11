import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateCode, parseCreateInput, checkExpire, MAX_COUNT, MAX_USES, DEFAULT_EXPIRE_DAYS } from './adminOps.ts'
import { CODE_ALPHABET, CODE_LENGTH, normalizeCode } from './inviteCode.ts'

const NOW = 1_800_000_000_000
const DAY = 24 * 3600 * 1000
const code = (e: unknown) => (e as { code?: string } | null)?.code

test('generateCode：長度、字元集正確，且能通過 normalizeCode；rng 每個位置都被用到', () => {
  const c = generateCode()
  assert.equal(c.length, CODE_LENGTH)
  assert.ok([...c].every((ch) => CODE_ALPHABET.includes(ch)))
  assert.equal(normalizeCode(c), c)
  const calls: number[] = []
  const fixed = generateCode((n) => { calls.push(n); return 0 })
  assert.equal(fixed, CODE_ALPHABET[0].repeat(CODE_LENGTH))
  assert.deepEqual(calls, Array(CODE_LENGTH).fill(CODE_ALPHABET.length))
})

test('generateCode：1000 組沒有重複（隨機性的基本檢查）', () => {
  assert.equal(new Set(Array.from({ length: 1000 }, () => generateCode())).size, 1000)
})

test('parseCreateInput：預設次數 1、到期日 30 天後、備註 trim', () => {
  const r = parseCreateInput({ role: 'vip', count: 3, note: '  活動  ' }, NOW)
  assert.deepEqual(r, { role: 'vip', count: 3, maxUses: 1, expireAtMs: NOW + DEFAULT_EXPIRE_DAYS * DAY, note: '活動' })
  assert.equal(parseCreateInput({ role: 'paid', count: 1, maxUses: 50, expireAtMs: NOW + DAY }, NOW).expireAtMs, NOW + DAY)
  assert.equal(parseCreateInput({ role: 'paid', count: 1, note: '   ' }, NOW).note, null)
})

test('parseCreateInput：不能發 admin 與 free，數量、次數、備註、到期日超出範圍都拒絕', () => {
  const ok = { role: 'vip', count: 1 }
  const rejects = [
    { ...ok, role: 'admin' }, { ...ok, role: 'free' }, { ...ok, role: 'root' }, { ...ok, role: undefined },
    { ...ok, count: 0 }, { ...ok, count: MAX_COUNT + 1 }, { ...ok, count: 1.5 }, { ...ok, count: '3' },
    { ...ok, maxUses: 0 }, { ...ok, maxUses: MAX_USES + 1 },
    { ...ok, note: 'x'.repeat(31) }, { ...ok, note: 5 },
    { ...ok, expireAtMs: NOW }, { ...ok, expireAtMs: NOW - 1 }, { ...ok, expireAtMs: 8.64e15 + 1 }, { ...ok, expireAtMs: 'tomorrow' },
    null, undefined,
  ]
  for (const input of rejects) assert.throws(() => parseCreateInput(input, NOW), (e) => code(e) === 'invalid_request', JSON.stringify(input))
})

test('checkExpire：必須是未來，遠近不限（十年、百年後都可以）', () => {
  assert.equal(checkExpire(NOW + 1, NOW), NOW + 1)
  assert.equal(checkExpire(NOW + 10 * 365 * DAY, NOW), NOW + 10 * 365 * DAY)
  assert.equal(checkExpire(NOW + 100 * 365 * DAY, NOW), NOW + 100 * 365 * DAY)
  assert.throws(() => checkExpire(NOW, NOW))
  assert.throws(() => checkExpire(8.64e15 + 1, NOW)) // 超過 Date 能表示的範圍
  assert.throws(() => checkExpire(null, NOW))
})
