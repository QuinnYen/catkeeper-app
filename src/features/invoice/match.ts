// 發票與記帳帳目的對應（純函式）。帳目文件 id 用發票的 id（einv_YYYYMMDD_號碼），有這個 id 的帳目就是「已歸戶」。
import { isSnapshotTx } from '../ledger/source.ts'
import { NOTE_MAX } from '../ledger/constants.ts'
import type { Transaction, TxData } from '../../types/ledger.ts'

export interface Invoice { id: string; date: string; amount: number; currency: string; seller: string; items: string[]; keyName: string }

const TITLE_MAX = 50 // 與 firestore.rules 的 title 上限一致
export const invoiceTitle = (i: Pick<Invoice, 'seller'>) => i.seller.slice(0, TITLE_MAX)
export const invoiceNote = (i: Pick<Invoice, 'items'>) => i.items.join(', ').slice(0, NOTE_MAX)

// 'YYYY-MM' 這個月的發票帳目 id 範圍（開頭含、結尾不含）
export const monthIdRange = (month: string) => { const p = `einv_${month.replace('-', '')}`; return [p, `${p}~`] as const }

// 手動記的、同一天、同幣別、金額完全一樣的支出：可能就是這張發票。固定收支、群組同步、已歸戶的不算
export const duplicatesOf = (invoice: Invoice, txs: Transaction[]) => txs.filter((tx) =>
  tx.type === 'expense' && tx.date === invoice.date && tx.amount === invoice.amount && tx.currency === invoice.currency
  && !tx.id.startsWith('einv_') && !isSnapshotTx(tx) && (tx.source?.type === 'manual' || tx.source?.type === 'fx'))

// 合併覆蓋：帳戶、類別、旅程、金額與匯率沿用手動那筆，標題與備註換成發票的
export const mergedData = (invoice: Invoice, tx: Transaction): TxData => {
  const { id: _id, createdAt: _createdAt, pending: _pending, title: _title, note: _note, ...keep } = tx
  const title = invoiceTitle(invoice)
  const note = invoiceNote(invoice)
  return { ...keep, ...(title && { title }), ...(note && { note }) }
}
