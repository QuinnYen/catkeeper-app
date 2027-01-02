// 群組 → 個人帳本的同步計畫（純函式，不碰 Firestore）。
// 把「連結之後、我的分攤」變成快照帳戶裡的帳目；呼叫端依回傳的 upserts／deletes 寫入。
// 規則見 spec 第 2 節：分攤口徑、固定 id、消費時間（createdAt）在 linkedAt 之後、贊助不帶、已匯入的（匯入某個帳戶的）金額、日期、標題跟著群組更新。
import { roundToCurrency } from '../../config/currencies.ts'
import { snapshotAccountId, syncedTxId } from './paths.ts'
import { isSnapshotTx } from './source.ts'
import { NOTE_MAX, TITLE_MAX } from './constants.ts'
import { DEFAULT_EXPENSE_KEYS, DEFAULT_INCOME_KEYS } from './categories.ts'
import { addMoney } from './money.ts'
import type { Uid, Expense, Income } from '../../types/group.ts'
import type { Transaction } from '../../types/ledger.ts'

/** 群組帳目（支出或收入文件加上 id），同步計畫只讀其中的欄位 */
export type SyncItem = Partial<Expense & Income> & { id: string }
type Kind = 'expense' | 'income'
/** 同步出來的個人帳目（寫入 Firestore 的欄位，不含 id 與 createdAt） */
export type SyncRow = Omit<Transaction, 'id' | 'createdAt'>
type CategoryKeys = { expense: string[]; income: string[] }

const pad = (n: number) => String(n).padStart(2, '0')

// Firestore Timestamp、Date、毫秒數都收
export const toMillis = (v: unknown): number | null => {
  if (v == null) return null
  if (typeof (v as { toMillis?: unknown }).toMillis === 'function') return (v as { toMillis: () => number }).toMillis()
  if (v instanceof Date) return v.getTime()
  return typeof v === 'number' ? v : null
}

// 毫秒 → 'YYYY-MM-DD'（本機時間，與群組頁依月份載入的邊界一致）
export const toDateString = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// 群組帳目的類別（標準代碼或自訂文字）：帳本的類別清單裡有同 key 就沿用，對不上一律歸「其他」
export const mapCategory = (c: string | undefined, keys: string[]) => (keys.includes(c as string) ? c : 'other')

/** 已匯入帳目跟著群組走的欄位（帳戶、分類、備註由使用者決定） */
export const LINKED_FIELDS = ['amount', 'currency', 'exchangeRate', 'baseAmount', 'title', 'date'] as const
export interface LinkedChange { id: string; next: SyncRow | null }

/**
 * 已匯入帳目套用群組的新內容。帳目幣別和帳戶相同時不需要扣款金額；不同時，
 * 金額與幣別都沒變就沿用原本的扣款金額（使用者可能填了實際金額），只有金額變了沿用扣款匯率，
 * 幣別換了要用 rate（1 新幣別 = ? 帳戶幣別），沒有就回傳 null（這次不改）。
 */
export const applyLinkedRow = (current: Transaction, next: SyncRow, accountCurrency: string, rate?: number): Transaction | null => {
  const out = { ...current } as Transaction
  for (const k of LINKED_FIELDS) Object.assign(out, { [k]: next[k] })
  if (next.currency === accountCurrency) {
    delete out.accountAmount
    delete out.accountRate
    return out
  }
  if (next.currency === current.currency && next.amount === current.amount && current.accountAmount) return out
  const r = next.currency === current.currency ? current.accountRate : rate
  if (!(r! > 0)) return null
  out.accountRate = r
  out.accountAmount = roundToCurrency(next.amount * r!, accountCurrency)
  return out.accountAmount > 0 ? out : null
}

const FIELDS: (keyof Transaction)[] = ['type', 'accountId', 'amount', 'currency', 'exchangeRate', 'baseAmount', 'title', 'category', 'note', 'date']
const sameRow = (a: Partial<Transaction>, b: Partial<Transaction>) => FIELDS.every((k) => a[k] === b[k]) && JSON.stringify(a.source) === JSON.stringify(b.source)

