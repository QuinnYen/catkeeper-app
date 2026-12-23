// 記帳存檔後的預算跨線提示：這筆讓總預算或分類預算跨過 80%（快用完）或 100%（超支）時，回傳一句提示文字；沒有跨線回傳 null。
// 只在「跨線的那一筆」提示（比較記帳前後的等級），不用記錄提醒過沒有。
import { budgetCrossing, type BudgetStatus } from './budget.ts'

type Translate = (key: string, params?: Record<string, string | number>) => string

interface Change { before: BudgetStatus | null | undefined; after: BudgetStatus | null | undefined }

export const budgetCrossingNotice = ({ total, category, t, money }: {
  total: Change
  /** 分類預算：name 是分類的顯示名稱 */
  category?: Change & { name: string }
  t: Translate
  money: (n: number) => string
}): string | null => {
  const parts: string[] = []
  const totalLevel = budgetCrossing(total.before, total.after)
  if (totalLevel === 'warn') parts.push(t('budget.crossWarn', { percent: Math.floor(total.after!.ratio * 100) }))
  if (totalLevel === 'over') parts.push(t('budget.crossOver', { amount: money(-total.after!.remaining) }))
  const catLevel = category ? budgetCrossing(category.before, category.after) : null
  if (category && catLevel === 'warn') parts.push(t('budget.crossCatWarn', { category: category.name, percent: Math.floor(category.after!.ratio * 100) }))
  if (category && catLevel === 'over') parts.push(t('budget.crossCatOver', { category: category.name, amount: money(-category.after!.remaining) }))
  return parts.length > 0 ? parts.join(t('form.budgetJoin')) : null
}
