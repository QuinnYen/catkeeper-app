import test from 'node:test'
import assert from 'node:assert/strict'
import { sortAccounts } from '../../../../src/features/ledger/accountOrder.ts'
import type { Account } from '../../../../src/types/ledger.ts'

const acc = (id: string, ms: number | null, order?: number): Account => ({ id, name: id, type: 'cash', currency: 'TWD', createdAt: ms === null ? null : { toMillis: () => ms }, order } as Account)
const ids = (list: Account[]) => sortAccounts(list).map((a) => a.id)

test('沒排過序：照建立時間，待確認的排最後', () => {
  assert.deepEqual(ids([acc('c', null), acc('b', 2), acc('a', 1)]), ['a', 'b', 'c'])
})

test('排過序的照 order，之後新增的排在後面', () => {
  assert.deepEqual(ids([acc('new', 9), acc('a', 1, 1), acc('b', 2, 0)]), ['b', 'a', 'new'])
})
