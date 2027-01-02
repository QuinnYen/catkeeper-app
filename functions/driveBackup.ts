// 雲端備份到使用者自己的 Google Drive 隱藏資料夾（appDataFolder，scope = drive.appdata）。
// 流程：前端用 GIS 授權碼流程（initCodeClient）拿 code → connectDrive 換成 refresh token 存在 driveBackups/{uid}
// （客戶端禁讀寫）→ 排程每天用 refresh token 取得 access token，把各帳本的「設定檔」寫進 appDataFolder。
// functions 不能 import src/，設定檔格式在這裡重述一份，與 src/features/cloudBackup/settingsBackup.ts 一致（有對照測試）。
// 所有對外的 fetch 與 Firestore 都由呼叫端注入，方便測試。
// ★維護者內部資訊（不對使用者顯示）：帳目也有備份，可還原。
//   每週一次（driveTxBackupWeekly）把每個帳本的帳目存成與匯出相同格式的 CSV（transactions-<帳本id>-<YYYYMMDD>.csv，保留最近 4 份）。
//   畫面上刻意不提；還原入口被 src/features/cloudBackup/RestoreDialog.jsx 的 SHOW_TX_RESTORE（預設 false）關著。
//   開啟與還原步驟見 私有文件（project-notes）。

import { Buffer } from 'node:buffer'
import type { Firestore } from 'firebase-admin/firestore'

type Fetch = typeof fetch
// Firestore 文件（帶 id）。備份只挑部分欄位，其餘欄位以 unknown 保留
interface Doc {
  id: string
  name?: string
  kind?: string
  key?: string
  type?: unknown
  currency?: string
  homeCurrency?: unknown
  baseCurrency?: unknown
  date?: string
  accountId?: string
  tripId?: string
  category?: string
  title?: string
  note?: string
  createdAt?: unknown
  deletedAt?: unknown
  source?: { type?: unknown; detached?: unknown }
  [field: string]: unknown
}
interface Log { error?: (...args: unknown[]) => void }

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
export const SETTINGS_FORMAT = 'catsplit-settings-backup'
export const SETTINGS_VERSION = 2
const SETTINGS_MAX_BYTES = 2 * 1024 * 1024 // 與 src 的 SETTINGS_LIMITS.bytes 一致：還原端超過會拒絕
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const FILES_URL = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files'

export class DriveError extends Error {
  code: string
  status: number
  constructor(code: string, status = 500) { super(code); this.code = code; this.status = status }
}

interface TokenBody { error?: string; refresh_token?: string; scope?: string; access_token?: string }
const form = (o: Record<string, string>) => new URLSearchParams(o)

// 用 GIS 彈窗模式拿到的授權碼換 token。彈窗模式的 redirect_uri 官方文件只說「預設為呼叫頁面的來源」，
// 伺服器端換 token 慣用 'postmessage'；這個值尚未實測，可由 redirectUri 參數覆寫
export const exchangeCode = async ({ code, clientId, clientSecret, redirectUri = 'postmessage', fetchFn = fetch }: { code: string; clientId: string; clientSecret: string; redirectUri?: string; fetchFn?: Fetch }) => {
  const res = await fetchFn(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }) })
  const body = (await res.json().catch(() => ({}))) as TokenBody
  if (!res.ok) {
    // Google 回的 error 欄位：invalid_grant（code 過期或用過）、redirect_uri_mismatch、invalid_client（用戶端 ID 或密鑰不對）
    const map: Record<string, string> = { invalid_grant: 'code_invalid', redirect_uri_mismatch: 'redirect_uri_mismatch', invalid_client: 'invalid_client' }
    throw new DriveError(map[body.error ?? ''] ?? 'exchange_failed', 400)
  }
  if (!body.refresh_token) throw new DriveError('no_refresh_token', 400) // 使用者先前已授權過且沒帶 prompt=consent 時會發生
  if (!String(body.scope ?? '').split(' ').includes(DRIVE_SCOPE)) throw new DriveError('scope_missing', 400)
  return { refreshToken: body.refresh_token }
}

