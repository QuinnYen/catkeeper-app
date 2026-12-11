import { roundToCurrency, getCurrency } from '../config/currencies.js'
import type { AmountMap, Uid } from '../types/group.ts'

export interface SettleEntry {
  uid: Uid
  amt: number
}

export interface SettleSuggestion {
  from: Uid
  to: Uid
  amount: number
}

// 牽涉人數（餘額不為 0 的人）不超過這個數字才找「互相抵銷的小組」。DP 要 O(n·2^n)，16 人約一百萬步
export const MAX_GROUPING_MEMBERS = 16

// 每次讓「欠最多」的人轉給「該收最多」的人，金額取兩者較小值。轉帳次數不超過「人數 − 1」。
// 金額依基準幣的小數位數取整（日圓整數、美元到分），取整後為 0 的殘餘（分帳除不盡）不列成建議
const greedyPairs = (entries: SettleEntry[], baseCurrency: string): SettleSuggestion[] => {
  const creditors = entries.filter((e) => e.amt > 0).map((e) => ({ uid: e.uid, amt: e.amt }))
  const debtors = entries.filter((e) => e.amt < 0).map((e) => ({ uid: e.uid, amt: -e.amt }))
  creditors.sort((a, b) => b.amt - a.amt)
  debtors.sort((a, b) => b.amt - a.amt)

  const result: SettleSuggestion[] = []
  let i = 0, j = 0
  while (i < creditors.length && j < debtors.length) {
    const creditor = creditors[i]
    const debtor = debtors[j]
    const amount = Math.min(creditor.amt, debtor.amt)
    const rounded = roundToCurrency(amount, baseCurrency)
    if (rounded > 0) result.push({ from: debtor.uid, to: creditor.uid, amount: rounded })
    creditor.amt -= amount
    debtor.amt -= amount
    if (creditor.amt < 0.01) i++
    if (debtor.amt < 0.01) j++
  }
  return result
}

// 把人分成「總和為 0」的最多個小組：每個小組內部自己就能結清，互不相關。
// 絕對最少轉帳次數 = 人數 − 小組數。做法：dp[mask] = 這群人排成某個順序時，前綴和為 0 的最多次數；
// 沿最佳順序在前綴和為 0 的地方切開就是小組。最後一段總和不為 0（分帳除不盡的零頭）則自成一組
const splitIntoZeroSumGroups = (entries: SettleEntry[], baseCurrency: string) => {
  const n = entries.length
  const f = 10 ** getCurrency(baseCurrency).decimals
  const val = entries.map((e) => Math.round(e.amt * f)) // 整數最小單位，避免浮點誤差
  const size = 1 << n
  const sum = new Float64Array(size)
  const dp = new Int8Array(size)
  const last = new Int8Array(size) // 最佳順序中，最後加入 mask 的那個人
  for (let mask = 1; mask < size; mask++) {
    const low = mask & -mask
    sum[mask] = sum[mask ^ low] + val[31 - Math.clz32(low)]
    let best = -1
    let pick = 0
    for (let i = 0; i < n; i++) {
      if (!(mask & (1 << i))) continue
      const cand = dp[mask ^ (1 << i)]
      if (cand > best) { best = cand; pick = i }
    }
    dp[mask] = best + (sum[mask] === 0 ? 1 : 0)
    last[mask] = pick
  }

  const order: number[] = []
  for (let mask = size - 1; mask > 0; mask ^= 1 << last[mask]) order.push(last[mask])
  order.reverse()

  const groups: SettleEntry[][] = []
  let current: SettleEntry[] = []
  let running = 0
  for (const idx of order) {
    current.push(entries[idx])
    running += val[idx]
    if (running === 0) { groups.push(current); current = [] }
  }
  if (current.length) groups.push(current)
  return groups
}

// 由每人餘額（基準幣，正＝該收、負＝該付）算出最少轉帳次數的建議：[{ from, to, amount }]。
// 人數不多時先找出互相抵銷的小組，各組內再配對，轉帳次數才是真正的最少；人數太多則退回整批配對
export const computeSettleSuggestions = (balances: AmountMap, baseCurrency: string): SettleSuggestion[] => {
  const entries: SettleEntry[] = []
  Object.entries(balances).forEach(([uid, amt]) => {
    if (amt > 0.01 || amt < -0.01) entries.push({ uid, amt })
  })
  if (entries.length === 0) return []
  if (entries.length > MAX_GROUPING_MEMBERS) return greedyPairs(entries, baseCurrency)
  return splitIntoZeroSumGroups(entries, baseCurrency).flatMap((g) => greedyPairs(g, baseCurrency))
}
