import test from 'node:test'
import assert from 'node:assert/strict'
import { initialForm, validateForm, formToRule, effectiveUidsOf, backfillCount } from '../../../src/utils/groupRecurringForm.ts'
import { buildRecurringEntry } from '../../../src/utils/groupRecurring.ts'

const members = ['a', 'b', 'c']
const base = () => initialForm({ memberUids: members, uid: 'b', baseCurrency: 'TWD', today: '2026-12-08' })
const filled = (extra = {}) => ({ ...base(), title: '房租', amount: '9000', ...extra })

test('initialForm：新增的預設值', () => {
  const f = base()
  assert.equal(f.paidBy, 'b')
  assert.equal(f.splitType, 'equal')
  assert.deepEqual(f.subsetMembers, { a: true, b: true, c: true })
  assert.deepEqual(f.shares, { a: '1', b: '1', c: '1' })
  assert.deepEqual(f.customAmounts, { a: '', b: '', c: '' })
  assert.equal(f.startDate, '2026-12-08')
  assert.equal(f.monthDay, 8)
  assert.equal(f.endMode, 'never')
  assert.equal(initialForm({ memberUids: members, uid: 'zzz', baseCurrency: 'TWD', today: '2026-12-31' }).paidBy, 'a')
  assert.equal(initialForm({ memberUids: members, uid: 'a', baseCurrency: 'TWD', today: '2026-12-31' }).monthDay, 28)
})

test('validateForm：各種錯誤', () => {
  assert.equal(validateForm(filled(), members), null)
  assert.equal(validateForm(filled({ title: ' ' }), members), 'name')
  assert.equal(validateForm(filled({ amount: '0' }), members), 'amount')
  assert.equal(validateForm(filled({ multiPayer: true, payerAmounts: { a: '4000', b: '4000', c: '' } }), members), 'payerSum')
  assert.equal(validateForm(filled({ splitType: 'subset', subsetMembers: { a: false, b: false, c: false } }), members), 'subset')
  assert.equal(validateForm(filled({ splitType: 'shares', shares: { a: '0', b: '0', c: '0' } }), members), 'shares')
  assert.equal(validateForm(filled({ splitType: 'percentage', percentages: { a: '50', b: '40', c: '' } }), members), 'percentage')
  assert.equal(validateForm(filled({ splitType: 'custom', customAmounts: { a: '1', b: '', c: '' } }), members), 'custom')
  assert.equal(validateForm(filled({ startDate: '' }), members), 'date')
  assert.equal(validateForm(filled({ endMode: 'date', endDate: '2026-01-01' }), members), 'endDate')
  assert.equal(validateForm(filled({ endMode: 'count', endCount: '0' }), members), 'endCount')
  assert.equal(validateForm(filled({ endMode: 'count', endCount: '12' }), members), null)
})

test('formToRule：均分與多人付款', () => {
  const r = formToRule(filled({ multiPayer: true, payerAmounts: { a: '6000', b: '3000', c: '' } }), members)
  assert.deepEqual(r.paidBy, { a: 6000, b: 3000 })
  assert.equal(r.splitUids, undefined)
  assert.equal(r.monthDay, 8)
  assert.equal(r.note, undefined)
  assert.deepEqual(formToRule(filled(), members).paidBy, { b: 9000 })
})

test('formToRule：各分帳法只存對應欄位', () => {
  const sub = formToRule(filled({ splitType: 'subset', subsetMembers: { a: true, b: false, c: true } }), members)
  assert.deepEqual(sub.splitUids, ['a', 'c'])
  const sh = formToRule(filled({ splitType: 'shares', shares: { a: '1', b: '2', c: '0' } }), members)
  assert.deepEqual(sh.shares, { a: 1, b: 2 })
  assert.deepEqual(sh.splitUids, ['a', 'b'])
  const pc = formToRule(filled({ splitType: 'percentage', percentages: { a: '60', b: '40', c: '' } }), members)
  assert.deepEqual(pc.percentages, { a: 60, b: 40 })
  const cu = formToRule(filled({ splitType: 'custom', customAmounts: { a: '3000', b: '6000', c: '' } }), members)
  assert.deepEqual(cu.customAmounts, { a: 3000, b: 6000 })
  assert.equal(cu.shares, undefined)
})

test('結束條件與頻率的欄位', () => {
  const c = formToRule(filled({ endMode: 'count', endCount: '6', endDate: '2027-01-01', frequency: 'weekly' }), members)
  assert.equal(c.endCount, 6)
  assert.equal(c.endDate, undefined)
  assert.equal(c.monthDay, undefined)
  assert.equal(formToRule(filled({ endMode: 'date', endDate: '2027-01-01' }), members).endDate, '2027-01-01')
})

test('編輯往返：規則 → 表單 → 規則 不變，且能產生帳目', () => {
  for (const extra of [
    {},
    { splitType: 'subset', subsetMembers: { a: true, b: false, c: true } },
    { splitType: 'shares', shares: { a: '1', b: '2', c: '0' } },
    { splitType: 'percentage', percentages: { a: '60', b: '40', c: '' } },
    { splitType: 'custom', customAmounts: { a: '3000', b: '6000', c: '' } },
    { multiPayer: true, payerAmounts: { a: '6000', b: '3000', c: '' } },
    { kind: 'income', category: 'refund' },
  ]) {
    const rule = { id: 'r1', createdBy: 'a', ...formToRule(filled(extra), members) }
    const back = formToRule(initialForm({ memberUids: members, uid: 'a', baseCurrency: 'TWD', today: '2026-12-08', rule }), members)
    assert.deepEqual(back, formToRule(filled(extra), members))
    const e = buildRecurringEntry({ rule, scheduled: '2026-12-08', members, baseCurrency: 'TWD', rate: 1 })
    assert.equal(e.degraded, false)
    assert.equal(e.data.amount, 9000)
  }
})

test('編輯時已離開的成員被丟掉', () => {
  const rule = { id: 'r1', ...formToRule(filled({ splitType: 'subset', subsetMembers: { a: true, b: true, c: false } }), members) }
  const f = initialForm({ memberUids: ['a', 'c'], uid: 'a', baseCurrency: 'TWD', today: '2026-12-08', rule })
  assert.deepEqual(f.subsetMembers, { a: true, c: false })
  assert.deepEqual(effectiveUidsOf(f, ['a', 'c']), ['a'])
})

test('backfillCount：起始日在過去才補，含結束條件', () => {
  const f = (extra?: Record<string, unknown>) => filled({ startDate: '2026-09-05', monthDay: 5, ...extra })
  assert.equal(backfillCount(f(), '2026-12-08'), 4)
  assert.equal(backfillCount(f({ endMode: 'count', endCount: '2' }), '2026-12-08'), 2)
  assert.equal(backfillCount(f({ startDate: '2027-01-01' }), '2026-12-08'), 0)
  assert.equal(backfillCount(f({ endMode: 'date', endDate: '' }), '2026-12-08'), 4)
})
