// 個人帳本（P12）的資料型別：users/{uid}/ledgers/{id} 及其子集合。欄位依 firestore.rules 與 guides/personal-ledger.md。
import type { TimestampLike, Uid } from './group.ts'

/** Firestore 時間戳記（讀回來的文件）；剛寫入、伺服器時間待確認時是 null */
export type Stamp = (TimestampLike & { toMillis?: () => number }) | null

export interface Ledger {
  id: string
  name: string
  baseCurrency: string
  createdAt?: Stamp
  monthStartDay?: number
  weekStartDay?: number
  yearStartMonth?: number
  monthBudget?: number
  yearBudget?: number
  holidayAdjust?: 'none' | 'before' | 'after'
}

export type TxType = 'income' | 'expense' | 'transfer'
export type TxKind = TxType

export interface TxSource {
  type: 'manual' | 'fx' | 'group' | 'recurring' | string
  groupId?: string
  kind?: 'expense' | 'income'
  itemId?: string
  detached?: boolean
  edited?: { category?: boolean; note?: boolean }
  ruleId?: string
  scheduled?: string
}

export interface Transaction {
  id: string
  type: TxType
  /** 'YYYY-MM-DD' */
  date: string
  amount: number
  currency?: string
  exchangeRate?: number
  /** 換成帳本統計幣別的金額（統計只加總它） */
  baseAmount: number
  accountId: string
  accountAmount?: number
  accountRate?: number
  toAccountId?: string
  toAmount?: number
  category?: string
  title?: string
  note?: string
  tripId?: string
  source?: TxSource
  createdAt?: Stamp
  /** 只在讀取時由 hooks 加上：還在本機、尚未同步到伺服器（不會寫進 Firestore） */
  pending?: boolean
}

/** 寫進 Firestore 的帳目欄位（不含 id 與 createdAt；轉帳沒有 baseAmount） */
export type TxData = Omit<Transaction, 'id' | 'createdAt' | 'baseAmount' | 'pending'> & { baseAmount?: number }

export interface Account {
  id: string
  name: string
  type: string
  currency: string
  initialBalance?: number
  balance?: number
  kind?: 'normal' | 'group'
  icon?: string
  archived?: boolean
  order?: number
  note?: string
  /** 不計入淨資產（帳目照常算收支統計） */
  excluded?: boolean
  syncedCount?: number
  syncedNet?: number
  createdAt?: Stamp
}

export interface CategoryDoc {
  id: string
  kind: 'expense' | 'income'
  key: string
  name?: string
  order: number
  budget?: number
  icon?: string
}

export interface ResolvedCategory {
  key: string
  name?: string
  budget?: number
  icon?: string
}

export interface ResolvedCategories {
  expense: ResolvedCategory[]
  income: ResolvedCategory[]
}

export interface GroupLink {
  id: string
  linkedAt?: Stamp
  groupName?: string
}

/** 固定收支與固定轉帳的規則（users/{uid}/ledgers/{id}/recurring） */
export interface LedgerRecurringRule {
  id: string
  kind: 'expense' | 'income' | 'transfer'
  name?: string
  note?: string
  accountId: string
  toAccountId?: string
  category?: string
  amount: number
  rate?: number
  frequency: string
  startDate: string
  endDate?: string | null
  endCount?: number
  dayOfMonth?: number
  enabled?: boolean
  generatedThrough?: string | null
  createdAt?: Stamp
}

export type TripStatsMode = 'hidden' | 'show' | 'count'

/** users/{uid}/ledgers/{id}/trips/{id}（匯率頁的旅程） */
export interface Trip {
  id: string
  name: string
  currency: string
  homeCurrency?: string
  budget?: number
  statsMode?: TripStatsMode
  countInStats?: boolean
  groupId?: string
  /** 旅程已結束：記帳面板的旅程下拉不再列出（沒有這個欄位＝進行中） */
  ended?: boolean
  /** 移到垃圾桶的時間（客戶端 Timestamp.now()） */
  deletedAt?: Stamp | undefined
  createdAt?: Stamp
}

export type { Uid }
