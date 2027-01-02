import { test } from 'node:test'
import assert from 'node:assert/strict'
import { duplicatesOf, invoiceCategory, mergedData, monthIdRange, type Invoice } from './match.ts'
import type { Transaction } from '../../types/ledger.ts'

const invoice: Invoice = { id: 'einv_20261231_AB1', date: '2026-12-31', amount: 65, currency: 'TWD', seller: '超商', sellerCategory: 'grocery', items: ['飲料', '麵包'] }
const tx = (patch: Partial<Transaction>): Transaction => ({ id: 't1', type: 'expense', date: '2026-12-31', amount: 65, currency: 'TWD', baseAmount: 65, exchangeRate: 1, accountId: 'cash', category: 'food', note: '午餐', source: { type: 'manual' }, ...patch })

test('只有手動記的同日同額支出算可能重複', () => {
  const others = [
    tx({ id: 'a', date: '2026-12-30' }), tx({ id: 'b', amount: 66 }), tx({ id: 'c', type: 'income' }), tx({ id: 'd', currency: 'JPY' }),
    tx({ id: 'einv_20261231_ZZ' }), tx({ id: 'e', source: { type: 'recurring', ruleId: 'r', scheduled: '2026-12-31' } }), tx({ id: 'f', source: { type: 'group', groupId: 'g', kind: 'expense', itemId: 'i' } }),
  ]
  assert.deepEqual(duplicatesOf(invoice, [...others, tx({}), tx({ id: 'fx', source: { type: 'fx' } })]).map((x) => x.id), ['t1', 'fx'])
})

test('合併：沿用帳戶、類別、旅程，標題備註換成發票的', () => {
  const data = mergedData(invoice, tx({ tripId: 'trip1' }))
  assert.equal(data.accountId, 'cash')
  assert.equal(data.category, 'food')
  assert.equal(data.tripId, 'trip1')
  assert.equal(data.title, '超商')
  assert.equal(data.note, '飲料, 麵包')
  assert.ok(!('id' in data) && !('createdAt' in data))
})

test('月份的 id 範圍', () => {
  const [from, to] = monthIdRange('2026-12')
  assert.ok(invoice.id >= from && invoice.id < to)
})

test('類別：上次選的 → 店家類別 → 其他', () => {
  const keys = ['shopping', 'daily', 'other']
  assert.equal(invoiceCategory(invoice, 'daily', keys), 'daily')
  assert.equal(invoiceCategory(invoice, undefined, keys), 'shopping')
  assert.equal(invoiceCategory(invoice, 'gone', keys), 'shopping')
  assert.equal(invoiceCategory({ sellerCategory: 'unknown' }, undefined, keys), 'other')
  assert.equal(invoiceCategory({ sellerCategory: 'transport' }, undefined, keys), 'other')
  assert.equal(invoiceCategory({ sellerCategory: 'unknown' }, undefined, ['food']), undefined)
})
