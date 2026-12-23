// 預算「已用」的來源：整趟預算讀群組彙總（不多讀）；每月預算查本月的支出與收入再加總（一次性讀取，不訂閱）。
// 每月預算在還沒讀到時回傳 null，呼叫端先不顯示預算。skip 為 true 時不讀（呼叫端已有同月份的已載入資料可用）。
import { useEffect, useState } from 'react'
import { collection, getDocs, query, Timestamp, where } from 'firebase/firestore'
import { db } from '../config/firebase'
import { currentBudgetMonth, isMonthlyBudget, monthTotalsOf } from '../utils/budget'
import { monthRange } from '../utils/monthRange'
import type { CategoryTotals, Group } from '../types/group'

export interface BudgetTotals {
  totalAmount?: number
  totalIncome?: number
  categoryTotals?: CategoryTotals
}

export const useBudgetTotals = (groupId: string, group: Pick<Group, 'budget' | 'totalAmount' | 'totalIncome' | 'categoryTotals'> | null | undefined, { skip = false }: { skip?: boolean } = {}): BudgetTotals | null => {
  const monthly = isMonthlyBudget(group?.budget)
  const [fetched, setFetched] = useState<{ groupId: string; month: string; totals: BudgetTotals } | null>(null)
  const month = currentBudgetMonth()

  useEffect(() => {
    if (!monthly || skip || !groupId) return
    let cancelled = false
    const { start, end } = monthRange(month)
    const range = (col: string) => getDocs(query(collection(db, 'groups', groupId, col), where('createdAt', '>=', Timestamp.fromDate(start)), where('createdAt', '<', Timestamp.fromDate(end))))
    Promise.all([range('expenses'), range('incomes')]).then(([expSnap, incSnap]) => {
      if (!cancelled) setFetched({ groupId, month, totals: monthTotalsOf(expSnap.docs.map(d => d.data() as Parameters<typeof monthTotalsOf>[0][number]), incSnap.docs.map(d => d.data() as Parameters<typeof monthTotalsOf>[1][number]), month) })
    }).catch(error => console.error('Failed to load budget totals', error))
    return () => { cancelled = true }
  }, [groupId, monthly, skip, month])

  if (!group) return null
  if (!monthly) return { totalAmount: group.totalAmount, totalIncome: group.totalIncome, categoryTotals: group.categoryTotals }
  return fetched?.groupId === groupId && fetched.month === month ? fetched.totals : null
}
