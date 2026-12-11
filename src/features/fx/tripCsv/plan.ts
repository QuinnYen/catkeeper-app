// P28 匯入：紀錄 → 寫入計畫（純函式）。不碰畫面與資料庫，所有「對應」都由呼叫端傳進來：
//   mapping.trips[旅程鍵]      既有旅程 id ｜ NEW（依檔案新建）｜ NONE（不歸入旅程）
//   mapping.accounts[帳戶名稱] 既有帳戶 id ｜ NEW（新建，幣別取自檔案）
//   mapping.categories[`收支:類別 key`] 既有類別 key ｜ NEW（新建，名稱取自檔案）
//   mapping.opening[帳戶名稱]  新建帳戶的期初餘額（數字，預設 0）
// 金額規則：amount＋currency 是實際花的金額與幣別（每筆各自保留）；統計金額依帳本統計幣別重算（見 baseRateFor）。
import { roundToCurrency } from '../../../config/currencies.ts'
import { buildTransactionData } from '../../ledger/entryDraft.ts'
import { buildTripData } from '../trips.ts'
import { CUSTOM_PREFIX, CATEGORY_NAME_MAX, resolveCategories, planCategoryChange } from '../../ledger/categories.ts'
import type { Account, CategoryDoc, Ledger, ResolvedCategories, Trip, TxData } from '../../../types/ledger.ts'
import type { CsvRecord, ImportError, ImportMapping } from '../../../types/tripCsv.ts'
import type { TripData } from '../trips.ts'

type Kind = CategoryDoc['kind']

export interface FileTrip {
  key: string
  id: string
  name: string
  count: number
  tripCurrency: string
  homeCurrency: string
  baseCurrency: string
  currencies: string[]
  mostUsed: string
}

export interface FileAccount { name: string; count: number; currency: string }
export interface FileCategory { mapKey: string; kind: Kind; key: string; name: string; count: number }

/** 要新建的類別 */
export interface NewCategory { kind: Kind; key: string; name: string }

export interface ImportItem {
  id: string
  rowNo: number
  record: CsvRecord
  data: TxData
  skip: boolean
  estimated: boolean
}

export interface ImportPlan {
  items: ImportItem[]
  errors: ImportError[]
  newTrips: { id: string; data: TripData }[]
  newAccounts: { name: string; currency: string; initialBalance: number }[]
  newCategories: NewCategory[]
  recalc: number
}

const pos = (v: number | null | undefined): v is number => v != null && v > 0

export const NEW = '__new__'
export const NONE = '__none__'

