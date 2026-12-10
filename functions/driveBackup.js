// 雲端備份到使用者自己的 Google Drive 隱藏資料夾（appDataFolder，scope = drive.appdata）。
// 流程：前端用 GIS 授權碼流程（initCodeClient）拿 code → connectDrive 換成 refresh token 存在 driveBackups/{uid}
// （客戶端禁讀寫）→ 排程每天用 refresh token 取得 access token，把各帳本的「設定檔」寫進 appDataFolder。
// functions 不能 import src/，設定檔格式在這裡重述一份，與 src/features/cloudBackup/settingsBackup.js 一致（有對照測試）。
// 所有對外的 fetch 與 Firestore 都由呼叫端注入，方便測試。

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
export const SETTINGS_FORMAT = 'catsplit-settings-backup'
export const SETTINGS_VERSION = 1
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const FILES_URL = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files'

export class DriveError extends Error {
  constructor(code, status = 500) { super(code); this.code = code; this.status = status }
}

const form = (o) => new URLSearchParams(o)

// 用 GIS 彈窗模式拿到的授權碼換 token。彈窗模式的 redirect_uri 官方文件只說「預設為呼叫頁面的來源」，
// 伺服器端換 token 慣用 'postmessage'；這個值尚未實測，可由 redirectUri 參數覆寫
export const exchangeCode = async ({ code, clientId, clientSecret, redirectUri = 'postmessage', fetchFn = fetch }) => {
  const res = await fetchFn(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }) })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    // Google 回的 error 欄位：invalid_grant（code 過期或用過）、redirect_uri_mismatch、invalid_client（用戶端 ID 或密鑰不對）
    const map = { invalid_grant: 'code_invalid', redirect_uri_mismatch: 'redirect_uri_mismatch', invalid_client: 'invalid_client' }
    throw new DriveError(map[body.error] ?? 'exchange_failed', 400)
  }
  if (!body.refresh_token) throw new DriveError('no_refresh_token', 400) // 使用者先前已授權過且沒帶 prompt=consent 時會發生
  if (!String(body.scope ?? '').split(' ').includes(DRIVE_SCOPE)) throw new DriveError('scope_missing', 400)
  return { refreshToken: body.refresh_token }
}

// refresh token → access token。被撤銷或過期（invalid_grant）丟 DriveError('revoked')
export const refreshAccessToken = async ({ refreshToken, clientId, clientSecret, fetchFn = fetch }) => {
  const res = await fetchFn(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret, grant_type: 'refresh_token' }) })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new DriveError(body.error === 'invalid_grant' ? 'revoked' : 'refresh_failed', res.status === 400 ? 400 : 502)
  return body.access_token
}

export const revokeToken = async (token, fetchFn = fetch) => {
  try { await fetchFn(REVOKE_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form({ token }) }) } catch { /* 撤銷失敗不擋斷開：本地憑證仍會刪除 */ }
}

const ms = (v) => (typeof v?.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : null)
const pick = (obj, fields) => Object.fromEntries(fields.filter((k) => obj[k] !== undefined && obj[k] !== null).map((k) => [k, obj[k]]))
const LEDGER_FIELDS = ['name', 'baseCurrency', 'icon', 'color', 'monthStartDay', 'weekStartDay', 'yearStartMonth', 'monthBudget', 'yearBudget', 'holidayAdjust']
const ACCOUNT_FIELDS = ['name', 'type', 'currency', 'initialBalance', 'archived']
const TRIP_FIELDS = ['name', 'currency', 'homeCurrency', 'budget', 'countInStats', 'statsMode', 'groupId']
const CATEGORY_FIELDS = ['kind', 'key', 'name', 'order', 'budget']
const RULE_FIELDS = ['kind', 'name', 'accountId', 'toAccountId', 'amount', 'category', 'note', 'frequency', 'startDate', 'endDate', 'dayOfMonth', 'rate', 'enabled', 'generatedThrough']
const withMeta = (d, fields) => ({ id: d.id, ...pick(d, fields), createdAt: ms(d.createdAt) })

// 與 src 的 buildSettingsBackup 同格式。輸入是 [{ id, ...data }]
export const buildSettingsFile = ({ ledger, accounts, categories, recurring, trips, now }) => ({
  format: SETTINGS_FORMAT,
  version: SETTINGS_VERSION,
  sourceVersion: 1,
  exportedAt: now,
  ledger: withMeta(ledger, LEDGER_FIELDS),
  accounts: accounts.filter((a) => a.kind !== 'group').map((a) => withMeta(a, ACCOUNT_FIELDS)),
  categories: categories.map((c) => ({ id: c.id, ...pick(c, CATEGORY_FIELDS) })),
  recurring: recurring.map((r) => withMeta(r, RULE_FIELDS)),
  trips: trips.map((t) => ({ ...withMeta(t, TRIP_FIELDS), ...(ms(t.deletedAt) != null && { deletedAt: ms(t.deletedAt) }) })),
})

