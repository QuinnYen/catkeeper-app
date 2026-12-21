// 寫入群組文件時的彙總欄位增量（純函式，不依賴 Firestore）。
// 回傳 { 欄位路徑: 數字增量 }，路徑是 dot-path（如 'memberBalances.uid'）；呼叫端用 toIncrements 轉成 increment() 再寫入。
// 手動新增（AddExpensePage）與固定項目補入（P9）共用，確保彙總欄位的算法一致，
// 且需與 computeGroupAggregates（整批重算）結果相同。
import { computeMemberBalances } from './expenseHelpers.ts'
import { budgetCategoryOf } from './budget.ts'
import type { AmountMap } from '../types/group.ts'

// { 欄位路徑: 數字增量 }
export type Deltas = Record<string, number>

// 一筆支出：totalAmount、totalExpenses、分類加總（僅內建分類）、成員餘額（付款 − 分攤）、各分攤成員的筆數
export const expenseDeltas = ({ baseAmount, basePayments = {}, baseSplits = {}, category }: { baseAmount: number; basePayments?: AmountMap; baseSplits?: AmountMap; category?: string }): Deltas => {
  const deltas: Deltas = { totalAmount: baseAmount, totalExpenses: 1 }
  // 分類預算用的各分類加總：內建分類才記（自訂分類只計入總額）；dot-path 的鍵是固定的分類代碼，rules 只收這份清單
  const budgetCategory = budgetCategoryOf(category)
  if (budgetCategory) deltas[`categoryTotals.${budgetCategory}`] = baseAmount
  // 付款人可能也在分攤名單內，需先合併再寫入，避免同一個 key 互相覆蓋
  const net = { ...basePayments }
  Object.entries(baseSplits).forEach(([uid, amt]) => { net[uid] = (net[uid] || 0) - amt })
  Object.entries(net).forEach(([uid, amt]) => { deltas[`memberBalances.${uid}`] = amt })
  Object.keys(baseSplits).forEach((uid) => { deltas[`memberExpenseCounts.${uid}`] = 1 })
  return deltas
}

// 一筆收入：成員餘額（分攤 − 實收）；贊助只動餘額，不算收入（不進總收入、淨支出與預算）
export const incomeDeltas = ({ baseAmount, received = {}, splits = {}, sponsorship = false }: { baseAmount: number; received?: AmountMap; splits?: AmountMap; sponsorship?: boolean }): Deltas => {
  const balances: Deltas = {}
  Object.entries(computeMemberBalances([], [], [], [{ received, splits }])).forEach(([uid, amt]) => {
    balances[`memberBalances.${uid}`] = amt
  })
  return sponsorship ? balances : { totalIncome: baseAmount, incomeCount: 1, ...balances }
}

// 把增量轉成 Firestore 的 increment()（incrementFn 由呼叫端傳入，純函式檔不引入 firebase）
export const toIncrements = <T>(deltas: Deltas, incrementFn: (n: number) => T): Record<string, T> =>
  Object.fromEntries(Object.entries(deltas).map(([k, v]) => [k, incrementFn(v)]))

// 合併多筆增量（同鍵相加），固定項目補入一個區塊時用
export const mergeDeltas = (list: Deltas[]): Deltas => {
  const out: Deltas = {}
  list.forEach((d) => Object.entries(d).forEach(([k, v]) => { out[k] = (out[k] || 0) + v }))
  return out
}

// 一筆已存在的帳目（支出或收入）對群組彙總的增量；參數是帳目文件上存的欄位（金額已換成群組幣別）
export type EntryParts = { amount: number; payments?: AmountMap; received?: AmountMap; splits?: AmountMap; category?: string; isSponsorship?: boolean }
export const entryDeltas = (kind: 'expense' | 'income', e: EntryParts): Deltas =>
  kind === 'income'
    ? incomeDeltas({ baseAmount: e.amount, received: e.received, splits: e.splits, sponsorship: !!e.isSponsorship })
    : expenseDeltas({ baseAmount: e.amount, basePayments: e.payments, baseSplits: e.splits, category: e.category })

// 帳目從 old 改成 next 的彙總增量（next 為 null 就是刪除）：新增量減舊增量，淨值為 0 的鍵略過。
// 只給「還沒同步的帳目」離線編輯、刪除用：已同步的帳目要用 recomputeGroupAggregates 重算（見 groupAggregates.ts）
export const changeDeltas = (kind: 'expense' | 'income', old: EntryParts, next: EntryParts | null): Deltas => {
  const out: Deltas = {}
  const add = (d: Deltas, sign: 1 | -1) => Object.entries(d).forEach(([k, v]) => { out[k] = (out[k] ?? 0) + sign * v })
  add(entryDeltas(kind, old), -1)
  if (next) add(entryDeltas(kind, next), 1)
  return Object.fromEntries(Object.entries(out).filter(([, v]) => Math.abs(v) > 1e-9))
}