/**
 * 算出一筆群組帳目對應的個人帳目；不該產生時回傳 null，需要匯率才能算時回傳 { pending: true }。
 * - amount、currency：該筆帳目原幣下我的份額（originalAmount × splits[uid] ÷ amount）
 * - baseAmount：splits[uid]（群組基準幣）換成帳本統計幣別：同幣別直接用；帳目的 homeCurrency 剛好是統計幣別就用 homeRate；
 *   否則用 groupToLedgerRate（首次同步當下的匯率）。已同步且份額沒變的帳目沿用原本的匯率與金額（凍結）。
 */
interface BuildRowInput {
  kind: Kind
  item: SyncItem
  uid: Uid
  groupId: string
  groupBaseCurrency: string
  ledgerBaseCurrency: string
  groupToLedgerRate?: number
  categoryKeys: CategoryKeys
  existing?: Transaction
}

const buildRow = ({ kind, item, uid, groupId, groupBaseCurrency, ledgerBaseCurrency, groupToLedgerRate, categoryKeys, existing }: BuildRowInput): SyncRow | { pending: true } | null => {
  if (kind === 'income' && item.isSponsorship) return null
  const share = item.splits?.[uid] ?? 0
  const total = item.amount ?? 0
  if (!(share > 0) || !(total > 0)) return null
  const createdMs = toMillis(item.createdAt)
  if (createdMs == null) return null

  const currency = item.currency || groupBaseCurrency
  const original = item.originalAmount ?? total
  const amount = roundToCurrency((original * share) / total, currency)
  if (!(amount > 0)) return null

  let exchangeRate: number
  let baseAmount: number
  const frozen = existing && existing.currency === currency && existing.amount === amount && existing.baseAmount > 0 && (existing.exchangeRate ?? 0) > 0
  if (frozen) {
    exchangeRate = existing.exchangeRate!
    baseAmount = existing.baseAmount
  } else {
    if (groupBaseCurrency === ledgerBaseCurrency) baseAmount = roundToCurrency(share, ledgerBaseCurrency)
    else if (item.homeCurrency === ledgerBaseCurrency && (item.homeRate ?? 0) > 0) baseAmount = roundToCurrency(share * item.homeRate!, ledgerBaseCurrency)
    else if ((groupToLedgerRate ?? 0) > 0) baseAmount = roundToCurrency(share * groupToLedgerRate!, ledgerBaseCurrency)
    else return { pending: true }
    if (!(baseAmount > 0)) return null
    exchangeRate = Math.round((baseAmount / amount) * 1e10) / 1e10
  }

  const edited = existing?.source?.edited
  const category = edited?.category && existing ? existing.category : mapCategory(item.category, categoryKeys[kind === 'income' ? 'income' : 'expense'])
  const note = edited?.note && existing ? existing.note : String(item.note ?? '').slice(0, NOTE_MAX)
  return {
    type: kind === 'income' ? 'income' : 'expense',
    accountId: snapshotAccountId(groupId),
    amount,
    currency,
    exchangeRate,
    baseAmount,
    title: String(item.title ?? '').slice(0, TITLE_MAX),
    category,
    note,
    date: toDateString(createdMs),
    source: { type: 'group', groupId, kind, itemId: item.id, ...(edited && { edited }) },
  }
}

/**
 * @param uid              本人
 * @param groupId          要同步的群組
 * @param linkedAt         連結時間（Timestamp／Date／毫秒）；只同步消費時間在它之後的帳目
 * @param groupBaseCurrency、ledgerBaseCurrency  群組基準幣、帳本統計幣別
 * @param groupToLedgerRate 1 群組基準幣 = ? 統計幣別（兩者不同、且帳目沒有可用的 homeRate 時才需要）
 * @param expenses、incomes 群組帳目 [{ id, ...fields }]（呼叫端已查詢 createdAt >= linkedAt 也沒關係，這裡會再篩一次）
 * @param existing         帳本內現有的帳目 [{ id, ...fields }]
 * @param categories       帳本的類別 key { expense: [...], income: [...] }（預設是預設清單）；群組帳目類別對不到歸 'other'
 * @param now              新帳目的 createdAt（呼叫端傳 serverTimestamp()）
 * @returns { upserts: [{ id, data }], deletes: [id], snapshot: { count, net }, pending: [id], linked: [{ id, next }] }
 *   linked 是已匯入帳目要跟著改的內容；next 為 null 表示要刪掉（呼叫端同時調整帳戶餘額）。
 *   pending 是需要匯率才能算的帳目 id；呼叫端取得匯率後重新計畫。pending 的既有帳目不會被刪除。
 */
