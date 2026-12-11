import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSettingsBackup, parseSettingsBackup, planSettingsMerge, hasAnythingToAdd, SETTINGS_FORMAT } from '../../../../src/features/cloudBackup/settingsBackup.ts'
import { loose } from '../../helpers/loose.ts'

const ledger = { id: 'L1', name: '日常', baseCurrency: 'TWD', monthStartDay: 1, createdAt: 1 }
const acc = (id: string, name: string, extra = {}) => ({ id, name, type: 'cash', currency: 'TWD', initialBalance: 100, balance: 999, kind: 'normal', ...extra })
const cat = (kind: string, key: string, order: number, name?: string) => ({ id: `${kind}_${key}`, kind, key, order, ...(name && { name }) })
const sample = () => buildSettingsBackup({
  ledger: ledger as never,
  accounts: [acc('a1', '現金') as never, acc('a2', '銀行') as never, { id: 'g', name: '群組', kind: 'group', currency: 'TWD' } as never],
  categories: [cat('expense', 'food', 0) as never, cat('expense', 'custom1', 1, '咖啡') as never],
  recurring: [{ id: 'r1', kind: 'expense', name: '房租', accountId: 'a1', amount: 1000, frequency: 'monthly', startDate: '2026-01-01', createdAt: 1 as never }],
  trips: [{ id: 't1', name: '日本', currency: 'JPY', homeCurrency: 'TWD' }],
  now: 5,
})
const empty = { accounts: [], categories: [], trips: [], recurring: [] }

test('設定檔不含帳目、餘額與群組快照帳戶', () => {
  const s = sample()
  assert.equal(s.format, SETTINGS_FORMAT)
  assert.equal((s as unknown as Record<string, unknown>).transactions, undefined)
  assert.equal(s.accounts.length, 2)
  assert.ok(s.accounts.every((a) => (a as unknown as Record<string, unknown>).balance === undefined))
})

test('parse：來回序列化可通過，錯格式被擋', () => {
  const r = parseSettingsBackup(JSON.parse(JSON.stringify(sample())))
  assert.equal(r.ok, true)
  assert.equal(r.summary.accounts, 2)
  assert.equal(loose(parseSettingsBackup({})).reason, 'format')
  assert.equal(loose(parseSettingsBackup({ ...sample(), version: 9 })).reason, 'version')
  assert.equal(loose(parseSettingsBackup({ ...sample(), accounts: [acc('a1', 'x'), acc('a1', 'y')] })).reason, 'duplicate')
  assert.equal(loose(parseSettingsBackup({ ...sample(), accounts: [acc('a1', '', {})] })).reason, 'account')
})

test('合併到空帳本：全部新增，餘額等於期初', () => {
  const p = planSettingsMerge(sample(), empty)
  assert.equal(p.accounts.length, 2)
  assert.equal(p.accounts[0].balance, 100)
  assert.equal(p.categories.length, 2)
  assert.equal(p.trips.length, 1)
  assert.equal(p.recurring.length, 1)
})

test('合併：同 id 或同名稱不重複新增，也不覆蓋', () => {
  const cur = {
    accounts: [acc('a1', '現金'), acc('zz', ' 銀行 ')],
    categories: [cat('expense', 'food', 0), cat('expense', 'x', 1, '咖啡')],
    trips: [{ id: 'other', name: '日本', currency: 'JPY' }],
    recurring: [],
  }
  const p = planSettingsMerge(sample(), cur as never)
  assert.equal(p.accounts.length, 0)
  assert.equal(p.categories.length, 0)
  assert.equal(p.trips.length, 0)
  // 固定項目引用的帳戶 a1 對應到現有帳戶，仍會新增
  assert.equal(p.recurring.length, 1)
  assert.equal(hasAnythingToAdd(p), true)
})

test('合併：名稱相同但幣別不同的帳戶視為不同；固定項目改用現有帳戶 id', () => {
  const cur = { ...empty, accounts: [acc('x9', '現金', { currency: 'JPY' }), acc('m1', '銀行')] }
  const p = planSettingsMerge(sample(), cur as never)
  assert.deepEqual(p.accounts.map((a) => a.id), ['a1'])
  const s = sample()
  s.recurring[0].accountId = 'a2'
  const p2 = planSettingsMerge(s, cur as never)
  assert.equal(p2.recurring[0].accountId, 'm1')
})

test('合併：新類別排在現有類別之後；已有固定項目不重複；孤兒規則跳過', () => {
  const cur = { ...empty, categories: [cat('expense', 'food', 0), cat('expense', 'b', 7)] }
  const p = planSettingsMerge(sample(), cur as never)
  assert.equal(p.categories[0].order, 8)
  const s = sample()
  s.recurring.push({ id: 'r2', kind: 'expense', name: '孤兒', accountId: 'nope', amount: 1, frequency: 'monthly', startDate: '2026-01-01' } as never)
  assert.equal(planSettingsMerge(s, empty).skipped.recurring, 1)
  const cur2 = { ...empty, recurring: [{ id: 'r1', name: '房租', amount: 1000, frequency: 'monthly', accountId: 'a1' }] }
  assert.equal(planSettingsMerge(sample(), cur2 as never).recurring.length, 0)
})

test('已完整存在時沒有東西可加', () => {
  const s = sample()
  const cur = { accounts: s.accounts, categories: s.categories, trips: s.trips, recurring: s.recurring }
  assert.equal(hasAnythingToAdd(planSettingsMerge(s, cur as never)), false)
})
