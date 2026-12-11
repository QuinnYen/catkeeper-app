import type { AmountMap, SplitType, Uid } from './group.ts'

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly'
export type EndMode = 'never' | 'date' | 'count'

/** 重複規則的日期計算欄位（群組固定項目與個人固定收支共用） */
export interface Schedule {
  frequency: Frequency | string
  startDate: string
  endDate?: string | null
  endCount?: number
  /** 每月幾日：1–28 或 0 月末 */
  dayOfMonth?: number
}

/** groups/{id}/recurring/{ruleId}（含文件 id） */
export interface GroupRecurringRule {
  id: string
  kind: 'expense' | 'income'
  title: string
  category?: string
  note?: string
  currency: string
  amount: number
  paidBy?: AmountMap
  splitType?: SplitType
  splitUids?: Uid[]
  shares?: Record<Uid, number>
  percentages?: Record<Uid, number>
  customAmounts?: Record<Uid, number>
  frequency: Frequency
  startDate: string
  monthDay?: number
  endMode?: EndMode
  endDate?: string
  endCount?: number
  enabled?: boolean
  generatedThrough?: string | null
  paymentMethod?: string
  createdBy?: Uid
}

/** 固定項目規則表單（輸入框都是字串） */
export interface GroupRecurringForm {
  kind: 'expense' | 'income'
  title: string
  category: string
  currency: string
  amount: string
  note: string
  paidBy: Uid
  multiPayer: boolean
  payerAmounts: Record<Uid, string>
  splitType: SplitType
  subsetMembers: Record<Uid, boolean>
  shares: Record<Uid, string>
  percentages: Record<Uid, string>
  customAmounts: Record<Uid, string>
  frequency: Frequency
  startDate: string
  monthDay: number
  endMode: EndMode
  endDate: string
  endCount: string
  enabled: boolean
}
