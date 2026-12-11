import { test } from 'node:test'
import assert from 'node:assert/strict'
import { balanceDeltas, deltasForChange, computeBalance, planBalanceRepair } from '../../../../src/features/ledger/balance.ts'

const expense = (o = {}) => ({ type: 'expense', accountId: 'a', amount: 100, currency: 'TWD', source: { type: 'manual' }, ...o })
const income = (o = {}) => ({ type: 'income', accountId: 'a', amount: 500, currency: 'TWD', source: { type: 'manual' }, ...o })
const transfer = (o = {}) => ({ type: 'transfer', accountId: 'a', amount: 4200, currency: 'TWD', toAccountId: 'b', toAmount: 20000, source: { type: 'manual' }, ...o })

test('支出減少帳戶餘額、收入增加', () => {
  assert.deepEqual(balanceDeltas(expense() as never), { a: -100 })
  assert.deepEqual(balanceDeltas(income() as never), { a: 500 })
})

test('跨幣別帳目以扣款金額計算餘額', () => {
  assert.deepEqual(balanceDeltas(expense({ currency: 'JPY', amount: 14500, accountAmount: 3050 }) as never), { a: -3050 })
  assert.deepEqual(balanceDeltas(income({ currency: 'USD', amount: 10, accountAmount: 315 }) as never), { a: 315 })
})

test('轉帳：轉出帳戶減轉出金額、轉入帳戶加轉入金額（可不同幣別）', () => {
  assert.deepEqual(balanceDeltas(transfer() as never), { a: -4200, b: 20000 })
})

test('快照帳目（群組同步、尚未匯入）不影響餘額；匯入後（detached）才計入', () => {
  const group = { type: 'group', groupId: 'g', kind: 'expense', itemId: 'e' }
  assert.deepEqual(balanceDeltas(expense({ source: group }) as never), {})
  assert.deepEqual(balanceDeltas(expense({ source: { ...group, detached: true } }) as never), { a: -100 })
})

test('沒有帳目時沒有增量', () => {
  assert.deepEqual(balanceDeltas(null), {})
  assert.deepEqual(balanceDeltas(undefined), {})
})

test('deltasForChange：新增、刪除、編輯', () => {
  assert.deepEqual(deltasForChange(null, expense() as never), { a: -100 })
  assert.deepEqual(deltasForChange(expense() as never, null), { a: 100 })
  assert.deepEqual(deltasForChange(expense() as never, expense({ amount: 150 }) as never), { a: -50 })
})

test('deltasForChange：換帳戶、改種類，沒有變化的不出現', () => {
  assert.deepEqual(deltasForChange(expense() as never, expense({ accountId: 'b', amount: 150 }) as never), { a: 100, b: -150 })
  assert.deepEqual(deltasForChange(expense() as never, income() as never), { a: 600 })
  assert.deepEqual(deltasForChange(expense() as never, expense({ title: '改備註' }) as never), {})
  assert.deepEqual(deltasForChange(transfer() as never, transfer({ toAmount: 21000 }) as never), { b: 1000 })
})

test('deltasForChange：快照帳目匯入成一般帳目時才出現增量', () => {
  const snap = expense({ source: { type: 'group', groupId: 'g', kind: 'expense', itemId: 'e' } })
  const imported = { ...snap, accountId: 'b', source: { ...snap.source, detached: true } }
  assert.deepEqual(deltasForChange(snap as never, imported as never), { b: -100 })
})

test('computeBalance：初始餘額加上該帳戶的所有帳目，略過快照與無關帳戶', () => {
  const a = { id: 'a', initialBalance: 1000 }
  const txs = [
    expense(), // −100
    income(), // +500
    transfer(), // −4200 (a → b)
    transfer({ accountId: 'b', toAccountId: 'a', amount: 20000, toAmount: 4000 }), // +4000
    expense({ accountId: 'c', amount: 999 }),
    expense({ source: { type: 'group', groupId: 'g', kind: 'expense', itemId: 'e' } }),
  ]
  assert.equal(computeBalance(a as never, txs as never), 1000 - 100 + 500 - 4200 + 4000)
})

test('computeBalance：小數不累積誤差、信用卡可為負', () => {
  const card = { id: 'a', initialBalance: -7590 }
  assert.equal(computeBalance(card as never, [expense({ amount: 0.1 }) as never, expense({ amount: 0.2 }) as never]), -7590.3)
  assert.equal(computeBalance({ id: 'a', initialBalance: 0 } as never, [expense({ amount: 0.1 }) as never, income({ amount: 0.1 }) as never]), 0)
})

test('planBalanceRepair：只回傳餘額不一致的一般帳戶，快照帳戶略過', () => {
  const accounts = [
    { id: 'cash', kind: 'normal', initialBalance: 100, balance: 100 },
    { id: 'bank', kind: 'normal', initialBalance: 0, balance: 999 },
    { id: 'snap_g', kind: 'group', initialBalance: 0, balance: 5 },
  ]
  const txs = [
    { id: '1', type: 'expense', accountId: 'cash', amount: 30 },
    { id: '2', type: 'income', accountId: 'bank', amount: 500 },
    { id: '3', type: 'transfer', accountId: 'cash', toAccountId: 'bank', amount: 20, toAmount: 20 },
  ]
  assert.deepEqual(planBalanceRepair(accounts as never, txs as never), [
    { id: 'cash', from: 100, to: 50 },
    { id: 'bank', from: 999, to: 520 },
  ])
})
