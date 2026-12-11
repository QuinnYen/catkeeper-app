// 群組分帳的資料型別。欄位以 firestore.rules 與 project-notes 的 guides/data-model.md 為準；
// 舊資料可能缺欄位，所以非必要的欄位一律選填。

export type Uid = string

/** { uid: 金額 } */
export type AmountMap = Record<Uid, number>

/** Firestore Timestamp 用到的部分（只讀 toDate） */
export interface TimestampLike {
  toDate(): Date
}

export type SplitType = 'equal' | 'subset' | 'shares' | 'percentage' | 'custom' | 'items'

export interface ExpenseItem {
  name: string
  amount: number
  uids: Uid[]
}

export interface ItemFee {
  amount: number
  mode: 'proportional' | 'equal'
}

export interface Expense {
  title?: string
  note?: string
  category?: string
  currency?: string
  originalAmount?: number
  exchangeRate?: number
  /** 換算成群組基準幣後的總額 */
  amount: number
  homeCurrency?: string
  homeRate?: number
  payments?: AmountMap
  splits?: AmountMap
  splitType?: SplitType
  shares?: Record<Uid, number>
  items?: ExpenseItem[]
  fee?: ItemFee
  hasTime?: boolean
  createdBy?: Uid
  createdAt?: TimestampLike
}

/** 群組裡一筆支出或收入的文件（編輯頁、明細頁共用；收入用 received，支出用 payments） */
export interface EntryDoc extends Expense {
  id: string
  received?: AmountMap
  isSponsorship?: boolean
  paymentMethod?: string
  paymentNote?: string
  receiptPath?: string | null
  /** 定期收支自動產生的帳目會帶 source: { type: 'recurring' } */
  source?: { type?: string; ruleId?: string; scheduled?: string }
}

export interface Income {
  title?: string
  note?: string
  category?: string
  amount: number
  received?: AmountMap
  splits?: AmountMap
  isSponsorship?: boolean
  splitType?: SplitType
  createdAt?: TimestampLike
}

export interface Settlement {
  from: Uid
  to: Uid
  amount: number
}

export interface BudgetPeriod {
  type: string
}

export interface GroupBudget {
  amount?: number
  period?: BudgetPeriod
  byCategory?: Record<string, number>
}

export interface MemberProfile {
  name?: string
  avatar?: string | null
  placeholder?: boolean
}

export type MemberProfiles = Record<Uid, MemberProfile | undefined>

/** Firestore 文件快照或一般物件都能傳進來的純函式參數 */
export type DocOrData<T> = T | { data(): T }

/** 帳目彙總要用的最小欄位 */
export type CategoryTotals = Record<string, number>

/** groups/{id} 文件（含彙總欄位）；舊群組可能缺少較新的欄位 */
export interface Group {
  id?: string
  name: string
  icon?: string
  iconColor?: string
  coverUrl?: string | null
  createdBy: Uid
  members: Uid[]
  memberProfiles?: MemberProfiles
  baseCurrency?: string
  homeCurrency?: string
  budget?: GroupBudget
  archived?: boolean
  totalAmount?: number
  totalExpenses?: number
  totalIncome?: number
  incomeCount?: number
  memberBalances?: AmountMap
  memberExpenseCounts?: Record<Uid, number>
  categoryTotals?: CategoryTotals
  createdAt?: (TimestampLike & { toMillis?: () => number }) | null
}
