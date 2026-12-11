// 類別與帳戶可選的圖示（精選清單）。純資料：只有 key，沒有 lucide 元件（元件對照在 iconComponents.ts），方便單元測試。
// 資料存的是 key（例如 'utensils'）；firestore.rules 的 validIcon() 有同一份白名單，改這份清單時兩邊要一起改
// （scripts/tests/features/ledger/icons.test.ts 會檢查規則檔包含每個 key）。lucide 名稱是 kebab-case。
import type { Account, ResolvedCategories } from '../../types/ledger.ts'

export const ICON_KEYS = [
  'utensils', 'coffee', 'bus', 'car', 'bed', 'house', 'shopping-bag', 'shopping-basket', 'gamepad-2', 'ticket',
  'heart-pulse', 'paw-print', 'wallet', 'gift', 'trending-up', 'banknote', 'landmark', 'credit-card', 'smartphone', 'tag',
]

export const DEFAULT_ICON = 'tag'

// 標準類別沒有存 icon 時用的預設圖示（支出與收入的 'other' 共用）
export const CATEGORY_DEFAULT_ICONS: Record<string, string> = {
  food: 'utensils', transport: 'bus', lodging: 'bed', shopping: 'shopping-bag', entertainment: 'gamepad-2', daily: 'shopping-basket', medical: 'heart-pulse',
  salary: 'wallet', bonus: 'gift', investment: 'trending-up', refund: 'ticket', other: 'tag',
}

// 帳戶沒有存 icon 時，依種類的預設圖示
export const ACCOUNT_TYPE_DEFAULT_ICONS: Record<string, string> = { cash: 'banknote', bank: 'landmark', credit: 'credit-card', emoney: 'smartphone', other: 'tag' }

export const isIconKey = (key: unknown): key is string => typeof key === 'string' && ICON_KEYS.includes(key)

// 類別要顯示的圖示 key：自己存的優先，沒有就用標準類別的預設，自訂類別用通用圖示
export const categoryIconKey = (resolved: ResolvedCategories, kind: string, key: string | undefined) => {
  const found = resolved[kind === 'income' ? 'income' : 'expense'].find((c) => c.key === key)
  if (isIconKey(found?.icon)) return found.icon
  return CATEGORY_DEFAULT_ICONS[key as string] ?? DEFAULT_ICON
}

export const accountIconKey = (account: Pick<Account, 'icon' | 'type'> | null | undefined) => (isIconKey(account?.icon) ? account.icon : ACCOUNT_TYPE_DEFAULT_ICONS[account?.type as string] ?? DEFAULT_ICON)
