// 帳本殼層提供給各頁的資料：目前帳本、帳戶、選取的日期、開啟記帳面板
import { createContext, useContext } from 'react'
import type { Uid } from '../../types/group.ts'
import type { Account, CategoryDoc, GroupLink, Ledger, LedgerRecurringRule, ResolvedCategories, Transaction, Trip } from '../../types/ledger.ts'
import type { EntryPreset } from './entryDraft.ts'
import type { useLedgerSync } from './useLedgerSync.ts'

export interface LedgerContextValue {
  uid: Uid
  /** 匯率頁用的精簡版：不訂閱群組連結與固定收支 */
  lite: boolean
  /** lite 或載入前是 null */
  groupLinks: GroupLink[] | null
  ledger: Ledger
  ledgers: Ledger[] | null
  accounts: Account[]
  links: GroupLink[]
  sync: ReturnType<typeof useLedgerSync>
  categories: ResolvedCategories
  categoryDocs: CategoryDoc[]
  catName: (kind: string, key: string | undefined) => string
  recurringRules: LedgerRecurringRule[]
  trips: Trip[]
  tripsReady: boolean
  hiddenTrips: Set<string> | null
  excludedTrips: Set<string> | null
  runRecurringNow: () => void
  setActiveLedger: (id: string) => void
  selectedDate: string
  setSelectedDate: (date: string) => void
  /** openEntry(tx)：編輯；openEntry(undefined, preset)：新增並預填 */
  openEntry: (tx?: Transaction, preset?: EntryPreset) => void
  showToast: (message: string) => void
}

export const LedgerContext = createContext<LedgerContextValue | null>(null)

export const useLedger = () => {
  const ctx = useContext(LedgerContext)
  if (!ctx) throw new Error('useLedger must be used inside LedgerShell')
  return ctx
}
