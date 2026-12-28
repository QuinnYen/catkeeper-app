// 首頁四個入口的摘要計算（純函式，P29；私有文件 guides/home-and-shell.md）。
// 資料由 useHomeSummary.ts 讀取後傳進來；這裡不碰 Firestore。
import { summarizeEntries, isPersonalTx } from '../ledger/summary.ts'
import { getBalanceStatus } from '../../utils/balanceStatus.ts'
import { progressRatio, progressPercent } from '../../utils/savings.ts'
import { pairRate } from '../fx/fxMath.ts'
import type { TFn } from '../../types/i18n.ts'
import type { Group } from '../../types/group.ts'
import type { Transaction, Trip } from '../../types/ledger.ts'
import type { SavingsGoal } from '../../types/savings.ts'
import type { Rates } from '../../types/fx.ts'

// 分帳：待收、待付的群組數與群組總數（已封存的不算）。myIdOf(group) 回傳「我」在這個群組的成員 id（訪客是各群組自己的訪客名字 id）。
// 餘額欄位沒有（還沒記過帳）的群組不算待收也不算待付。
export const splitCounts = (groups: Group[] | null | undefined, myIdOf: (group: Group) => string | undefined) => {
  let receive = 0
  let pay = 0
  let total = 0
  for (const g of groups ?? []) {
    if (g.archived) continue
    total += 1
    const bal = g.memberBalances?.[myIdOf(g) as string]
    if (bal == null) continue
    const status = getBalanceStatus(bal, g.baseCurrency)
    if (status === 'receive') receive += 1
    else if (status === 'pay') pay += 1
  }
  return { total, receive, pay }
}

// 記帳：今天的支出與收入（統計幣別）。口徑與記帳頁的當日小計相同：濾掉看不到的旅程帳目，轉帳不計。
// hiddenTrips 是 hiddenTripIds(trips) 的 Set。
export const todayTotals = (txs: Transaction[] | null | undefined, hiddenTrips: Set<string>) => {
  const mine = (txs ?? []).filter((tx) => isPersonalTx(tx, hiddenTrips))
  const { expense, income } = summarizeEntries(mine)
  return { expense, income, count: mine.length }
}

// 目標總覽：進行中與已達成的個數，以及進行中最接近達成的那一個（百分比最高）。saved 是目標的已存金額
export const goalsOverview = (goals: (Pick<SavingsGoal, 'title' | 'targetAmount'> & { saved: number })[]) => {
  const active = goals.filter((g) => !(g.targetAmount > 0 && g.saved >= g.targetAmount))
  const nearest = [...active].sort((a, b) => progressRatio(b.saved, b.targetAmount) - progressRatio(a.saved, a.targetAmount))[0]
  return {
    active: active.length,
    achieved: goals.length - active.length,
    nearest: nearest ? { name: nearest.title, percent: progressPercent(nearest.saved, nearest.targetAmount) } : null,
  }
}

// 匯率：目前旅程「旅行地貨幣 → 母國貨幣」的匯率（1 旅行地貨幣 = rate 母國貨幣）；rates 還沒有就 rate 是 null（只顯示旅程名稱）
export const tripRate = (trip: Pick<Trip, 'name' | 'currency' | 'homeCurrency'>, rates: Rates | null | undefined) => ({ name: trip.name, from: trip.currency, to: trip.homeCurrency, rate: pairRate(rates, trip.currency, trip.homeCurrency as string) })

// 沒選旅程時：用計算機最上面兩列（第一列是基準幣）：1 第二列幣別 = rate 第一列幣別。不足兩列回 null
export const lastCalcRate = (rows: string[] | null | undefined, rates: Rates | null | undefined) => {
  if (!Array.isArray(rows) || rows.length < 2) return null
  return { name: null, from: rows[1], to: rows[0], rate: pairRate(rates, rows[1], rows[0]) }
}

// 目前旅程：id 還在、沒進垃圾桶才算；否則回 null（沒選或旅程已刪）
export const currentTrip = (trips: Trip[] | null | undefined, tripId: string | null | undefined) => (tripId ? (trips ?? []).find((t) => t.id === tripId && !t.deletedAt) ?? null : null)
