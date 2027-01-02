import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeNetWorth, netWorthCurrencies } from '../../../../src/features/ledger/netWorth.ts'

const accounts = [
  { id: 'cash', kind: 'normal', currency: 'TWD', balance: 1000 },
  { id: 'jp', kind: 'normal', currency: 'JPY', balance: 10000 },
  { id: 'snap_g', kind: 'group', currency: 'TWD', balance: 0, syncedNet: -999 },
]

test('computeNetWorth：外幣依匯率換算，快照帳戶不計入', () => {
  const r = computeNetWorth({ accounts: accounts as never, baseCurrency: 'TWD', rates: { JPY: 0.21 } })
  assert.deepEqual(r, { total: 3100, estimated: true, missing: [] })
})

test('computeNetWorth：缺匯率的外幣不計入並回報', () => {
  const r = computeNetWorth({ accounts: accounts as never, baseCurrency: 'TWD', rates: {} })
  assert.deepEqual(r, { total: 1000, estimated: true, missing: ['JPY'] })
})

test('computeNetWorth：只有統計幣別帳戶時不是估算；負餘額（信用卡）會扣掉', () => {
  const r = computeNetWorth({ accounts: [{ id: 'a', kind: 'normal', currency: 'TWD', balance: 500 } as never, { id: 'c', kind: 'normal', currency: 'TWD', balance: -200 } as never], baseCurrency: 'TWD' })
  assert.deepEqual(r, { total: 300, estimated: false, missing: [] })
})

test('netWorthCurrencies：需要匯率的外幣，去重且不含快照帳戶', () => {
  assert.deepEqual(netWorthCurrencies([...(accounts as never), { id: 'x', kind: 'normal' as never, currency: 'JPY' }, { id: 'snap', kind: 'group' as never, currency: 'USD' }] as never, 'TWD'), ['JPY'])
})

test('設為不計入的帳戶不算進淨資產，也不需要它的匯率', () => {
  const accounts = [
    { id: 'a', name: 'a', type: 'bank', currency: 'TWD', balance: 100 },
    { id: 'b', name: 'b', type: 'bank', currency: 'JPY', balance: 500, excluded: true },
  ]
  assert.deepEqual(computeNetWorth({ accounts, baseCurrency: 'TWD' }), { total: 100, estimated: false, missing: [] })
  assert.deepEqual(netWorthCurrencies(accounts, 'TWD'), [])
})
