// 雲端備份的「設定檔」（純函式）：帳本設定、帳戶、類別、旅程、固定項目規則，不含帳目。
// 還原一律是「合併」：只補現有帳本缺的項目，先比 id，再比名稱，絕不覆蓋或刪除現有資料。
import { LEDGER_NAME_MAX, ACCOUNT_NAME_MAX } from '../ledger/constants.ts'
import { CATEGORY_NAME_MAX } from '../ledger/categories.ts'
import { sumSaved } from '../../utils/savings.ts'
import type { Account, CategoryDoc, Ledger, LedgerRecurringRule, Trip } from '../../types/ledger.ts'
import type { SavingsEntry, SavingsGoal } from '../../types/savings.ts'

/** 設定檔裡的各項目（時間一律是毫秒）；欄位白名單見下方 *_FIELDS */
export interface BackupAccount { id: string; name: string; type?: string; currency: string; initialBalance?: number; archived?: boolean; icon?: string; note?: string; excluded?: boolean; createdAt: number | null }
export interface BackupCategory { id: string; kind: 'expense' | 'income'; key: string; name?: string; order?: number; budget?: number; icon?: string }
export interface BackupTrip { id: string; name: string; currency: string; homeCurrency?: string; budget?: number; countInStats?: boolean; statsMode?: string; groupId?: string; ended?: boolean; createdAt: number | null; deletedAt?: number }
export interface BackupRule { id: string; kind: string; name?: string; accountId: string; toAccountId?: string; amount: number; category?: string; note?: string; frequency: string; startDate: string; endDate?: string; dayOfMonth?: number; endCount?: number; rate?: number; enabled?: boolean; generatedThrough?: string; createdAt: number | null }
export interface BackupLedger { id: string; name: string; baseCurrency: string; icon?: string; color?: string; monthStartDay?: number; weekStartDay?: number; yearStartMonth?: number; monthBudget?: number; yearBudget?: number; holidayAdjust?: string; createdAt: number | null }
/** 帳號層級的資料（不屬於任何一本帳本）：匯率頁設定、付款方式、儲蓄目標與存提款紀錄。version 2 起每個帳本檔都帶一份 */
export interface BackupSpendMethod { name: string; type: string; createdAt: number | null }
export interface BackupSavingsEntry { type: 'save' | 'withdraw'; amount: number; title?: string; date: string; createdAt: number | null }
export interface BackupSavingsGoal { id: string; title: string; targetAmount: number; currency: string; targetDate?: string; createdAt: number | null; entries: BackupSavingsEntry[] }
export interface BackupUser {
  fx?: Record<string, unknown>
  spendMethods: BackupSpendMethod[]
  savingsGoals: BackupSavingsGoal[]
  /** 檔案超過 2MB 時，存提款紀錄沒有放進來（目標本身仍在） */
  entriesOmitted?: boolean
}
export interface SettingsBackup {
  format: string
  version: number
  sourceVersion: number
  exportedAt: number | null
  ledger: BackupLedger
  accounts: BackupAccount[]
  categories: BackupCategory[]
  recurring: BackupRule[]
  trips: BackupTrip[]
  /** version 1 的舊檔沒有 */
  user?: BackupUser
}

/** 還原時「現有帳本」的設定 */
export interface CurrentSettings {
  accounts: Account[]; categories: CategoryDoc[]; trips: Trip[]; recurring: LedgerRecurringRule[]
  /** 匯率頁設定文件（沒有就是 null） */
  fx: Record<string, unknown> | null
  spendMethods: { id: string; name?: string; type?: string }[]
  savingsGoals: (SavingsGoal & { entries: SavingsEntry[] })[]
}

export type ParseBackupResult =
  | { ok: true; settings: SettingsBackup; summary: { name: string; accounts: number; categories: number; trips: number; recurring: number; exportedAt: number | null } }
  | { ok: false; reason: string }

export const SETTINGS_FORMAT = 'catsplit-settings-backup'
export const SETTINGS_VERSION = 2
export const SETTINGS_LIMITS = { accounts: 100, categories: 120, recurring: 300, trips: 200, bytes: 2 * 1024 * 1024 }

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()
const ID_RE = /^[A-Za-z0-9_-]{1,120}$/
const isCode = (v: unknown) => typeof v === 'string' && v.length === 3