// refresh token → access token。被撤銷或過期（invalid_grant）丟 DriveError('revoked')
export const refreshAccessToken = async ({ refreshToken, clientId, clientSecret, fetchFn = fetch }: { refreshToken: string; clientId: string; clientSecret: string; fetchFn?: Fetch }): Promise<string> => {
  const res = await fetchFn(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret, grant_type: 'refresh_token' }) })
  const body = (await res.json().catch(() => ({}))) as TokenBody
  if (!res.ok) throw new DriveError(body.error === 'invalid_grant' ? 'revoked' : 'refresh_failed', res.status === 400 ? 400 : 502)
  return body.access_token as string
}

export const revokeToken = async (token: string, fetchFn: Fetch = fetch) => {
  try { await fetchFn(REVOKE_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ token }) }) } catch { /* 撤銷失敗不擋斷開：本地憑證仍會刪除 */ }
}

const ms = (v: unknown): number | null => (typeof (v as { toMillis?: unknown } | null)?.toMillis === 'function' ? (v as { toMillis: () => number }).toMillis() : typeof v === 'number' ? v : null)
const pick = (obj: Doc, fields: string[]) => Object.fromEntries(fields.filter((k) => obj[k] !== undefined && obj[k] !== null).map((k) => [k, obj[k]]))
const LEDGER_FIELDS = ['name', 'baseCurrency', 'icon', 'color', 'monthStartDay', 'weekStartDay', 'yearStartMonth', 'monthBudget', 'yearBudget', 'holidayAdjust']
const ACCOUNT_FIELDS = ['name', 'type', 'currency', 'initialBalance', 'archived', 'icon', 'order', 'note', 'excluded']
const TRIP_FIELDS = ['name', 'currency', 'homeCurrency', 'budget', 'countInStats', 'statsMode', 'groupId']
const CATEGORY_FIELDS = ['kind', 'key', 'name', 'order', 'budget', 'icon']
const RULE_FIELDS = ['kind', 'name', 'accountId', 'toAccountId', 'amount', 'category', 'note', 'frequency', 'startDate', 'endDate', 'dayOfMonth', 'endCount', 'rate', 'enabled', 'generatedThrough']
const FX_FIELDS = ['decimals', 'defaultAmount', 'showSymbol', 'showCurrencyName', 'keepAmountOnSwitch', 'taxFreePercent', 'cardFeePercent', 'serviceFeePercent', 'addTaxPercent', 'tipPercent', 'showShortcuts', 'customShortcuts', 'customRates', 'rowsByBase']
const GOAL_FIELDS = ['title', 'targetAmount', 'currency', 'targetDate']
const ENTRY_FIELDS = ['type', 'amount', 'title', 'date']
const withMeta = (d: Doc, fields: string[]) => ({ id: d.id, ...pick(d, fields), createdAt: ms(d.createdAt) })

export interface UserSource { fx?: Record<string, unknown> | null; spendMethods: Doc[]; savingsGoals: (Doc & { entries: Doc[] })[] }

type Rec = Record<string, unknown>
interface UserFile { fx?: Rec; spendMethods: Rec[]; savingsGoals: (Rec & { id: string; entries: Rec[] })[]; entriesOmitted?: boolean }

// 與 src 的 buildUserBackup 同格式
export const buildUserBackup = ({ fx, spendMethods, savingsGoals }: UserSource): UserFile => ({
  ...(fx && Object.keys(pick(fx as Doc, FX_FIELDS)).length > 0 && { fx: pick(fx as Doc, FX_FIELDS) }),
  spendMethods: spendMethods.map((m) => ({ ...pick(m, ['name', 'type']), createdAt: ms(m.createdAt) })),
  savingsGoals: savingsGoals.map((g) => ({ id: g.id, ...pick(g, GOAL_FIELDS), createdAt: ms(g.createdAt), entries: g.entries.map((e) => ({ ...pick(e, ENTRY_FIELDS), createdAt: ms(e.createdAt) })) })),
})