const readAll = async (db, path) => (await db.collection(path).get()).docs.map((d) => ({ id: d.id, ...d.data() }))

// 讀一個使用者所有帳本，回傳 [{ ledgerId, file }]
export const collectSettingsFiles = async (db, uid, now) => {
  const ledgers = await readAll(db, `users/${uid}/ledgers`)
  const out = []
  for (const ledger of ledgers) {
    const base = `users/${uid}/ledgers/${ledger.id}`
    const [accounts, categories, recurring, trips] = await Promise.all(['accounts', 'categories', 'recurring', 'trips'].map((c) => readAll(db, `${base}/${c}`)))
    out.push({ ledgerId: ledger.id, file: buildSettingsFile({ ledger, accounts, categories, recurring, trips, now }) })
  }
  return out
}

const auth = (t) => ({ Authorization: `Bearer ${t}` })

// 在 appDataFolder 以檔名找檔案，回傳 id 或 null
const findFile = async (accessToken, name, fetchFn) => {
  const q = encodeURIComponent(`name = '${name.replace(/'/g, "\\'")}' and trashed = false`)
  const res = await fetchFn(`${FILES_URL}?spaces=appDataFolder&q=${q}&fields=files(id)`, { headers: auth(accessToken) })
  if (!res.ok) throw new DriveError(res.status === 401 || res.status === 403 ? 'drive_denied' : 'drive_failed', 502)
  return (await res.json()).files?.[0]?.id ?? null
}

// 建立或覆蓋 appDataFolder 裡的 JSON 檔（同名只留一份）
export const putAppDataFile = async ({ accessToken, name, json, fetchFn = fetch }) => {
  const id = await findFile(accessToken, name, fetchFn)
  const content = JSON.stringify(json)
  const meta = id ? { name } : { name, parents: ['appDataFolder'] }
  const boundary = 'catsplit_boundary'
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`
  const url = id ? `${UPLOAD_URL}/${id}?uploadType=multipart` : `${UPLOAD_URL}?uploadType=multipart`
  const res = await fetchFn(url, { method: id ? 'PATCH' : 'POST', headers: { ...auth(accessToken), 'Content-Type': `multipart/related; boundary=${boundary}` }, body })
  if (!res.ok) throw new DriveError(res.status === 401 || res.status === 403 ? 'drive_denied' : 'drive_failed', 502)
}

// 讀回設定檔（還原用）。回傳 [{ name, json }]
export const readSettingsFiles = async ({ accessToken, fetchFn = fetch }) => {
  const q = encodeURIComponent(`name contains 'settings-' and trashed = false`)
  const res = await fetchFn(`${FILES_URL}?spaces=appDataFolder&q=${q}&fields=files(id,name)`, { headers: auth(accessToken) })
  if (!res.ok) throw new DriveError('drive_failed', 502)
  const out = []
  for (const f of (await res.json()).files ?? []) {
    const r = await fetchFn(`${FILES_URL}/${f.id}?alt=media`, { headers: auth(accessToken) })
    if (r.ok) out.push({ name: f.name, json: await r.json() })
  }
  return out
}

export const settingsFileName = (ledgerId) => `settings-${ledgerId}.json`

// 備份一個使用者：回傳 { count }。失敗會丟 DriveError；revoked 時呼叫端要把狀態標成需要重新授權
export const runUserBackup = async ({ db, uid, refreshToken, clientId, clientSecret, fetchFn = fetch, now = Date.now() }) => {
  const accessToken = await refreshAccessToken({ refreshToken, clientId, clientSecret, fetchFn })
  const files = await collectSettingsFiles(db, uid, now)
  for (const { ledgerId, file } of files) await putAppDataFile({ accessToken, name: settingsFileName(ledgerId), json: file, fetchFn })
  return { count: files.length }
}

// 全部使用者的排程：逐一備份，單一使用者失敗不影響其他人。state 文件欄位：refreshToken、enabled、lastBackupAt、lastError
export const runAllBackups = async ({ db, clientId, clientSecret, fetchFn = fetch, now = Date.now(), log = console }) => {
  const snap = await db.collection('driveBackups').where('enabled', '==', true).get()
  const stats = { ok: 0, failed: 0, revoked: 0 }
  for (const d of snap.docs) {
    const { refreshToken } = d.data()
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
export const deleteDriveBackupOf = async (db, uid, fetchFn = fetch) => {
  const ref = db.doc(`driveBackups/${uid}`)
  const snap = await ref.get()
  if (snap.exists && snap.data().refreshToken) await revokeToken(snap.data().refreshToken, fetchFn)
  await ref.delete()
}