// 欄位白名單（與 functions/driveBackup.js 一致，有對照測試）。帳戶不含 balance：餘額由帳目決定，不是設定
const LEDGER_FIELDS = ['name', 'baseCurrency', 'icon', 'color', 'monthStartDay', 'weekStartDay', 'yearStartMonth', 'monthBudget', 'yearBudget', 'holidayAdjust']
const ACCOUNT_FIELDS = ['name', 'type', 'currency', 'initialBalance', 'archived', 'icon', 'order', 'note', 'excluded']
const TRIP_FIELDS = ['name', 'currency', 'homeCurrency', 'budget', 'countInStats', 'statsMode', 'groupId', 'ended']
const CATEGORY_FIELDS = ['kind', 'key', 'name', 'order', 'budget', 'icon']
const RULE_FIELDS = ['kind', 'name', 'accountId', 'toAccountId', 'amount', 'category', 'note', 'frequency', 'startDate', 'endDate', 'dayOfMonth', 'endCount', 'rate', 'enabled', 'generatedThrough']
// 匯率頁設定文件的欄位（與 firestore.rules 的 validFxSettings 一致；legacy 的 rows 不備份）
const FX_FIELDS = ['decimals', 'defaultAmount', 'showSymbol', 'showCurrencyName', 'keepAmountOnSwitch', 'taxFreePercent', 'cardFeePercent', 'serviceFeePercent', 'addTaxPercent', 'tipPercent', 'showShortcuts', 'customShortcuts', 'customRates', 'rowsByBase']
const SPEND_TYPES = ['cash', 'credit', 'mobile', 'debit', 'emoney', 'transit']
const GOAL_FIELDS = ['title', 'targetAmount', 'currency', 'targetDate']
const ENTRY_FIELDS = ['type', 'amount', 'title', 'date']
// Firestore Timestamp、Date、毫秒數 → 毫秒
const ms = (v: unknown): number | null => (typeof (v as { toMillis?: unknown } | null | undefined)?.toMillis === 'function' ? (v as { toMillis: () => number }).toMillis() : v instanceof Date ? v.getTime() : typeof v === 'number' ? v : null)
const pick = (obj: object, fields: string[]) => {
  const o = obj as Record<string, unknown>
  return Object.fromEntries(fields.filter((k) => o[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]))
}
const withMeta = <T>(doc: { id: string; createdAt?: unknown }, fields: string[]) => ({ id: doc.id, ...pick(doc, fields), createdAt: ms(doc.createdAt) }) as T

/** 帳號層級資料的來源文件（備份時讀到的樣子） */
export interface UserSource { fx?: object | null; spendMethods: (object & { id: string })[]; savingsGoals: (SavingsGoal & { entries: SavingsEntry[] })[] }

export const buildUserBackup = ({ fx, spendMethods, savingsGoals }: UserSource): BackupUser => ({
  ...(fx && Object.keys(pick(fx, FX_FIELDS)).length > 0 && { fx: pick(fx, FX_FIELDS) }),
  spendMethods: spendMethods.map((m) => ({ ...pick(m, ['name', 'type']), createdAt: ms((m as { createdAt?: unknown }).createdAt) }) as BackupSpendMethod),
  savingsGoals: savingsGoals.map((g) => ({
    id: g.id,
    ...pick(g, GOAL_FIELDS),
    createdAt: ms(g.createdAt),
    entries: g.entries.map((e) => ({ ...pick(e, ENTRY_FIELDS), createdAt: ms(e.createdAt) }) as BackupSavingsEntry),
  }) as BackupSavingsGoal),
})

// 組設定檔（快照帳戶 kind: 'group' 不備份）
export const buildSettingsBackup = ({ ledger, accounts, categories, recurring, trips = [], user, now = Date.now() }: { ledger: Ledger; accounts: Account[]; categories: CategoryDoc[]; recurring: LedgerRecurringRule[]; trips?: Trip[]; user?: UserSource; now?: number }): SettingsBackup => ({
  format: SETTINGS_FORMAT,
  version: SETTINGS_VERSION,
  sourceVersion: 1,
  exportedAt: now,
  ledger: withMeta<BackupLedger>(ledger, LEDGER_FIELDS),
  accounts: accounts.filter((a) => a.kind !== 'group').map((a) => withMeta<BackupAccount>(a, ACCOUNT_FIELDS)),
  categories: categories.map((c) => ({ id: c.id, ...pick(c, CATEGORY_FIELDS) }) as BackupCategory),
  recurring: recurring.map((r) => withMeta<BackupRule>(r, RULE_FIELDS)),
  trips: trips.map((t) => {
    const deletedAt = ms(t.deletedAt)
    return { ...withMeta<BackupTrip>(t, TRIP_FIELDS), ...(deletedAt != null && { deletedAt }) }
  }),
  ...(user && { user: buildUserBackup(user) }),
})

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max
// 帳號層級資料的形狀檢查（寫入時 firestore.rules 還會再擋一次）
const validUser = (u: unknown): u is BackupUser => {
  const x = u as Partial<BackupUser> | null
  if (!x || typeof x !== 'object' || !Array.isArray(x.spendMethods) || !Array.isArray(x.savingsGoals)) return false
  if (x.fx !== undefined && (!x.fx || typeof x.fx !== 'object' || Array.isArray(x.fx))) return false
  if (!x.spendMethods.every((m) => m && isStr(m.name, 20) && m.name.length >= 1 && SPEND_TYPES.includes(m.type))) return false
  const goalIds = new Set<string>()
  return x.savingsGoals.every((g) => g && ID_RE.test(g.id ?? '') && !goalIds.has(g.id) && goalIds.add(g.id)
    && isStr(g.title, 50) && g.title.length >= 1 && isNum(g.targetAmount) && g.targetAmount > 0 && g.targetAmount < 1e12 && isCode(g.currency)
    && (g.targetDate === undefined || g.targetDate === null || typeof g.targetDate === 'string')
    && Array.isArray(g.entries) && g.entries.every((e) => e && ['save', 'withdraw'].includes(e.type) && isNum(e.amount) && e.amount > 0 && e.amount < 1e12 && typeof e.date === 'string' && (e.title === undefined || isStr(e.title, 100))))
}