// 與 src 的 buildSettingsBackup 同格式。輸入是 [{ id, ...data }]
export const buildSettingsFile = ({ ledger, accounts, categories, recurring, trips, user, now }: { ledger: Doc; accounts: Doc[]; categories: Doc[]; recurring: Doc[]; trips: Doc[]; user?: UserSource; now: number }) => ({
  format: SETTINGS_FORMAT,
  version: SETTINGS_VERSION,
  sourceVersion: 1,
  exportedAt: now,
  ledger: withMeta(ledger, LEDGER_FIELDS),
  accounts: accounts.filter((a) => a.kind !== 'group').map((a) => withMeta(a, ACCOUNT_FIELDS)),
  categories: categories.map((c) => ({ id: c.id, ...pick(c, CATEGORY_FIELDS) })),
  recurring: recurring.map((r) => withMeta(r, RULE_FIELDS)),
  trips: trips.map((t) => ({ ...withMeta(t, TRIP_FIELDS), ...(ms(t.deletedAt) != null && { deletedAt: ms(t.deletedAt) }) })),
  ...(user && { user: buildUserBackup(user) }),
})

// 整個檔案超過 2MB 時，存提款紀錄先不放（目標本身保留，並標記 entriesOmitted），讓設定仍能備份、也能還原
const fitSize = (file: ReturnType<typeof buildSettingsFile>) => {
  if (!file.user || Buffer.byteLength(JSON.stringify(file)) <= SETTINGS_MAX_BYTES) return file
  return { ...file, user: { ...file.user, entriesOmitted: true, savingsGoals: file.user.savingsGoals.map((g) => ({ ...g, entries: [] })) } }
}

const readAll = async (db: Firestore, path: string): Promise<Doc[]> => (await db.collection(path).get()).docs.map((d) => ({ id: d.id, ...d.data() }))

// 讀一個使用者所有帳本，回傳 [{ ledgerId, file }]
export const collectSettingsFiles = async (db: Firestore, uid: string, now: number) => {
  const ledgers = await readAll(db, `users/${uid}/ledgers`)
  const out: { ledgerId: string; file: ReturnType<typeof buildSettingsFile> }[] = []
  // 帳號層級資料只讀一次，每個帳本檔各放一份
  const fxSnap = await db.doc(`users/${uid}/settings/fx`).get()
  const goals = await readAll(db, `users/${uid}/savingsGoals`)
  const user: UserSource = {
    fx: fxSnap.exists ? (fxSnap.data() as Doc) : null,
    spendMethods: await readAll(db, `users/${uid}/spendMethods`),
    savingsGoals: await Promise.all(goals.map(async (g) => ({ ...g, entries: await readAll(db, `users/${uid}/savingsGoals/${g.id}/entries`) }))),
  }
  for (const ledger of ledgers) {
    const base = `users/${uid}/ledgers/${ledger.id}`
    const [accounts, categories, recurring, trips] = await Promise.all(['accounts', 'categories', 'recurring', 'trips'].map((c) => readAll(db, `${base}/${c}`)))
    out.push({ ledgerId: ledger.id, file: fitSize(buildSettingsFile({ ledger, accounts, categories, recurring, trips, user, now })) })
  }
  return out
}

const auth = (t: string) => ({ Authorization: `Bearer ${t}` })

// 在 appDataFolder 以檔名找檔案，回傳 id 或 null
const findFile = async (accessToken: string, name: string, fetchFn: Fetch): Promise<string | null> => {
  const q = encodeURIComponent(`name = '${name.replace(/'/g, "\\'")}' and trashed = false`)
  const res = await fetchFn(`${FILES_URL}?spaces=appDataFolder&q=${q}&fields=files(id)`, { headers: auth(accessToken) })
  if (!res.ok) throw new DriveError(res.status === 401 || res.status === 403 ? 'drive_denied' : 'drive_failed', 502)
  return ((await res.json()) as { files?: { id: string }[] }).files?.[0]?.id ?? null
}

