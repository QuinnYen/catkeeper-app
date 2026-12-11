// P28 匯出：帳目 → 固定格式 CSV（純函式）。表頭固定、不隨語言變，匯出的檔案可以原樣再匯入（見 parse.ts）。
// 範圍：tripId 有值就只匯該旅程的帳目，沒有就是整個帳本。只匯支出與收入（轉帳與尚未匯入的群組快照不匯出）。
// 每一列都帶旅程、帳戶、金額的完整資訊（雙幣別：實際金額與幣別、統計幣別金額、帳戶扣款金額），這樣在空帳號也能重建。
import { escapeCell } from '../../../utils/csvExport.ts'
import { isSnapshotTx } from '../../ledger/source.ts'
import { categoryName } from '../../ledger/categories.ts'
import { tripHome } from '../trips.ts'
import type { TFn } from '../../../types/i18n.ts'
import type { Account, Ledger, ResolvedCategories, Transaction, Trip } from '../../../types/ledger.ts'

const BOM = String.fromCharCode(0xFEFF)
const createdMs = (tx: Pick<Transaction, 'createdAt'>) => tx.createdAt?.toMillis?.() ?? 0

// 欄位順序：前面是人看得懂的（日期、類型、類別、標題、備註、帳戶、金額與幣別、旅程），後面是系統用的（匯率、類別 key、旅程 id、帳目 id）。
// 匯入依表頭名稱對應、不依順序，所以舊檔（不同順序）照樣能匯入。
export const READABLE_HEADERS = [
  'date', 'type', 'categoryName', 'title', 'note', 'account', 'amount', 'currency', 'baseAmount', 'baseCurrency',
  'accountAmount', 'accountCurrency', 'trip', 'tripCurrency', 'tripHomeCurrency',
]
export const SYSTEM_HEADERS = ['exchangeRate', 'accountRate', 'category', 'tripId', 'id']
export const EXPORT_HEADERS = [...READABLE_HEADERS, ...SYSTEM_HEADERS]

// 這筆帳目會被匯出嗎（支出或收入，且不是群組快照）
export const isExportable = (tx: Transaction) => (tx.type === 'expense' || tx.type === 'income') && !isSnapshotTx(tx)

/**
 * @param ledger       帳本（用到 baseCurrency）
 * @param accounts     帳戶 [{ id, name, currency }]
 * @param transactions 帳目 [{ id, ...fields }]（呼叫端已依範圍篩好；這裡再保險篩一次 tripId）
 * @param categories   resolveCategories 的結果，用來寫自訂類別的名稱
 * @param trips        旅程 [{ id, name, currency, homeCurrency }]
 * @param tripId       只匯這趟旅程（選填）
 * @param t            翻譯函式（只用在標準類別的名稱）
 * @returns 含 BOM 的 CSV 文字；count 是匯出筆數
 */
export const buildTripCsv = ({ ledger, accounts, transactions, categories, trips = [], tripId = null, t }: { ledger: Pick<Ledger, 'baseCurrency'>; accounts: Account[]; transactions: Transaction[]; categories: ResolvedCategories; trips?: Trip[]; tripId?: string | null; t: TFn }) => {
  const list = transactions
    .filter((tx) => isExportable(tx) && (!tripId || tx.tripId === tripId))
    .sort((a, b) => (a.date === b.date ? createdMs(a) - createdMs(b) : a.date < b.date ? -1 : 1))
  const account = (id: string) => accounts.find((a) => a.id === id)
  const trip = (id: string | undefined) => (id ? trips.find((x) => x.id === id) : null)
  const rows = list.map((tx) => {
    const a = account(tx.accountId)
    const tr = trip(tx.tripId)
    const cells: Record<string, string | number | undefined> = {
      date: tx.date, type: tx.type, categoryName: categoryName(categories, tx.type, tx.category ?? '', t), title: tx.title ?? '', note: tx.note ?? '',
      account: a?.name ?? tx.accountId ?? '', amount: tx.amount, currency: tx.currency, baseAmount: tx.baseAmount ?? '', baseCurrency: ledger.baseCurrency,
      accountAmount: tx.accountAmount ?? '', accountCurrency: a?.currency ?? '', trip: tr?.name ?? '', tripCurrency: tr?.currency ?? '', tripHomeCurrency: tr ? tripHome(tr, ledger.baseCurrency) : '',
      exchangeRate: tx.exchangeRate ?? '', accountRate: tx.accountRate ?? '', category: tx.category ?? '', tripId: tx.tripId ?? '', id: tx.id,
    }
    return EXPORT_HEADERS.map((h) => cells[h])
  })
  return { csv: BOM + [EXPORT_HEADERS, ...rows].map((r) => r.map(escapeCell).join(',')).join('\n'), count: list.length }
}

// 檔名：帳本（或旅程）名稱＋日期範圍（YYYYMMDD-YYYYMMDD，見 exportRange.ts 的 rangeLabel），全部則是匯出日期（YYYYMMDD）
export const tripCsvFileName = (name: string, now = new Date(), range = '') => {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${name}_${range || `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`}.csv`
}
