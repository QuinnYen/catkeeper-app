// 記帳面板的草稿 ↔ 帳目文件。面板只負責收集輸入，這裡負責驗證與換算，結果直接可寫進 transactions。
import { roundToCurrency } from '../../config/currencies.ts'
import { computeEntryAmounts } from './money.ts'
import { CATEGORY_MAX, NOTE_MAX } from './constants.ts'
import type { Account, Transaction, TxData, TxSource, TxType } from '../../types/ledger.ts'

/** 記帳面板收集的輸入（見下方 buildTransactionData 的說明） */
export interface TxDraft {
  kind: TxType | string
  /** 已由算式算好的金額 */
  amount: number | string | null
  date: string
  note?: string
  accountId: string
  currency?: string
  category?: string
  baseRate?: number | string | null
  accountRate?: number | string | null
  accountAmount?: number | string
  toAccountId?: string
  toAmount?: number | string
  transferRate?: number | string | null
  sourceType?: 'manual' | 'fx' | string
  keepSource?: TxSource
  title?: string
  tripId?: string
}

/** 新增時預填（匯率頁、發票頁用）：記帳草稿欄位，加上指定的帳目文件 id、算式 expr 與儲存成功後的 onSaved */
export type EntryPreset = Partial<TxDraft> & { id?: string; expr?: string; onSaved?: () => void }

export type BuildResult = { ok: true; data: TxData } | { ok: false; reason: string }

// 'YYYY-MM-DD' 且是真的日期（2026-02-30 不行）
export const isValidDate = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
}

const num = (v: number | string | null | undefined): number | undefined => {
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  return Number.isFinite(n) && n > 0 ? n : undefined
}

const findAccount = (accounts: Account[], id: string | undefined) => accounts.find((a) => a.id === id && a.kind !== 'group')

/**
 * @param draft {
 *   kind: 'expense' | 'income' | 'transfer', amount: number（已由算式算好）, date: 'YYYY-MM-DD', note?: string,
 *   accountId, currency?（實際花的幣別，預設帳戶幣別）, category?,
 *   baseRate?（1 currency = ? 統計幣別）, accountRate?（1 currency = ? 帳戶幣別）, accountAmount?（實際扣款金額，覆寫估算）,
 *   toAccountId?, toAmount?, transferRate?（轉帳跨幣別：1 轉出幣別 = ? 轉入幣別）, sourceType?: 'manual' | 'fx', keepSource?（已匯入的群組帳目原本的 source）, title?（群組帳目的標題，編輯時保留）,
 *   tripId?（歸在哪一趟旅程，匯率頁帶入；編輯時保留）
 * }
 * @returns { ok: true, data } | { ok: false, reason }
 *   reason：amount、date、account、sameAccount、category、baseRate、accountRate、transferRate
 *   data 不含 createdAt（由資料層加）
 */
export const buildTransactionData = ({ draft, accounts, ledgerBaseCurrency }: { draft: TxDraft; accounts: Account[]; ledgerBaseCurrency: string }): BuildResult => {
  const kind = draft.kind
  if (!isValidDate(draft.date)) return { ok: false, reason: 'date' }
  const account = findAccount(accounts, draft.accountId)
  if (!account) return { ok: false, reason: 'account' }
  const amount = num(draft.amount)
  if (!amount) return { ok: false, reason: 'amount' }
  const note = String(draft.note ?? '').trim().slice(0, NOTE_MAX)
  // 已匯入的群組帳目編輯時保留原本的來源（群組、項目、edited），其餘是手動或匯率頁帶入
  const source: TxSource = draft.keepSource ?? { type: draft.sourceType === 'fx' ? 'fx' : 'manual' }

  if (kind === 'transfer') {
    const to = findAccount(accounts, draft.toAccountId)
    if (!to) return { ok: false, reason: 'account' }
    if (to.id === account.id) return { ok: false, reason: 'sameAccount' }
    const rounded = roundToCurrency(amount, account.currency)
    if (!(rounded > 0)) return { ok: false, reason: 'amount' }
    const draftToAmount = num(draft.toAmount)
    const draftRate = num(draft.transferRate)
    let toAmount: number
    if (to.currency === account.currency) toAmount = rounded
    else if (draftToAmount) toAmount = roundToCurrency(draftToAmount, to.currency)
    else if (draftRate) toAmount = roundToCurrency(rounded * draftRate, to.currency)
    else return { ok: false, reason: 'transferRate' }
    if (!(toAmount > 0)) return { ok: false, reason: 'amount' }
    return {
      ok: true,
      data: { type: 'transfer' as const, accountId: account.id, toAccountId: to.id, amount: rounded, currency: account.currency, toAmount, ...(note && { note }), date: draft.date, source, ...(draft.tripId && { tripId: draft.tripId }) },
    }
  }

  if (kind !== 'expense' && kind !== 'income') return { ok: false, reason: 'amount' }
  const category = String(draft.category ?? '').trim().slice(0, CATEGORY_MAX)
  if (!category) return { ok: false, reason: 'category' }
  const currency = draft.currency || account.currency
  let amounts: ReturnType<typeof computeEntryAmounts>
  try {
    amounts = computeEntryAmounts({
      amount, currency, baseCurrency: ledgerBaseCurrency, rate: num(draft.baseRate),
      accountCurrency: account.currency, accountRate: num(draft.accountRate), accountAmount: num(draft.accountAmount),
    })
  } catch (e) {
    if (/rate to base/.test((e as Error).message)) return { ok: false, reason: 'baseRate' }
    if (/rate to account/.test((e as Error).message)) return { ok: false, reason: 'accountRate' }
    return { ok: false, reason: 'amount' }
  }
  return {
    ok: true,
    data: { type: kind, accountId: account.id, currency, ...amounts, category, ...(draft.title && { title: draft.title }), ...(note && { note }), date: draft.date, source, ...(draft.tripId && { tripId: draft.tripId }) },
  }
}

// 編輯既有帳目：還原成面板的草稿欄位（金額以字串放進算式）
export const draftFromTransaction = (tx: Transaction) => ({
  kind: tx.type,
  expr: String(tx.amount),
  currency: tx.currency,
  accountId: tx.accountId,
  toAccountId: tx.toAccountId ?? '',
  category: tx.category ?? '',
  note: tx.note ?? '',
  date: tx.date,
  accountAmount: tx.accountAmount != null ? String(tx.accountAmount) : '',
  toAmount: tx.toAmount != null ? String(tx.toAmount) : '',
  sourceType: tx.source?.type === 'fx' ? 'fx' : 'manual',
  ...(tx.source?.type === 'group' && { keepSource: tx.source }),
  ...(tx.title && { title: tx.title }),
  ...(tx.tripId && { tripId: tx.tripId }),
})

// 帳目要顯示的標題：群組同步來的有 title；手動帳目沒有標題，先用備註，再用分類（呼叫端轉成目前語言）
export const entryHeadline = (tx: Pick<Transaction, 'title' | 'note' | 'category'>, categoryLabel: (category: string | undefined) => string) => tx.title || tx.note || categoryLabel(tx.category)
