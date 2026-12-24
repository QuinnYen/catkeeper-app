import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSettingsBackup, parseSettingsBackup, planSettingsMerge, hasAnythingToAdd, goalSavedAmount, SETTINGS_FORMAT } from '../../../../src/features/cloudBackup/settingsBackup.ts'
import type { BackupUser, CurrentSettings } from '../../../../src/features/cloudBackup/settingsBackup.ts'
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
const empty: CurrentSettings = { accounts: [], categories: [], trips: [], recurring: [], fx: null, spendMethods: [], savingsGoals: [] }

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
    ...empty,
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
  const cur = { ...empty, accounts: s.accounts, categories: s.categories, trips: s.trips, recurring: s.recurring }
  assert.equal(hasAnythingToAdd(planSettingsMerge(s, cur as never)), false)
})

const userPart = (): BackupUser => ({
  fx: { decimals: 2, rowsByBase: { TWD: ['JPY', 'USD'] } },
  spendMethods: [{ name: '玉山卡', type: 'credit', createdAt: 5 }],
  savingsGoals: [{ id: 'g1', title: '日本旅費', targetAmount: 50000, currency: 'TWD', createdAt: 6, entries: [
    { type: 'save', amount: 3000, title: '', date: '2026-01-05', createdAt: 7 },
    { type: 'withdraw', amount: 500, title: '買票', date: '2026-01-09', createdAt: 8 },
  ] }],
})

test('帳號層級資料：空帳號全部補進，新目標的已存金額是存款減提款', () => {
  const p = planSettingsMerge({ ...sample(), user: userPart() }, empty)
  assert.deepEqual(p.fx, userPart().fx)
  assert.equal(p.spendMethods.length, 1)
  assert.equal(p.savingsGoals.length, 1)
  assert.equal(p.savingsGoals[0].existingId, null)
  assert.equal(goalSavedAmount(p.savingsGoals[0].entries), 2500)
  assert.equal(hasAnythingToAdd(p), true)
})

test('帳號層級資料：已有匯率設定整份不動；付款方式與目標用名稱去重；既有目標只補缺的紀錄', () => {
  const cur: CurrentSettings = {
    ...empty,
    fx: { decimals: 0 },
    spendMethods: [{ id: 'm', name: ' 玉山卡 ', type: 'credit' }],
    savingsGoals: [{ id: 'other', title: '日本旅費', targetAmount: 50000, currency: 'TWD', entries: [{ type: 'save', amount: 3000, title: '', date: '2026-01-05' }] }],
  }
  const p = planSettingsMerge({ ...sample(), user: userPart() }, cur)
  assert.equal(p.fx, null)
  assert.equal(p.spendMethods.length, 0)
  assert.equal(p.savingsGoals.length, 1)
  assert.equal(p.savingsGoals[0].existingId, 'other')
  assert.deepEqual(p.savingsGoals[0].entries.map((e) => e.amount), [500])
})

test('version 1 的舊備份沒有 user 區塊也能還原；user 形狀不對會被擋', () => {
  const old = { ...sample(), version: 1 }
  assert.equal(parseSettingsBackup(old).ok, true)
  assert.equal(hasAnythingToAdd(planSettingsMerge(old, empty)), true)
  const bad = userPart(); bad.savingsGoals[0].targetAmount = -1
  assert.equal(loose(parseSettingsBackup({ ...sample(), user: bad })).reason, 'user')
})
