// 記帳本搜尋（/ledger/search）：條件比對與日期範圍。Firestore 沒有文字片段搜尋，所以先依日期範圍讀回帳目（hooks.ts 的 useRangeTransactions），
// 再在前端比對這裡的條件。範圍就是讀取成本，預設今年。
import type { Transaction, TxType } from '../../types/ledger.ts'
import { toDateStr, yearBounds, yearKeyOf, yearLastDay } from './dates.ts'

export type SearchKind = 'all' | TxType
export type RangePreset = 'year' | 'lastYear' | 'days90' | 'all' | 'custom'

export interface SearchCriteria {
  text: string
  kind: SearchKind
  /** 只在 kind 是 expense／income 時有意義 */
  category: string | null
  accountId: string | null
  /** 統計幣別金額的下限、上限；空字串代表不限 */
  min: string
  max: string
}

export const EMPTY_CRITERIA: SearchCriteria = { text: '', kind: 'all', category: null, accountId: null, min: '', max: '' }

/** 有任何一個條件才開始列出結果（只選日期範圍不算，避免一進來就把範圍內全部列出） */
export const hasCriteria = (c: SearchCriteria) => c.text.trim() !== '' || c.kind !== 'all' || c.accountId !== null || c.min.trim() !== '' || c.max.trim() !== ''

export const parseAmount = (s: string) => {
  const v = Number(s.trim())
  return s.trim() === '' || !Number.isFinite(v) || v < 0 ? null : v
}

/**
 * 帳目是否符合條件。關鍵字以空白分隔，每個詞都要出現（不分大小寫）在標題、備註或類別名稱裡。
 * 金額用統計幣別（轉帳沒有統計金額，用原金額）。帳戶條件包含轉帳的轉入帳戶。
 */
export const matchTx = (tx: Transaction, c: SearchCriteria, catName: (type: string, key: string | undefined) => string) => {
  if (c.kind !== 'all' && tx.type !== c.kind) return false
  if (c.category !== null && tx.category !== c.category) return false
  if (c.accountId !== null && tx.accountId !== c.accountId && tx.toAccountId !== c.accountId) return false
  const amount = tx.baseAmount ?? tx.amount
  const min = parseAmount(c.min)
  const max = parseAmount(c.max)
  if (min !== null && amount < min) return false
  if (max !== null && amount > max) return false
  const words = c.text.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const hay = [tx.title, tx.note, tx.category ? catName(tx.type, tx.category) : ''].join('\n').toLowerCase()
  return words.every((w) => hay.includes(w))
}

/** 預設範圍以外的選項：回傳含頭尾的日期範圍（YYYY-MM-DD）。年度依帳本的月開始日與年開始月。 */
export const rangeOf = (preset: Exclude<RangePreset, 'custom'>, today: string, startDay = 1, yearStartMonth = 1) => {
  if (preset === 'all') return { from: '0000-01-01', to: '9999-12-31' }
  if (preset === 'days90') {
    const [y, m, d] = today.split('-').map(Number)
    return { from: toDateStr(new Date(y, m - 1, d - 90)), to: today }
  }
  const thisYear = yearKeyOf(today, startDay, yearStartMonth)
  const key = preset === 'year' ? thisYear : String(Number(thisYear) - 1)
  return { from: yearBounds(key, startDay, yearStartMonth).start, to: yearLastDay(key, startDay, yearStartMonth) }
}