// 驗證（已 JSON.parse）。回傳 { ok:true, settings, summary } 或 { ok:false, reason }
export const parseSettingsBackup = (input: unknown): ParseBackupResult => {
  const json = input as Partial<SettingsBackup> | null
  if (!json || typeof json !== 'object' || json.format !== SETTINGS_FORMAT) return { ok: false, reason: 'format' }
  if (!Number.isInteger(json.version) || json.version! < 1 || json.version! > SETTINGS_VERSION) return { ok: false, reason: 'version' }
  const { ledger, accounts, categories, recurring, trips } = json
  if (!accounts || !categories || !recurring || !trips || ![accounts, categories, recurring, trips].every(Array.isArray)) return { ok: false, reason: 'format' }
  if (!ledger || typeof ledger.name !== 'string' || !ledger.name.trim() || ledger.name.length > LEDGER_NAME_MAX || !isCode(ledger.baseCurrency)) return { ok: false, reason: 'ledger' }
  const L = SETTINGS_LIMITS
  if (accounts.length > L.accounts || categories.length > L.categories || recurring.length > L.recurring || trips.length > L.trips) return { ok: false, reason: 'limit' }
  const unique = (list: { id: string }[]) => { const s = new Set<string>(); return list.every((x) => x && !s.has(x.id) && s.add(x.id)) }
  if (!unique(accounts) || !unique(categories) || !unique(recurring) || !unique(trips)) return { ok: false, reason: 'duplicate' }
  if (!accounts.every((a) => ID_RE.test(a.id ?? '') && typeof a.name === 'string' && a.name.trim() && a.name.length <= ACCOUNT_NAME_MAX && isCode(a.currency))) return { ok: false, reason: 'account' }
  if (!categories.every((c) => typeof c.id === 'string' && ['expense', 'income'].includes(c.kind) && typeof c.key === 'string' && (c.name === undefined || (typeof c.name === 'string' && c.name.length <= CATEGORY_NAME_MAX)))) return { ok: false, reason: 'category' }
  if (!trips.every((t) => ID_RE.test(t.id ?? '') && typeof t.name === 'string' && t.name.trim() && isCode(t.currency))) return { ok: false, reason: 'trip' }
  if (!recurring.every((r) => ID_RE.test(r.id ?? '') && typeof r.accountId === 'string')) return { ok: false, reason: 'recurring' }
  if (json.user !== undefined && !validUser(json.user)) return { ok: false, reason: 'user' }
  return { ok: true, settings: json as SettingsBackup, summary: { name: ledger.name, accounts: accounts.length, categories: categories.length, trips: trips.length, recurring: recurring.length, exportedAt: json.exportedAt ?? null } }
}

/**
 * 合併計畫：只列出「現有帳本缺少」的項目。
 * 比對順序：id 相同 → 視為已存在；否則名稱（不分大小寫、去空白）相同 → 視為已存在；都沒有 → 新增。
 * 帳戶名稱比對另加幣別；類別比對 kind＋顯示名稱（或 key）；旅程比對名稱＋旅行地幣別；固定項目比對 id，或「名稱＋金額＋頻率＋帳戶」。
 * 新增的固定項目引用的帳戶若對應到現有帳戶，會改用現有帳戶的 id；找不到帳戶的規則跳過。
 * @returns { accounts, categories, trips, recurring, skipped }  (新增清單 + 略過的數量)
 */