const SAFE_ID = /^[A-Za-z0-9_-]{1,100}$/
const mostCommon = (values: string[]) => {
  const m: Record<string, number> = {}
  for (const v of values) if (v) m[v] = (m[v] ?? 0) + 1
  return Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

export const importTxId = (hash: string, rowNo: number) => `imp_${hash}_${String(rowNo).padStart(3, '0')}`
// 帳目文件 id：檔案有合法的 id 就沿用（再匯入同一份不會重複），否則用「檔案雜湊＋列號」
export const recordTxId = (r: Pick<CsvRecord, 'id' | 'rowNo'>, hash: string) => (SAFE_ID.test(r.id ?? '') ? r.id : importTxId(hash, r.rowNo))

// ---------- 檔案裡出現的旅程、帳戶、類別（預覽的三張對應表） ----------

export const tripKeyOf = (r: Pick<CsvRecord, 'tripId' | 'trip'>) => r.tripId || (r.trip ? `n:${r.trip}` : '')

export const fileTrips = (records: CsvRecord[]): FileTrip[] => {
  const map = new Map<string, { key: string; id: string; name: string; rows: CsvRecord[] }>()
  for (const r of records) {
    const key = tripKeyOf(r)
    if (!key) continue
    if (!map.has(key)) map.set(key, { key, id: r.tripId, name: r.trip, rows: [] })
    map.get(key)!.rows.push(r)
  }
  return [...map.values()].map((f) => ({
    key: f.key, id: f.id, name: f.name || f.id, count: f.rows.length,
    tripCurrency: mostCommon(f.rows.map((r) => r.tripCurrency)), homeCurrency: mostCommon(f.rows.map((r) => r.tripHomeCurrency)),
    baseCurrency: mostCommon(f.rows.map((r) => r.baseCurrency)),
    currencies: [...new Set(f.rows.map((r) => r.currency))],
    mostUsed: mostCommon(f.rows.map((r) => r.currency)),
  }))
}

export const fileAccounts = (records: CsvRecord[]): FileAccount[] => {
  const map = new Map<string, { name: string; rows: CsvRecord[] }>()
  for (const r of records) {
    if (!map.has(r.account)) map.set(r.account, { name: r.account, rows: [] })
    map.get(r.account)!.rows.push(r)
  }
  return [...map.values()].map((f) => ({ name: f.name, count: f.rows.length, currency: mostCommon(f.rows.map((r) => r.accountCurrency)) || mostCommon(f.rows.map((r) => r.baseCurrency)) }))
}

export const categoryMapKey = (kind: string, key: string) => `${kind}:${key}`

export const fileCategories = (records: CsvRecord[]): FileCategory[] => {
  const map = new Map<string, FileCategory>()
  for (const r of records) {
    const k = categoryMapKey(r.type, r.category)
    if (!map.has(k)) map.set(k, { mapKey: k, kind: r.type, key: r.category, name: r.categoryName, count: 0 })
    map.get(k)!.count += 1
  }
  return [...map.values()]
}

// ---------- 預設對應 ----------

/**
 * 預設對應：旅程先比 id 再比名稱（名稱同時對到多個不猜，先設為新建，預覽會標出）、沒有就新建；帳戶依名稱比對（優先幣別相同），沒有就新建；
 * 類別 key 已存在就用，否則依名稱找同名類別，都沒有就新建（沒有名稱的未知類別改用「其他」）。
 * liveTrips：未刪除的旅程；accounts：帳本的一般帳戶（不含群組快照帳戶、不含封存）；categories：resolveCategories 的結果。
 */
export const defaultMapping = ({ trips: ft, accounts: fa, categories: fc }: { trips: FileTrip[]; accounts: FileAccount[]; categories: FileCategory[] }, { liveTrips, accounts, categories, nameOf }: { liveTrips: Trip[]; accounts: Account[]; categories: ResolvedCategories; nameOf: (kind: string, key: string) => string }) => {
  const mapping: ImportMapping = { trips: {}, accounts: {}, categories: {}, opening: {} }
  for (const f of ft) {
    const byId = f.id ? liveTrips.find((x) => x.id === f.id) : null
    const byName = liveTrips.filter((x) => x.name === f.name)
    mapping.trips[f.key] = byId ? byId.id : byName.length === 1 ? byName[0].id : NEW
  }
  for (const f of fa) {
    const same = accounts.filter((a) => a.name.trim() === f.name)
    mapping.accounts[f.name] = (same.find((a) => a.currency === f.currency) ?? same[0])?.id ?? NEW
    mapping.opening[f.name] = '0'
  }
  for (const f of fc) {
    const list = categories[f.kind === 'income' ? 'income' : 'expense']
    if (list.some((c) => c.key === f.key)) mapping.categories[f.mapKey] = f.key
    else {
      const byName = f.name ? list.find((c) => nameOf(f.kind, c.key) === f.name) : null
      mapping.categories[f.mapKey] = byName ? byName.key : f.name ? NEW : 'other'
    }
  }
  return mapping
}

// 新建旅程的資料與 id；id 沿用檔案的 tripId（再匯入或換帳號時能對上），撞到既有文件（含垃圾桶）就另取
export const planNewTrip = (f: FileTrip, { ledgerBase, allTripIds, hash, index }: { ledgerBase: string; allTripIds: Set<string>; hash: string; index: number }): { error: string; detail: string } | { id: string; data: TripData } => {
  let home = f.homeCurrency || f.baseCurrency || ledgerBase
  const cur = f.tripCurrency || (f.mostUsed !== home ? f.mostUsed : f.currencies.find((c) => c !== home)) || ''
  if (!cur) return { error: 'tripCurrency', detail: f.name }
  // 旅程的母國貨幣與旅行地貨幣至少有一個要等於帳本統計幣別，否則旅程統計無法換算：母國貨幣改用帳本統計幣別
  if (home !== ledgerBase && cur !== ledgerBase) home = ledgerBase
  const built = buildTripData({ name: f.name, currency: cur, homeCurrency: home, statsMode: 'show' })
  if (!built.ok) return { error: built.reason === 'sameCurrency' ? 'sameCurrency' : 'tripCurrency', detail: f.name }
  const wanted = f.id && SAFE_ID.test(f.id) && !allTripIds.has(f.id) ? f.id : `imp${hash}t${index}`
  return { id: wanted, data: built.data }
}

// 新建類別要用的 key：檔案裡是自訂類別（c_ 開頭）就沿用，否則（舊格式或別的帳本的標準類別）另取
const newCategoryKey = (f: FileCategory, taken: Set<string>, hash: string, index: number) => {
  if (f.key.startsWith(CUSTOM_PREFIX) && f.key.length <= 30 && !taken.has(f.key)) return f.key
  return `${CUSTOM_PREFIX}${hash.slice(0, 6)}${index}`
}

/**
 * 統計金額的匯率（1 currency = ? 帳本統計幣別）。回傳 { rate, source } 或 null（沒有可用匯率）：
 * 幣別就是統計幣別 → 不需要；檔案母國幣別 = 帳本統計幣別 → 用每列的統計金額（金額一致）；
 * 否則（幣別不同，要重算）→ 帳戶是統計幣別且有扣款金額就用它的比例；再不行用 fallbackRates（目前匯率，呼叫端查好）。
 */
export const baseRateFor = (r: CsvRecord, ledgerBase: string, accountCurrency: string, fallbackRates: Record<string, number> = {}): { rate: number | null; source: string } | null => {
  if (r.currency === ledgerBase) return { rate: null, source: 'same' }
  const fileBase = r.baseCurrency || ledgerBase
  if (fileBase === ledgerBase) {
    if (pos(r.baseAmount)) {
      const byRate = pos(r.exchangeRate) && Math.abs(roundToCurrency(r.amount * r.exchangeRate, ledgerBase) - r.baseAmount) < 1e-9
      return { rate: byRate ? r.exchangeRate : r.baseAmount / r.amount, source: 'file' }
    }
    if (pos(r.exchangeRate)) return { rate: r.exchangeRate, source: 'file' }
  }
  if (accountCurrency === ledgerBase && pos(r.accountAmount) && (r.accountCurrency === ledgerBase || !r.accountCurrency)) return { rate: r.accountAmount / r.amount, source: 'account' }
  if (fallbackRates[r.currency] > 0) return { rate: fallbackRates[r.currency], source: 'estimate' }
  return null
}

/**
 * 紀錄 → 寫入計畫。
 * 輸入：records（標準紀錄）、hash、ledger、accounts（帳本帳戶）、trips（全部旅程，含垃圾桶）、categories（resolveCategories）、
 *       mapping、forceTripId（旅程頁匯入或舊格式：所有列一律歸入這趟旅程）、existingIds（已存在的帳目 id，略過）、fallbackRates（{ 幣別: 對統計幣別的匯率 }）。
 * 回傳 { items, errors, newTrips, newAccounts, newCategories, recalc }：
 *   items [{ id, rowNo, record, data, skip }]（data 的 accountId 若是新建帳戶，格式為 `new:帳戶名稱`，寫入時換成真正的 id）
 *   newTrips [{ id, data }]、newAccounts [{ name, currency, initialBalance }]、newCategories [{ kind, key, name }]
 *   recalc：檔案的統計幣別與帳本不同、需要重算統計金額的筆數
 */
export const buildImportPlan = ({ records, hash, ledger, accounts, trips, categories, mapping, forceTripId = null, existingIds = new Set<string>(), fallbackRates = {} }: { records: CsvRecord[]; hash: string; ledger: Pick<Ledger, 'baseCurrency'>; accounts: Account[]; trips: Trip[]; categories: ResolvedCategories; mapping: ImportMapping; forceTripId?: string | null; existingIds?: Set<string>; fallbackRates?: Record<string, number> }): ImportPlan => {
  const items: ImportItem[] = []
  const errors: ImportError[] = []
  const base = ledger.baseCurrency
  const usable = accounts.filter((a) => a.kind !== 'group')
  const allTripIds = new Set(trips.map((x) => x.id))
  const liveTripIds = new Set(trips.filter((x) => !x.deletedAt).map((x) => x.id))
  if (forceTripId && !liveTripIds.has(forceTripId)) return { items, errors: [{ rowNo: 0, reason: 'trip' }], newTrips: [], newAccounts: [], newCategories: [], recalc: 0 }

  // 檔案旅程 → 目標旅程 id（新建的旅程算出 id 與資料）
  const newTrips: ImportPlan['newTrips'] = []
  const tripTarget: Record<string, string | null> = {}
  if (!forceTripId) {
    fileTrips(records).forEach((f, i) => {
      const m = mapping.trips[f.key] ?? NEW
      if (m === NONE) return (tripTarget[f.key] = null)
      if (m !== NEW) return (tripTarget[f.key] = liveTripIds.has(m) ? m : null)
      const p = planNewTrip(f, { ledgerBase: base, allTripIds, hash, index: i })
      if ('error' in p) return errors.push({ rowNo: 0, reason: p.error, detail: p.detail })
      newTrips.push({ id: p.id, data: p.data })
      tripTarget[f.key] = p.id
      allTripIds.add(p.id)
    })
  }

  // 新建帳戶（虛擬帳戶讓 buildTransactionData 驗證；寫入時換成真正的 id）
  const newAccounts: ImportPlan['newAccounts'] = []
  const virtual: Account[] = []
  const used = new Set(records.map((r) => r.account))
  for (const f of fileAccounts(records)) {
    if (!used.has(f.name) || mapping.accounts[f.name] !== NEW) continue
    const opening = Number(mapping.opening?.[f.name] ?? 0)
    const currency = f.currency || base
    newAccounts.push({ name: f.name, currency, initialBalance: Number.isFinite(opening) ? opening : 0 })
    virtual.push({ id: `new:${f.name}`, name: f.name, type: 'other', currency, kind: 'normal' })
  }

  // 新建類別
  const newCategories: NewCategory[] = []
  const catTarget: Record<string, string> = {}
  const takenKeys = new Set([...categories.expense, ...categories.income].map((c) => c.key))
  fileCategories(records).forEach((f, i) => {
    const m = mapping.categories[f.mapKey] ?? NEW
    if (m !== NEW) return (catTarget[f.mapKey] = m)
    const name = (f.name || f.key).trim().slice(0, CATEGORY_NAME_MAX)
    const dup = newCategories.find((c) => c.kind === f.kind && c.name === name)
    if (dup) return (catTarget[f.mapKey] = dup.key)
    const key = newCategoryKey(f, takenKeys, hash, i)
    takenKeys.add(key)
    newCategories.push({ kind: f.kind, key, name })
    catTarget[f.mapKey] = key
  })

  let recalc = 0
  for (const r of records) {
    const accountId = mapping.accounts[r.account] === NEW ? `new:${r.account}` : mapping.accounts[r.account]
    const account = [...usable, ...virtual].find((a) => a.id === accountId)
    if (!account) { errors.push({ rowNo: r.rowNo, reason: 'account', detail: r.account }); continue }
    const tripId = forceTripId ?? (tripKeyOf(r) ? tripTarget[tripKeyOf(r)] ?? null : null)
    const category = catTarget[categoryMapKey(r.type, r.category)]
    if (!category) { errors.push({ rowNo: r.rowNo, reason: 'category', detail: r.category }); continue }

    if (r.baseCurrency && r.baseCurrency !== base && r.currency !== base) recalc += 1
    const br = baseRateFor(r, base, account.currency, fallbackRates)
    if (!br) { errors.push({ rowNo: r.rowNo, reason: 'baseRate', detail: r.currency }); continue }

    // 帳戶扣款：帳戶幣別與實際幣別不同時需要。優先用檔案的扣款金額（幣別要相同），帳戶是檔案統計幣別時用統計金額
    let accountAmount: number | undefined
    let accountRate: number | undefined
    if (account.currency !== r.currency) {
      if (pos(r.accountAmount) && (!r.accountCurrency || r.accountCurrency === account.currency)) { accountAmount = r.accountAmount; accountRate = r.accountRate ?? undefined }
      else if (pos(r.baseAmount) && account.currency === r.baseCurrency) accountAmount = r.baseAmount
      else if (account.currency === base && br.rate) accountAmount = roundToCurrency(r.amount * br.rate, base)
      else { errors.push({ rowNo: r.rowNo, reason: 'accountCurrency', detail: r.account }); continue }
    }

    const built = buildTransactionData({
      draft: {
        kind: r.type, amount: r.amount, currency: r.currency, date: r.date, note: r.note, accountId: account.id, category,
        ...(r.title && { title: r.title.slice(0, 50) }), ...(tripId && { tripId }),
        ...(br.rate && { baseRate: br.rate }), ...(accountAmount && { accountAmount }), ...(accountRate && { accountRate }),
      },
      accounts: [...usable, ...virtual], ledgerBaseCurrency: base,
    })
    if (!built.ok) { errors.push({ rowNo: r.rowNo, reason: built.reason === 'amount' ? 'amount' : built.reason }); continue }
    const id = recordTxId(r, hash)
    items.push({ id, rowNo: r.rowNo, record: r, data: built.data, skip: existingIds.has(id), estimated: br.source === 'estimate' })
  }
  return { items, errors, newTrips, newAccounts, newCategories, recalc }
}

// 預覽用的彙總：筆數（新增／已存在略過）、日期範圍、支出的各實際幣別合計與統計幣別合計（雙幣別）、收入筆數、每趟旅程的筆數
export const summarizePlan = (items: ImportItem[]) => {
  const fresh = items.filter((x) => !x.skip)
  const byCurrency: Record<string, number> = {}
  const byTrip: Record<string, number> = {}
  let base = 0
  let incomes = 0
  for (const x of fresh) {
    if (x.data.type === 'income') incomes += 1
    else {
      byCurrency[x.data.currency as string] = (byCurrency[x.data.currency as string] ?? 0) + x.data.amount
      base += x.data.baseAmount as number
    }
    const k = x.data.tripId ?? ''
    byTrip[k] = (byTrip[k] ?? 0) + 1
  }
  const dates = items.map((x) => x.data.date).sort()
  return { total: items.length, fresh: fresh.length, skipped: items.length - fresh.length, from: dates[0] ?? null, to: dates.at(-1) ?? null, byCurrency, byTrip, base, incomes, estimated: fresh.filter((x) => x.estimated).length }
}

/**
 * 新建類別要寫的類別文件（用 planCategoryChange 逐一加入，沒有任何類別文件時第一次會一併寫入預設清單）。
 * stored：目前的類別文件（可能是 []）；adds：plan.newCategories；baseNameOf(kind, key)：標準類別的顯示名稱。
 * 回傳 { sets: [{ id, data }] } 或 { error, detail }（error：duplicate、limit、name）。
 */
export const planCategoryAdds = (stored: CategoryDoc[] | null | undefined, adds: NewCategory[], baseNameOf: (kind: string, key: string) => string): { error: string; detail: string } | { sets: { id: string; data: Omit<CategoryDoc, 'id'> }[] } => {
  let cur: CategoryDoc[] = stored ?? []
  const writes = new Map<string, Omit<CategoryDoc, 'id'>>()
  for (const a of adds) {
    const nameOf = (kind: string, key: string) => resolveCategories(cur)[kind === 'income' ? 'income' : 'expense'].find((c) => c.key === key)?.name ?? baseNameOf(kind, key)
    const r = planCategoryChange(cur, { type: 'add', kind: a.kind, name: a.name, key: a.key }, nameOf)
    if ('error' in r) return { error: r.error, detail: a.name }
    for (const s of r.sets) {
      writes.set(s.id, s.data)
      cur = [...cur.filter((d) => d.id !== s.id), { id: s.id, ...s.data }]
    }
  }
  return { sets: [...writes].map(([id, data]) => ({ id, data })) }
}
