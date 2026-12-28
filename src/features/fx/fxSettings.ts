// 匯率換算頁的個人設定（users/{uid}/settings/fx）：輸入驗證與合併預設值，純函式。
// 文件裡每個欄位都是選填，缺少或壞掉的欄位一律退回預設值（DEFAULT_FX_SETTINGS）。
import { DEFAULT_FX_SETTINGS, DEFAULT_ROWS, roundTo, sanitizeRows } from './fxMath.ts'
import type { BuiltinShortcutId, CustomRates, CustomShortcut, FxSettings, SettingField } from '../../types/fx.ts'

type Dict = Record<string, unknown>

export const MAX_CUSTOM_RATES = 20
export const MAX_SHORTCUTS = 8
export const SHORTCUT_NAME_MAX = 12
export const BUILTIN_SHORTCUTS: BuiltinShortcutId[] = ['card', 'taxFree', 'service', 'addTax', 'tip']
export const PERCENT_FIELDS = ['taxFreePercent', 'cardFeePercent', 'serviceFeePercent', 'addTaxPercent', 'tipPercent']
const RATE_KEY = /^[A-Z]{3}_[A-Z]{3}$/

export const BOOL_FIELDS = ['showSymbol', 'showCurrencyName', 'keepAmountOnSwitch']
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const inRange = (v: unknown, min: number, max: number) => isNum(v) && v >= min && v <= max

/**
 * 設定頁一個欄位的輸入 → 要存的值。raw 可以是輸入框的字串。
 * @returns { ok: true, value } | { ok: false, reason }   reason：number（小數位數）、amount（預設金額）、percent（百分比）
 */
export const parseSetting = (field: string, raw: unknown): { ok: true; value: number | boolean } | { ok: false; reason: string } => {
  if (BOOL_FIELDS.includes(field)) return typeof raw === 'boolean' ? { ok: true, value: raw } : { ok: false, reason: 'number' }
  const text = String(raw ?? '').trim()
  // 預設金額可以留空（= 0，打開時不預填）；其他欄位不行
  const n = text === '' && field === 'defaultAmount' ? 0 : Number(text)
  if (text === '' && field !== 'defaultAmount') return { ok: false, reason: field === 'decimals' ? 'number' : 'percent' }
  if (field === 'decimals') return Number.isInteger(n) && inRange(n, 0, 3) ? { ok: true, value: n } : { ok: false, reason: 'number' }
  if (field === 'defaultAmount') return isNum(n) && n >= 0 && n < 1e9 ? { ok: true, value: roundTo(n, 8) } : { ok: false, reason: 'amount' }
  if (PERCENT_FIELDS.includes(field)) return inRange(n, 0, 100) ? { ok: true, value: roundTo(n, 2) } : { ok: false, reason: 'percent' }
  return { ok: false, reason: 'number' }
}

// 自訂匯率：{ 'JPY_TWD': 0.2 }，鍵是「FROM_TO」、值是正數；壞的項目略過，最多 20 組
const cleanCustomRates = (v: unknown): CustomRates => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  const entries = (Object.entries(v) as [string, number][]).filter(([k, r]) => RATE_KEY.test(k) && k.slice(0, 3) !== k.slice(4) && isNum(r) && r > 0)
  return Object.fromEntries(entries.slice(0, MAX_CUSTOM_RATES))
}

// 自訂捷徑的輸入驗證：name 1–12 字（去頭尾空白）、percent 大於 0 且不超過 100、kind 加收或扣除
// @returns { ok: true, value: { name, percent, kind } } | { ok: false, reason }   reason：name、percent、kind
export const parseShortcut = ({ name, percent, kind }: { name: unknown; percent: unknown; kind: unknown }): { ok: true; value: { name: string; percent: number; kind: 'add' | 'deduct' } } | { ok: false; reason: string } => {
  const n = String(name ?? '').trim()
  if (n.length < 1 || n.length > SHORTCUT_NAME_MAX) return { ok: false, reason: 'name' }
  const text = String(percent ?? '').trim()
  const p = Number(text)
  if (text === '' || !Number.isFinite(p) || !(p > 0) || p > 100) return { ok: false, reason: 'percent' }
  if (kind !== 'add' && kind !== 'deduct') return { ok: false, reason: 'kind' }
  return { ok: true, value: { name: n, percent: roundTo(p, 2), kind } }
}

// 內建捷徑的顯示開關：每個都要是布林，缺少或壞掉的用預設值
const cleanShowShortcuts = (v: unknown): FxSettings['showShortcuts'] => {
  const src = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>
  return Object.fromEntries(BUILTIN_SHORTCUTS.map((id) => [id, typeof src[id] === 'boolean' ? src[id] : DEFAULT_FX_SETTINGS.showShortcuts[id]])) as FxSettings['showShortcuts']
}

// 自訂捷徑：壞的項目、重複的 id 略過，最多 MAX_SHORTCUTS 個
const cleanShortcuts = (v: unknown): CustomShortcut[] => {
  if (!Array.isArray(v)) return []
  const seen = new Set<string>()
  const out: CustomShortcut[] = []
  for (const x of v as Dict[]) {
    if (!x || typeof x !== 'object' || typeof x.id !== 'string' || x.id.length < 1 || x.id.length > 16 || seen.has(x.id)) continue
    const r = parseShortcut({ name: typeof x.name === 'string' ? x.name : '', percent: typeof x.percent === 'number' ? x.percent : '', kind: x.kind })
    if (!r.ok) continue
    seen.add(x.id)
    out.push({ id: x.id, ...r.value, visible: x.visible !== false })
  }
  return out.slice(0, MAX_SHORTCUTS)
}

