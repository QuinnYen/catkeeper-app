import { test } from 'node:test'
import assert from 'node:assert/strict'
import { matchTx, hasCriteria, parseAmount, rangeOf, EMPTY_CRITERIA, type SearchCriteria } from '../../../../src/features/ledger/search.ts'
import type { Transaction } from '../../../../src/types/ledger.ts'

const tx = (o: Partial<Transaction> = {}): Transaction => ({ id: 't', type: 'expense', date: '2026-11-24', amount: 100, baseAmount: 100, accountId: 'cash', category: 'food', ...o })
const names: Record<string, string> = { food: '餐飲', transport: '交通' }
const catName = (_type: string, key: string | undefined) => (key ? names[key] ?? key : '')
const c = (o: Partial<SearchCriteria> = {}): SearchCriteria => ({ ...EMPTY_CRITERIA, ...o })

test('matchTx：沒有條件全部符合', () => {
  assert.equal(matchTx(tx(), c(), catName), true)
})

test('matchTx：關鍵字比對標題、備註與類別名稱，不分大小寫，多個詞都要出現', () => {
  const t = tx({ title: 'Starbucks', note: '和小明', category: 'food' })
  assert.equal(matchTx(t, c({ text: 'starbucks' }), catName), true)
  assert.equal(matchTx(t, c({ text: '小明' }), catName), true)
  assert.equal(matchTx(t, c({ text: '餐飲' }), catName), true)
  assert.equal(matchTx(t, c({ text: 'star 小明' }), catName), true)
  assert.equal(matchTx(t, c({ text: 'star 小華' }), catName), false)
  assert.equal(matchTx(tx(), c({ text: '咖啡' }), catName), false)
})

test('matchTx：類型、類別、帳戶（含轉帳的轉入帳戶）', () => {
  assert.equal(matchTx(tx(), c({ kind: 'income' }), catName), false)
  assert.equal(matchTx(tx(), c({ kind: 'expense', category: 'food' }), catName), true)
  assert.equal(matchTx(tx(), c({ kind: 'expense', category: 'transport' }), catName), false)
  assert.equal(matchTx(tx(), c({ accountId: 'bank' }), catName), false)
  assert.equal(matchTx(tx({ type: 'transfer', toAccountId: 'bank', category: undefined }), c({ accountId: 'bank' }), catName), true)
})

test('matchTx：金額區間用統計幣別金額，含頭尾；轉帳沒有統計金額時用原金額', () => {
  const t = tx({ amount: 3, baseAmount: 100 })
  assert.equal(matchTx(t, c({ min: '100', max: '100' }), catName), true)
  assert.equal(matchTx(t, c({ min: '101' }), catName), false)
  assert.equal(matchTx(t, c({ max: '99.99' }), catName), false)
  assert.equal(matchTx(tx({ type: 'transfer', baseAmount: undefined as unknown as number, amount: 500 }), c({ min: '500' }), catName), true)
})

test('hasCriteria：只選日期範圍不算條件；空白關鍵字不算', () => {
  assert.equal(hasCriteria(c()), false)
  assert.equal(hasCriteria(c({ text: '  ' })), false)
  for (const o of [{ text: 'a' }, { kind: 'expense' as const }, { accountId: 'x' }, { min: '1' }, { max: '1' }]) assert.equal(hasCriteria(c(o)), true)
})

test('parseAmount：空白、非數字、負數回傳 null', () => {
  assert.equal(parseAmount('12.5'), 12.5)
  assert.equal(parseAmount('0'), 0)
  for (const bad of ['', '  ', 'abc', '-1']) assert.equal(parseAmount(bad), null)
})

test('rangeOf：今年、去年（日曆年）、近 90 天、全部', () => {
  assert.deepEqual(rangeOf('year', '2026-12-23'), { from: '2026-01-01', to: '2026-12-31' })
  assert.deepEqual(rangeOf('lastYear', '2026-12-23'), { from: '2025-01-01', to: '2025-12-31' })
  assert.deepEqual(rangeOf('days90', '2026-12-23'), { from: '2026-09-24', to: '2026-12-23' })
  assert.deepEqual(rangeOf('all', '2026-12-23'), { from: '0000-01-01', to: '9999-12-31' })
})

test('rangeOf：年開始月 4 時，今年是 2026-04-01 起的年度', () => {
  assert.deepEqual(rangeOf('year', '2026-12-23', 1, 4), { from: '2026-04-01', to: '2027-03-31' })
  assert.deepEqual(rangeOf('year', '2026-02-10', 1, 4), { from: '2025-04-01', to: '2026-03-31' })
})