const RESUMABLE_ABOVE = 4 * 1024 * 1024 // multipart 上傳官方建議 5MB 以內；超過改用 resumable

// 建立或覆蓋 appDataFolder 裡的檔案（同名只留一份）。json 或 text 擇一；超過 4MB 走 resumable 上傳
export const putAppDataFile = async ({ accessToken, name, json, text, mime = 'application/json', fetchFn = fetch }: { accessToken: string; name: string; json?: unknown; text?: string; mime?: string; fetchFn?: Fetch }) => {
  const id = await findFile(accessToken, name, fetchFn)
  const content = text ?? JSON.stringify(json)
  const meta: Record<string, unknown> = id ? { name } : { name, parents: ['appDataFolder'] }
  const denied = (res: Response) => new DriveError(res.status === 401 || res.status === 403 ? 'drive_denied' : 'drive_failed', 502)
  if (Buffer.byteLength(content) > RESUMABLE_ABOVE) {
    const start = await fetchFn(`${UPLOAD_URL}${id ? `/${id}` : ''}?uploadType=resumable`, { method: id ? 'PATCH' : 'POST', headers: { ...auth(accessToken), 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime }, body: JSON.stringify(meta) })
    const location = start.ok ? start.headers?.get?.('location') : null
    if (!location) throw denied(start)
    const put = await fetchFn(location, { method: 'PUT', headers: { 'Content-Type': mime }, body: content })
    if (!put.ok) throw denied(put)
    return
  }
  const boundary = 'catsplit_boundary'
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n${content}\r\n--${boundary}--`
  const url = id ? `${UPLOAD_URL}/${id}?uploadType=multipart` : `${UPLOAD_URL}?uploadType=multipart`
  const res = await fetchFn(url, { method: id ? 'PATCH' : 'POST', headers: { ...auth(accessToken), 'Content-Type': `multipart/related; boundary=${boundary}` }, body })
  if (!res.ok) throw denied(res)
}

// 列出 appDataFolder 裡檔名以 prefix 開頭的檔案：[{ id, name, size, modifiedTime }]，名稱由新到舊（檔名內含日期）
export const listAppDataFiles = async ({ accessToken, prefix, fetchFn = fetch }: { accessToken: string; prefix: string; fetchFn?: Fetch }): Promise<{ id: string; name: string; size?: string; modifiedTime?: string }[]> => {
  const q = encodeURIComponent(`name contains '${prefix.replace(/'/g, "\\'")}' and trashed = false`)
  const res = await fetchFn(`${FILES_URL}?spaces=appDataFolder&q=${q}&pageSize=200&fields=files(id,name,size,modifiedTime)`, { headers: auth(accessToken) })
  if (!res.ok) throw new DriveError(res.status === 401 || res.status === 403 ? 'drive_denied' : 'drive_failed', 502)
  return (((await res.json()) as { files?: { id: string; name: string; size?: string; modifiedTime?: string }[] }).files ?? []).filter((f) => f.name.startsWith(prefix)).sort((a, b) => (a.name < b.name ? 1 : -1))
}

// 讀回設定檔（還原用）。回傳 [{ name, json }]
export const readSettingsFiles = async ({ accessToken, fetchFn = fetch }: { accessToken: string; fetchFn?: Fetch }) => {
  const q = encodeURIComponent(`name contains 'settings-' and trashed = false`)
  const res = await fetchFn(`${FILES_URL}?spaces=appDataFolder&q=${q}&fields=files(id,name)`, { headers: auth(accessToken) })
  if (!res.ok) throw new DriveError('drive_failed', 502)
  const out: { name: string; json: unknown }[] = []
  for (const f of ((await res.json()) as { files?: { id: string; name: string }[] }).files ?? []) {
    const r = await fetchFn(`${FILES_URL}/${f.id}?alt=media`, { headers: auth(accessToken) })
    if (r.ok) out.push({ name: f.name, json: await r.json() })
  }
  return out
}