// 把雲端讀到的設定文件（可能是 {}）合併預設值，每個欄位都驗證過
export const mergeFxSettings = (stored: unknown): FxSettings => {
  const s = (stored && typeof stored === 'object' ? stored : {}) as Dict
  const pick = <K extends SettingField>(field: K): FxSettings[K] => {
    if (s[field] === undefined) return DEFAULT_FX_SETTINGS[field]
    const r = parseSetting(field, s[field])
    return r.ok && typeof s[field] === (BOOL_FIELDS.includes(field) ? 'boolean' : 'number') ? r.value as FxSettings[K] : DEFAULT_FX_SETTINGS[field]
  }
  return {
    decimals: pick('decimals'),
    defaultAmount: pick('defaultAmount'),
    showSymbol: pick('showSymbol'),
    showCurrencyName: pick('showCurrencyName'),
    keepAmountOnSwitch: pick('keepAmountOnSwitch'),
    taxFreePercent: pick('taxFreePercent'),
    cardFeePercent: pick('cardFeePercent'),
    serviceFeePercent: pick('serviceFeePercent'),
    addTaxPercent: pick('addTaxPercent'),
    tipPercent: pick('tipPercent'),
    showShortcuts: cleanShowShortcuts(s.showShortcuts),
    customShortcuts: cleanShortcuts(s.customShortcuts),
    customRates: cleanCustomRates(s.customRates),
    rows: sanitizeRows(s.rows) ?? DEFAULT_FX_SETTINGS.rows,
    rowsByBase: cleanRowsByBase(s.rowsByBase),
    currentTripByLedger: cleanCurrentTrips(s.currentTripByLedger),
    legacyRows: sanitizeRows(s.rows),
  }
}

// ---------- 換算列：每種統計幣別各一份 ----------
export const MAX_ROWS_BASES = 20

// rowsByBase：{ [幣別代碼]: 換算列 }，只留幣別代碼格式對、換算列合法的項目，最多 20 種
const cleanRowsByBase = (v: unknown): Record<string, string[]> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  const out: Record<string, string[]> = {}
  for (const [code, rows] of Object.entries(v)) {
    const clean = /^[A-Z]{3}$/.test(code) ? sanitizeRows(rows) : null
    if (clean) out[code] = clean
    if (Object.keys(out).length >= MAX_ROWS_BASES) break
  }
  return out
}

// ---------- 目前旅程：每個帳本各一份 ----------
export const MAX_CURRENT_TRIPS = 50

// currentTripByLedger：{ [帳本 id]: 旅程 id }，只留兩邊都是 1–128 字的字串，最多 50 個帳本
const cleanCurrentTrips = (v: unknown): Record<string, string> => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  const entries = (Object.entries(v) as [string, unknown][]).filter((e): e is [string, string] => e[0].length <= 128 && typeof e[1] === 'string' && e[1].length >= 1 && e[1].length <= 128)
  return Object.fromEntries(entries.slice(0, MAX_CURRENT_TRIPS))
}

// 沒有設定時的預設換算列：第一列是帳本統計幣別，其餘用 JPY、USD、TWD 補到 3 列（去掉重複）
export const defaultRowsFor = (base: string) => [...new Set([base, ...DEFAULT_ROWS])].slice(0, 3)

/**
 * 這個統計幣別要顯示的換算列：
 * 1. 使用者替這種統計幣別存過 → 用它（rowsByBase）；
 * 2. 沒有，統計幣別是 TWD 且有舊版全域的換算列（legacyRows）→ 用舊的（維持原本看到的樣子）；
 * 3. 否則由統計幣別推導（defaultRowsFor）。
 * 存過的列即使沒有包含統計幣別也照用（那是使用者自己的選擇）。
 */
export const resolveRows = (settings: Pick<FxSettings, 'rowsByBase' | 'legacyRows'> | null | undefined, base: string) =>
  settings?.rowsByBase?.[base] ?? (base === 'TWD' && settings?.legacyRows ? settings.legacyRows : defaultRowsFor(base))

// ---------- 自訂匯率的編輯（「幣別」頁，每種幣別對基準幣一筆）----------
// customRates 的鍵是 'FROM_TO'，值是 1 FROM = ? TO；幣別頁只會寫入 TO 是基準幣的項目（見 fxMath.ts 的 adjustRates）。
// 同一組幣別只留一筆：新增 A→B 時會移除 B→A（反向本來就自動取倒數，兩筆並存會互相矛盾）。

export const customRateKey = (from: string, to: string) => `${from}_${to}`

/**
 * 新增或修改一組自訂匯率，回傳新的 customRates（不改動傳入的物件）。
 * @returns { ok: true, customRates } | { ok: false, reason }   reason：same（兩個幣別相同）、rate（要大於 0）、limit（超過上限）
 */
export const setCustomRate = (custom: CustomRates, from: string, to: string, rawRate: unknown): { ok: true; customRates: CustomRates } | { ok: false; reason: string } => {
  if (from === to) return { ok: false, reason: 'same' }
  const rate = Number(String(rawRate ?? '').trim())
  if (!Number.isFinite(rate) || !(rate > 0) || rate >= 1e9) return { ok: false, reason: 'rate' }
  const next = { ...custom }
  delete next[customRateKey(to, from)]
  const key = customRateKey(from, to)
  if (!(key in next) && Object.keys(next).length >= MAX_CUSTOM_RATES) return { ok: false, reason: 'limit' }
  next[key] = parseFloat(rate.toPrecision(8))
  return { ok: true, customRates: next }
}

export const removeCustomRate = (custom: CustomRates, key: string) => {
  const next = { ...custom }
  delete next[key]
  return next
}
