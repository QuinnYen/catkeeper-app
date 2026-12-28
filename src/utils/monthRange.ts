// 群組頁依月份載入明細用的工具。月份以 'YYYY-MM' 表示，邊界用本機時間（與記帳時 new Date(expenseDate) 一致）。
export const toMonthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

const parse = (key: string) => { const [y, m] = key.split('-').map(Number); return { y, m } }

// 該月的 [start, end)：start 為 1 日 0 點，end 為下個月 1 日 0 點
export const monthRange = (key: string) => {
  const { y, m } = parse(key)
  return { start: new Date(y, m - 1, 1), end: new Date(y, m, 1) }
}

export const shiftMonth = (key: string, delta: number) => {
  const { y, m } = parse(key)
  return toMonthKey(new Date(y, m - 1 + delta, 1))
}

// 最晚有帳的月份：傳入各筆帳的時間（毫秒），沒有任何帳就用 now 所在的月份
export const latestMonthKey = (millisList: number[], nowMs: number) =>
  toMonthKey(new Date(millisList.length ? Math.max(...millisList) : nowMs))

// 明細預設月份：當前月份，但限制在有帳的起訖月份內（未來月份有帳也不會把預設推過去；舊群組停在最後有帳的月份）
export const defaultMonthKey = (first: string, last: string, nowMs: number) => {
  const now = toMonthKey(new Date(nowMs))
  return now < first ? first : now > last ? last : now
}

// 最早有帳的月份：傳入各筆帳的時間（毫秒），沒有帳回傳 null
export const earliestMonthKey = (millisList: number[]) =>
  millisList.length ? toMonthKey(new Date(Math.min(...millisList))) : null

// 'YYYY-MM' 字串可直接比大小；min、max 缺漏代表不限制
export const isMonthInRange = (key: string, min?: string | null, max?: string | null) => (!min || key >= min) && (!max || key <= max)

// 已載入明細的小計：支出筆數與金額、收入金額（贊助不算收入）
export const summarizeLoaded = (expenses: { amount: number }[], incomes: { amount: number; isSponsorship?: boolean }[]) => ({
  count: expenses.length,
  expenseTotal: expenses.reduce((s, e) => s + e.amount, 0),
  incomeTotal: incomes.filter(i => !i.isSponsorship).reduce((s, i) => s + i.amount, 0),
})