export const planSettingsMerge = (settings: SettingsBackup, current: CurrentSettings) => {
  const accountMap = new Map<string, string>() // 檔案帳戶 id → 現有（或將新增）帳戶 id
  const adds: { accounts: (BackupAccount & { balance: number; kind: 'normal' })[]; categories: BackupCategory[]; trips: BackupTrip[]; recurring: BackupRule[] } = { accounts: [], categories: [], trips: [], recurring: [] }
  const user = settings.user
  const skipped = { accounts: 0, categories: 0, trips: 0, recurring: 0 }

  const curAccById = new Map(current.accounts.map((a) => [a.id, a]))
  for (const a of settings.accounts) {
    const hit = curAccById.get(a.id) ?? current.accounts.find((c) => c.kind !== 'group' && norm(c.name) === norm(a.name) && c.currency === a.currency)
    if (hit) { accountMap.set(a.id, hit.id); skipped.accounts++ } else {
      accountMap.set(a.id, a.id)
      adds.accounts.push({ ...a, initialBalance: a.initialBalance ?? 0, balance: a.initialBalance ?? 0, kind: 'normal' })
    }
  }

  const catLabel = (c: { name?: string; key: string }) => norm(c.name ?? c.key)
  const curCatIds = new Set(current.categories.map((c) => c.id))
  const maxOrder = (kind: string) => current.categories.filter((c) => c.kind === kind).reduce((m, c) => Math.max(m, c.order ?? 0), -1)
  const nextOrder = { expense: maxOrder('expense'), income: maxOrder('income') }
  for (const c of settings.categories) {
    const hit = curCatIds.has(c.id) || current.categories.some((x) => x.kind === c.kind && catLabel(x) === catLabel(c))
    if (hit) skipped.categories++
    else adds.categories.push({ ...c, order: ++nextOrder[c.kind] })
  }

  const curTripIds = new Set(current.trips.map((t) => t.id))
  for (const t of settings.trips) {
    const hit = curTripIds.has(t.id) || current.trips.some((x) => norm(x.name) === norm(t.name) && x.currency === t.currency)
    if (hit) skipped.trips++
    else adds.trips.push(t)
  }

  const curRuleIds = new Set(current.recurring.map((r) => r.id))
  for (const r of settings.recurring) {
    const accountId = accountMap.get(r.accountId)
    const toAccountId = r.toAccountId === undefined ? undefined : accountMap.get(r.toAccountId)
    const same = current.recurring.some((x) => norm(x.name) === norm(r.name) && x.amount === r.amount && x.frequency === r.frequency && x.accountId === accountId)
    if (!accountId || (r.toAccountId !== undefined && !toAccountId) || curRuleIds.has(r.id) || same) skipped.recurring++
    else adds.recurring.push({ ...r, accountId, ...(toAccountId !== undefined && { toAccountId }) })
  }

  // 帳號層級：匯率設定只在雲端還沒有這份文件時寫入；付款方式、儲蓄目標都只補缺
  const fx = user?.fx && current.fx === null ? user.fx : null
  const spendKey = (m: { name?: string; type?: string }) => `${norm(m.name)}|${m.type}`
  const curSpend = new Set(current.spendMethods.map(spendKey))
  const spendMethods = (user?.spendMethods ?? []).filter((m) => !curSpend.has(spendKey(m)))
  const entryKey = (e: { date?: string; type: string; amount: number; title?: string }) => `${e.date}|${e.type}|${e.amount}|${norm(e.title)}`
  const goalKey = (g: { title: string; currency: string; targetAmount: number }) => `${norm(g.title)}|${g.currency}|${g.targetAmount}`
  const savingsGoals: { goal: BackupSavingsGoal; existingId: string | null; entries: BackupSavingsEntry[] }[] = []
  for (const g of user?.savingsGoals ?? []) {
    const hit = current.savingsGoals.find((c) => c.id === g.id || goalKey(c) === goalKey(g))
    if (!hit) { savingsGoals.push({ goal: g, existingId: null, entries: g.entries }); continue }
    const have = new Set(hit.entries.map(entryKey))
    const entries = g.entries.filter((e) => !have.has(entryKey(e)))
    if (entries.length) savingsGoals.push({ goal: g, existingId: hit.id, entries })
  }
  return { ...adds, fx, spendMethods, savingsGoals, skipped }
}

/** 新目標一開始的已存金額（存款減提款） */
export const goalSavedAmount = (entries: BackupSavingsEntry[]) => sumSaved(entries)

export const hasAnythingToAdd = (plan: Pick<ReturnType<typeof planSettingsMerge>, 'accounts' | 'categories' | 'trips' | 'recurring' | 'fx' | 'spendMethods' | 'savingsGoals'>) => plan.accounts.length + plan.categories.length + plan.trips.length + plan.recurring.length + (plan.fx ? 1 : 0) + plan.spendMethods.length + plan.savingsGoals.length > 0
