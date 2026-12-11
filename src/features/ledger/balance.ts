// 帳戶餘額。餘額存在帳戶文件的 balance，記帳時在同一個 batch 用 increment 更新；
// 這裡算「這筆帳目對各帳戶的增量」，以及重新計算（修復漂移）用的加總。
// 快照帳目（從群組同步、尚未匯入）不影響任何帳戶餘額。
import { isSnapshotTx } from './source.ts'
import { addMoney, roundMoney } from './money.ts'
import type { Account, Transaction } from '../../types/ledger.ts'

type Deltas = Record<string, number>
/** 算餘額只需要這幾個欄位（固定收支產生帳目前的資料也能傳進來） */
export type BalanceTx = Pick<Transaction, 'type' | 'accountId' | 'amount'> & Partial<Transaction>

const clean = (v: number) => (v === 0 ? 0 : v) // 避免 -0

const addTo = (map: Deltas, id: string, delta: number) => {
  map[id] = clean(addMoney(map[id] ?? 0, delta))
}

// 一筆帳目對各帳戶餘額的增量：{ [accountId]: delta }
export const balanceDeltas = (tx: BalanceTx | null | undefined): Deltas => {
  if (!tx || isSnapshotTx(tx)) return {}
  const out: Deltas = {}
  if (tx.type === 'expense') addTo(out, tx.accountId, -(tx.accountAmount ?? tx.amount))
  else if (tx.type === 'income') addTo(out, tx.accountId, tx.accountAmount ?? tx.amount)
  else if (tx.type === 'transfer') {
    addTo(out, tx.accountId, -tx.amount)
    addTo(out, tx.toAccountId!, tx.toAmount!)
  }
  return out
}

// 新增帳目：增量就是 balanceDeltas(tx)；刪除帳目：反向；編輯：新的減舊的。結果略過為 0 的帳戶
export const deltasForChange = (oldTx: BalanceTx | null | undefined, newTx: BalanceTx | null | undefined): Deltas => {
  const out: Deltas = {}
  for (const [id, d] of Object.entries(balanceDeltas(newTx))) addTo(out, id, d)
  for (const [id, d] of Object.entries(balanceDeltas(oldTx))) addTo(out, id, -d)
  return Object.fromEntries(Object.entries(out).filter(([, d]) => d !== 0))
}

// 「重新計算」：初始餘額加上該帳戶所有帳目的增量
export const computeBalance = (account: Account, transactions: Transaction[]) =>
  roundMoney(transactions.reduce((sum, tx) => addMoney(sum, balanceDeltas(tx)[account.id] ?? 0), account.initialBalance ?? 0))

// 「重新計算全部帳戶」：回傳餘額與帳目加總不一致的一般帳戶 [{ id, from, to }]；快照帳戶不看
export const planBalanceRepair = (accounts: Account[], transactions: Transaction[]) =>
  accounts
    .filter((a) => a.kind !== 'group')
    .map((a) => ({ id: a.id, from: a.balance ?? 0, to: computeBalance(a, transactions) }))
    .filter((r) => r.from !== r.to)