export const settingsFileName = (ledgerId: string) => `settings-${ledgerId}.json`

// 備份一個使用者：回傳 { count }。失敗會丟 DriveError；revoked 時呼叫端要把狀態標成需要重新授權
export const runUserBackup = async ({ db, uid, refreshToken, clientId, clientSecret, fetchFn = fetch, now = Date.now() }: { db: Firestore; uid: string; refreshToken: string; clientId: string; clientSecret: string; fetchFn?: Fetch; now?: number }) => {
  const accessToken = await refreshAccessToken({ refreshToken, clientId, clientSecret, fetchFn })
  const files = await collectSettingsFiles(db, uid, now)
  for (const { ledgerId, file } of files) await putAppDataFile({ accessToken, name: settingsFileName(ledgerId), json: file, fetchFn })
  return { count: files.length }
}

// 全部使用者的排程：逐一備份，單一使用者失敗不影響其他人。state 文件欄位：refreshToken、enabled、lastBackupAt、lastError
export const runAllBackups = async ({ db, clientId, clientSecret, fetchFn = fetch, now = Date.now(), log = console }: { db: Firestore; clientId: string; clientSecret: string; fetchFn?: Fetch; now?: number; log?: Log }) => {
  const snap = await db.collection('driveBackups').where('enabled', '==', true).get()
  const stats = { ok: 0, failed: 0, revoked: 0 }
  for (const d of snap.docs) {
    const { refreshToken } = d.data() as { refreshToken: string }
    try {
      await runUserBackup({ db, uid: d.id, refreshToken, clientId, clientSecret, fetchFn, now })
      await d.ref.update({ lastBackupAt: now, lastError: null })
      stats.ok++
    } catch (e) {
      const code = e instanceof DriveError ? e.code : 'internal'
      if (code === 'revoked') { stats.revoked++; await d.ref.update({ enabled: false, lastError: 'revoked' }) } else { stats.failed++; await d.ref.update({ lastError: code }) }
      log.error?.('driveBackup failed', d.id, code)
    }
  }
  return stats
}

// 刪帳號／斷開連結：撤銷 token 並刪除憑證文件
export const deleteDriveBackupOf = async (db: Firestore, uid: string, fetchFn: Fetch = fetch) => {
  const ref = db.doc(`driveBackups/${uid}`)
  const snap = await ref.get()
  if (snap.exists && snap.data()!.refreshToken) await revokeToken(snap.data()!.refreshToken, fetchFn)
  await ref.delete()
}

// ---------- 帳目每週備份（CSV，與前端匯出同一格式，可原樣用匯入還原）----------
export const TX_KEEP = 4 // 每個帳本保留最近 4 份
export const TX_CAP = 50_000 // 單一帳本最多備份的筆數（最新的優先）；超過時只備份最新的並回報 tx_truncated
export const TX_INTERVAL_MS = 6 * 24 * 3600 * 1000 // 每個使用者至少相隔 6 天才再備份（排程每天跑，失敗或超時的人隔天自動補）
const TX_BUDGET_MS = 480_000 // 一次排程最多花的時間（函式上限 540 秒，留餘裕）

// 與 src/features/fx/tripCsv/export.ts 的 EXPORT_HEADERS 一致（有對照測試）
export const TX_HEADERS = ['date', 'type', 'categoryName', 'title', 'note', 'account', 'amount', 'currency', 'baseAmount', 'baseCurrency', 'accountAmount', 'accountCurrency', 'trip', 'tripCurrency', 'tripHomeCurrency', 'exchangeRate', 'accountRate', 'category', 'tripId', 'id']
const isSnapshotTx = (tx: Doc) => tx?.source?.type === 'group' && tx.source.detached !== true
const escapeCell = (v: unknown) => {
  const s = String(v)
  return `"${(typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`
}

