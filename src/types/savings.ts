import type { TimestampLike } from './group.ts'

/** users/{uid}/savingsGoals/{id}（含文件 id） */
export interface SavingsGoal {
  id: string
  title: string
  targetAmount: number
  currency: string
  targetDate?: string | null
  /** P31 彙總欄位：已存金額；舊資料沒有 */
  savedAmount?: number
  createdAt?: TimestampLike & { toMillis?: () => number }
}

/** savingsGoals/{id}/entries/{id} */
export interface SavingsEntry {
  id?: string
  type: 'save' | 'withdraw'
  amount: number
  title?: string
  date?: string
  createdAt?: TimestampLike & { toMillis?: () => number }
}

/** 新增或編輯一筆存提款時要寫入的欄位（不含 id 與 createdAt） */
export type SavingsEntryInput = Pick<SavingsEntry, 'type' | 'amount' | 'title' | 'date'>