export interface PlanGroupSyncInput {
  uid: Uid
  groupId: string
  linkedAt: unknown
  groupBaseCurrency: string
  ledgerBaseCurrency: string
  groupToLedgerRate?: number
  expenses?: SyncItem[]
  incomes?: SyncItem[]
  existing?: Transaction[]
  categories?: CategoryKeys
  /** 新帳目的 createdAt（呼叫端傳 serverTimestamp()） */
  now: unknown
}

export const planGroupSync = ({ uid, groupId, linkedAt, groupBaseCurrency, ledgerBaseCurrency, groupToLedgerRate, expenses = [], incomes = [], existing = [], categories = { expense: DEFAULT_EXPENSE_KEYS, income: DEFAULT_INCOME_KEYS }, now }: PlanGroupSyncInput) => {
  const linkedMs = toMillis(linkedAt)
  const mine = existing.filter((t) => t.source?.type === 'group' && t.source.groupId === groupId)
  const importedById = new Map(mine.filter((t) => !isSnapshotTx(t)).map((t) => [t.id, t]))
  const snapshotById = new Map(mine.filter(isSnapshotTx).map((t) => [t.id, t]))

  const upserts: { id: string; data: Record<string, unknown> }[] = []
  const keep = new Set<string>()
  const pending: string[] = []
  const linked: LinkedChange[] = []
  const finalRows: (Transaction | SyncRow)[] = []

  const handle = (kind: Kind, item: SyncItem) => {
    const id = syncedTxId(groupId, kind, item.id)
    const createdMs = toMillis(item.createdAt)
    // 建立時間還在等伺服器（本機剛寫入）：這次不動它，也不能當成已刪除
    if (createdMs == null) { keep.add(id); return }
    if (createdMs < linkedMs!) return
    const imported = importedById.get(id)
    if (imported) {
      const row = buildRow({ kind, item, uid, groupId, groupBaseCurrency, ledgerBaseCurrency, groupToLedgerRate, categoryKeys: categories, existing: imported })
      if (!row) return
      keep.add(id)
      if ('pending' in row) pending.push(id)
      else if (!LINKED_FIELDS.every((k) => imported[k] === row[k])) linked.push({ id, next: row })
      return
    }
    const old = snapshotById.get(id)
    const row = buildRow({ kind, item, uid, groupId, groupBaseCurrency, ledgerBaseCurrency, groupToLedgerRate, categoryKeys: categories, existing: old })
    if (!row) return
    if ('pending' in row) {
      pending.push(id)
      keep.add(id)
      if (old) finalRows.push(old)
      return
    }
    keep.add(id)
    if (!old) {
      upserts.push({ id, data: { ...row, createdAt: now } })
      finalRows.push(row)
    } else if (!sameRow(old, row)) {
      upserts.push({ id, data: { ...row, createdAt: old.createdAt } })
      finalRows.push(row)
    } else finalRows.push(old)
  }

  for (const e of expenses) handle('expense', e)
  for (const i of incomes) handle('income', i)

  // 快照裡有、這次沒產生的：來源已刪除，或消費日期被改到連結之前
  const deletes = [...snapshotById.keys()].filter((id) => !keep.has(id))

  // 已匯入的：來源已刪除，或我已經沒有分攤
  for (const id of importedById.keys()) if (!keep.has(id)) linked.push({ id, next: null })

  let net = 0
  for (const r of finalRows) net = addMoney(net, r.type === 'income' ? r.baseAmount : -r.baseAmount)
  return { upserts, deletes, snapshot: { count: finalRows.length, net }, pending, linked }
}