// 帳目 → CSV（含 BOM）。標準類別沒有顯示名稱，categoryName 寫 key（匯入以 key 為準）；自訂類別寫名稱
export const buildTransactionsCsv = ({ ledger, accounts, categories, trips, transactions }: { ledger: Doc; accounts: Doc[]; categories: Doc[]; trips: Doc[]; transactions: Doc[] }) => {
  const createdMs = (tx: Doc) => ms(tx.createdAt) ?? 0
  const list = transactions
    .filter((tx) => (tx.type === 'expense' || tx.type === 'income') && !isSnapshotTx(tx))
    .sort((a, b) => (a.date === b.date ? createdMs(a) - createdMs(b) : (a.date ?? '') < (b.date ?? '') ? -1 : 1))
  const accById = new Map(accounts.map((a) => [a.id, a]))
  const tripById = new Map(trips.map((t) => [t.id, t]))
  const catName = new Map(categories.filter((c) => c.name).map((c) => [`${c.kind}:${c.key}`, c.name]))
  const validCode = (v: unknown): v is string => typeof v === 'string' && v.length === 3
  const rows = list.map((tx) => {
    const a = accById.get(tx.accountId ?? '')
    const tr = tx.tripId ? tripById.get(tx.tripId) : null
    const cells: Record<string, unknown> = {
      date: tx.date, type: tx.type, categoryName: catName.get(`${tx.type}:${tx.category}`) ?? tx.category ?? '', title: tx.title ?? '', note: tx.note ?? '',
      account: a?.name ?? tx.accountId ?? '', amount: tx.amount, currency: tx.currency, baseAmount: tx.baseAmount ?? '', baseCurrency: ledger.baseCurrency,
      accountAmount: tx.accountAmount ?? '', accountCurrency: a?.currency ?? '', trip: tr?.name ?? '', tripCurrency: tr?.currency ?? '', tripHomeCurrency: tr ? (validCode(tr.homeCurrency) ? tr.homeCurrency : ledger.baseCurrency) : '',
      exchangeRate: tx.exchangeRate ?? '', accountRate: tx.accountRate ?? '', category: tx.category ?? '', tripId: tx.tripId ?? '', id: tx.id,
    }
    return TX_HEADERS.map((h) => cells[h])
  })
  return { csv: String.fromCharCode(0xFEFF) + [TX_HEADERS, ...rows].map((r) => r.map(escapeCell).join(',')).join('\n'), count: list.length }
}

const dateStamp = (now: number) => new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '') // 台北日期
export const txFileName = (ledgerId: string, now: number) => `transactions-${ledgerId}-${dateStamp(now)}.csv`
export const TX_FILE_RE = /^transactions-([A-Za-z0-9_-]{1,40})-(\d{8})\.csv$/

// 備份一個使用者所有帳本的帳目；每個帳本獨立，一個失敗不影響其他（回傳 errors 讓呼叫端記錄）
export const runUserTxBackup = async ({ db, uid, refreshToken, clientId, clientSecret, fetchFn = fetch, now = Date.now(), cap = TX_CAP, keep = TX_KEEP }: { db: Firestore; uid: string; refreshToken: string; clientId: string; clientSecret: string; fetchFn?: Fetch; now?: number; cap?: number; keep?: number }) => {
  const accessToken = await refreshAccessToken({ refreshToken, clientId, clientSecret, fetchFn })
  const ledgers = await readAll(db, `users/${uid}/ledgers`)
  const result = { count: 0, errors: [] as string[], truncated: false }
  for (const ledger of ledgers) {
    try {
      const base = `users/${uid}/ledgers/${ledger.id}`
      const [accounts, categories, trips] = await Promise.all(['accounts', 'categories', 'trips'].map((c) => readAll(db, `${base}/${c}`)))
      // 最新的優先，最多 cap+1 筆用來判斷是否超過
      const snap = await db.collection(`${base}/transactions`).orderBy('date', 'desc').limit(cap + 1).get()
      const truncated = snap.docs.length > cap
      const transactions = snap.docs.slice(0, cap).map((d) => ({ id: d.id, ...d.data() }))
      const { csv } = buildTransactionsCsv({ ledger, accounts, categories, trips, transactions })
      await putAppDataFile({ accessToken, name: txFileName(ledger.id, now), text: csv, mime: 'text/csv', fetchFn })
      const files = (await listAppDataFiles({ accessToken, prefix: `transactions-${ledger.id}-`, fetchFn })).filter((f) => TX_FILE_RE.test(f.name))
      for (const old of files.slice(keep)) await fetchFn(`${FILES_URL}/${old.id}`, { method: 'DELETE', headers: auth(accessToken) })
      result.count++
      if (truncated) result.truncated = true
    } catch (e) {
      if (e instanceof DriveError && (e.code === 'revoked' || e.code === 'drive_denied')) throw e
      result.errors.push(`${ledger.id}:${e instanceof DriveError ? e.code : 'internal'}`)
    }
  }
  return result
}

// 排程：每天跑，但每個人至少相隔 TX_INTERVAL_MS 才備份；到期最久的先做，用完時間預算就停（沒做到的隔天接著做）
export const runAllTxBackups = async ({ db, clientId, clientSecret, fetchFn = fetch, now = Date.now(), nowFn = Date.now, budgetMs = TX_BUDGET_MS, log = console }: { db: Firestore; clientId: string; clientSecret: string; fetchFn?: Fetch; now?: number; nowFn?: () => number; budgetMs?: number; log?: Log }) => {
  const snap = await db.collection('driveBackups').where('enabled', '==', true).get()
  const due = snap.docs.filter((d) => !d.data().lastTxBackupAt || now - d.data().lastTxBackupAt >= TX_INTERVAL_MS)
    .sort((a, b) => (a.data().lastTxBackupAt ?? 0) - (b.data().lastTxBackupAt ?? 0))
  const stats = { ok: 0, failed: 0, revoked: 0, deferred: 0 }
  const started = nowFn()
  for (const [i, d] of due.entries()) {
    if (nowFn() - started > budgetMs) { stats.deferred = due.length - i; break }
    try {
      const r = await runUserTxBackup({ db, uid: d.id, refreshToken: d.data().refreshToken as string, clientId, clientSecret, fetchFn, now })
      const lastTxError = r.errors.length ? r.errors.join(',') : r.truncated ? 'tx_truncated' : null
      await d.ref.update({ lastTxBackupAt: now, lastTxError })
      stats.ok++
    } catch (e) {
      const code = e instanceof DriveError ? e.code : 'internal'
      if (code === 'revoked') { stats.revoked++; await d.ref.update({ enabled: false, lastError: 'revoked' }) } else { stats.failed++; await d.ref.update({ lastTxError: code }) }
      log.error?.('driveTxBackup failed', d.id, code)
    }
  }
  return stats
}

// 還原用：列出帳目備份檔（不含內容）與讀一份的內容
export const listTxBackups = async ({ accessToken, fetchFn = fetch }: { accessToken: string; fetchFn?: Fetch }) =>
  (await listAppDataFiles({ accessToken, prefix: 'transactions-', fetchFn })).filter((f) => TX_FILE_RE.test(f.name)).map((f) => ({ name: f.name, size: Number(f.size ?? 0), modifiedTime: f.modifiedTime }))

export const readTxBackup = async ({ accessToken, name, fetchFn = fetch }: { accessToken: string; name: string; fetchFn?: Fetch }) => {
  if (!TX_FILE_RE.test(name)) throw new DriveError('invalid_name', 400)
  const f = (await listAppDataFiles({ accessToken, prefix: name, fetchFn })).find((x) => x.name === name)
  if (!f) throw new DriveError('file_not_found', 404)
  const r = await fetchFn(`${FILES_URL}/${f.id}?alt=media`, { headers: auth(accessToken) })
  if (!r.ok) throw new DriveError('drive_failed', 502)
  return { name, csv: await r.text() }
}
