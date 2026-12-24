import test from 'node:test'
import assert from 'node:assert/strict'
import { deleteDriveBackupOf, exchangeCode, refreshAccessToken, putAppDataFile, buildSettingsFile, collectSettingsFiles, runAllBackups, DRIVE_SCOPE, DriveError } from './driveBackup.ts'
import { buildTransactionsCsv, TX_HEADERS, runUserTxBackup, runAllTxBackups, txFileName, listTxBackups, readTxBackup } from './driveBackup.ts'
import { EXPORT_HEADERS } from '../src/features/fx/tripCsv/export.ts'
import { parseImportCsv } from '../src/features/fx/tripCsv/parse.ts'
import { buildSettingsBackup } from '../src/features/cloudBackup/settingsBackup.ts'
import { asFetch, asDb, type Doc } from './test-utils/mocks.ts'

type Init = { method?: string; body?: unknown; headers?: Record<string, string> }

const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body })

test('exchangeCode：成功、缺 refresh token、缺 scope、invalid_grant', async () => {
  let sent = ''
  const ok = async (_url: string, init: Init) => { sent = String(init.body); return json({ refresh_token: 'rt', scope: `openid ${DRIVE_SCOPE}` }) }
  assert.deepEqual(await exchangeCode({ code: 'c', clientId: 'i', clientSecret: 's', fetchFn: asFetch(ok) }), { refreshToken: 'rt' })
  assert.match(sent, /redirect_uri=postmessage/)
  await assert.rejects(exchangeCode({ code: 'c', clientId: 'i', clientSecret: 's', fetchFn: asFetch(async () => json({ scope: DRIVE_SCOPE })) }), { code: 'no_refresh_token' })
  await assert.rejects(exchangeCode({ code: 'c', clientId: 'i', clientSecret: 's', fetchFn: asFetch(async () => json({ refresh_token: 'x', scope: 'openid' })) }), { code: 'scope_missing' })
  await assert.rejects(exchangeCode({ code: 'c', clientId: 'i', clientSecret: 's', fetchFn: asFetch(async () => json({ error: 'invalid_grant' }, 400)) }), { code: 'code_invalid' })
})

test('exchangeCode：Google 的錯誤原因會分開回報', async () => {
  for (const [err, code] of [['redirect_uri_mismatch', 'redirect_uri_mismatch'], ['invalid_client', 'invalid_client'], ['weird', 'exchange_failed']]) {
    await assert.rejects(exchangeCode({ code: 'c', clientId: 'i', clientSecret: 's', fetchFn: asFetch(async () => json({ error: err }, 400)) }), { code })
  }
})

test('refreshAccessToken：invalid_grant 視為撤銷', async () => {
  assert.equal(await refreshAccessToken({ refreshToken: 'r', clientId: 'i', clientSecret: 's', fetchFn: asFetch(async () => json({ access_token: 'at' })) }), 'at')
  await assert.rejects(refreshAccessToken({ refreshToken: 'r', clientId: 'i', clientSecret: 's', fetchFn: asFetch(async () => json({ error: 'invalid_grant' }, 400)) }), { code: 'revoked' })
})

test('putAppDataFile：沒有舊檔就建立（帶 parents），有就覆蓋', async () => {
  const calls: { url: string; method: string; body?: unknown }[] = []
  const mk = (existing: boolean) => asFetch(async (url, init: Init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', body: init.body })
    return url.includes('upload') ? json({}) : json({ files: existing ? [{ id: 'F1' }] : [] })
  })
  await putAppDataFile({ accessToken: 't', name: 'settings-a.json', json: { a: 1 }, fetchFn: mk(false) })
  assert.equal(calls[1].method, 'POST')
  assert.match(String(calls[1].body), /appDataFolder/)
  calls.length = 0
  await putAppDataFile({ accessToken: 't', name: 'settings-a.json', json: { a: 1 }, fetchFn: mk(true) })
  assert.equal(calls[1].method, 'PATCH')
  assert.match(calls[1].url, /F1\?uploadType/)
  assert.doesNotMatch(String(calls[1].body), /parents/)
})

test('functions 的設定檔格式與前端 buildSettingsBackup 一致', () => {
  const ts = (n: number) => ({ toMillis: () => n })
  const ledger = { id: 'L', name: 'x', baseCurrency: 'TWD', createdAt: ts(1) }
  const accounts = [{ id: 'a', name: '現金', type: 'cash', currency: 'TWD', initialBalance: 5, balance: 77, kind: 'normal', createdAt: ts(2) }, { id: 'g', kind: 'group', name: 'g', currency: 'TWD' }]
  const categories = [{ id: 'expense_food', kind: 'expense', key: 'food', order: 0 }]
  const recurring = [{ id: 'r', kind: 'expense', name: 'n', accountId: 'a', amount: 1, frequency: 'monthly', startDate: '2026-01-01', createdAt: ts(3) }]
  const trips = [{ id: 't', name: 'T', currency: 'JPY', createdAt: ts(4), deletedAt: ts(9) }]
  const a = buildSettingsFile({ ledger, accounts, categories, recurring, trips, now: 10 })
  const b = buildSettingsBackup({ ledger, accounts, categories, recurring, trips, now: 10 } as never)
  assert.deepEqual(a, JSON.parse(JSON.stringify(b)))
})

test('functions 的帳號層級資料格式與前端一致，超過 2MB 時略過存提款紀錄', () => {
  const ts = (n: number) => ({ toMillis: () => n })
  const ledger = { id: 'L', name: 'x', baseCurrency: 'TWD', createdAt: ts(1) }
  const user = {
    fx: { decimals: 2, rowsByBase: { TWD: ['JPY'] }, rows: ['TWD'], junk: 1 },
    spendMethods: [{ id: 'm', name: '玉山卡', type: 'credit', createdAt: ts(2) }],
    savingsGoals: [{ id: 'g', title: '旅費', targetAmount: 100, currency: 'TWD', createdAt: ts(3), savedAmount: 5, entries: [{ id: 'e', type: 'save', amount: 5, title: '', date: '2026-01-01', createdAt: ts(4) }] }],
  }
  const base = { ledger, accounts: [], categories: [], recurring: [], trips: [], now: 10 }
  const a = buildSettingsFile({ ...base, user })
  const b = buildSettingsBackup({ ...base, user } as never)
  assert.deepEqual(a, JSON.parse(JSON.stringify(b)))
  assert.deepEqual(a.user?.fx, { decimals: 2, rowsByBase: { TWD: ['JPY'] } })
  assert.equal(a.version, 2)
})

test('runAllBackups：一人撤銷不影響其他人，並標記狀態', async () => {
  const updates: Record<string, Doc> = {}
  const docs = [['u1', 'good'], ['u2', 'bad']].map(([id, rt]) => ({ id, data: () => ({ refreshToken: rt }), ref: { update: async (v: Doc) => { updates[id] = v } } }))
  const colls: Record<string, string[]> = { 'users/u1/ledgers': [], 'users/u2/ledgers': [] }
  const db = asDb({ doc: () => ({ get: async () => ({ exists: false }) }), collection: (p: string) => (p === 'driveBackups' ? { where: () => ({ get: async () => ({ docs }) }) } : { get: async () => ({ docs: (colls[p] ?? []).map((x) => ({ id: x, data: () => ({}) })) }) }) })
  const fetchFn = asFetch(async (_url, init) => (String(init.body).includes('bad') ? json({ error: 'invalid_grant' }, 400) : json({ access_token: 'at' })))
  const stats = await runAllBackups({ db, clientId: 'i', clientSecret: 's', fetchFn, now: 5, log: {} })
  assert.deepEqual(stats, { ok: 1, failed: 0, revoked: 1 })
  assert.equal(updates.u1.lastBackupAt, 5)
  assert.deepEqual(updates.u2, { enabled: false, lastError: 'revoked' })
  assert.ok(new DriveError('x') instanceof Error)
})

test('deleteDriveBackupOf：撤銷失敗仍會刪文件；沒有文件也不出錯', async () => {
  let deleted = 0
  const mk = (exists: boolean) => asDb({ doc: () => ({ get: async () => ({ exists, data: () => ({ refreshToken: 'rt' }) }), delete: async () => { deleted++ } }) })
  await deleteDriveBackupOf(mk(true), 'u1', asFetch(async () => { throw new Error('network') }))
  assert.equal(deleted, 1)
  let revoked = 0
  await deleteDriveBackupOf(mk(false), 'u1', asFetch(async () => { revoked++ }))
  assert.equal(revoked, 0)
  assert.equal(deleted, 2)
})

const ledgerX = { id: 'L1', name: 'x', baseCurrency: 'TWD' }
const txs = [
  { id: 't2', type: 'expense', date: '2026-02-02', amount: 100, currency: 'JPY', exchangeRate: 0.2, baseAmount: 20, accountId: 'a1', category: 'food', title: '=SUM(1)', source: { type: 'manual' }, tripId: 'tr1' },
  { id: 't1', type: 'income', date: '2026-01-01', amount: 50, currency: 'TWD', exchangeRate: 1, baseAmount: 50, accountId: 'a1', category: 'c_x', source: { type: 'manual' } },
  { id: 'tt', type: 'transfer', date: '2026-01-05', amount: 1, currency: 'TWD', accountId: 'a1', toAccountId: 'a2', toAmount: 1, source: {} },
  { id: 'snap', type: 'expense', date: '2026-01-06', amount: 1, currency: 'TWD', accountId: 'a1', source: { type: 'group', detached: false } },
]
const ctx = { ledger: ledgerX, accounts: [{ id: 'a1', name: '現金', currency: 'TWD' }], categories: [{ kind: 'income', key: 'c_x', name: '兼職' }], trips: [{ id: 'tr1', name: '日本', currency: 'JPY' }], transactions: txs }

test('帳目備份 CSV：表頭與前端匯出一致，只含支出收入，可被匯入解析器原樣讀回', () => {
  assert.deepEqual(TX_HEADERS, EXPORT_HEADERS)
  const { csv, count } = buildTransactionsCsv(ctx as never)
  assert.equal(count, 2)
  const parsed = parseImportCsv(csv)
  assert.deepEqual(parsed.errors, [])
  assert.equal(parsed.records.length, 2)
  assert.deepEqual(parsed.records.map((r) => r.date), ['2026-01-01', '2026-02-02']) // 依日期排序
  assert.match(csv, /兼職/) // 自訂類別寫名稱
  assert.match(csv, /"'=SUM\(1\)"/) // 公式開頭加單引號防注入
})

const fakeDb = ({ ledgers = [{ id: 'L1', baseCurrency: 'TWD', name: 'x' }], tx = txs as Doc[], docs = [] as unknown[] } = {}) => asDb({
  collection: (p: string) => {
    if (p === 'driveBackups') return { where: () => ({ get: async () => ({ docs }) }) }
    if (p.endsWith('/transactions')) return { orderBy: () => ({ limit: (n: number) => ({ get: async () => ({ docs: tx.slice(0, n).map((x) => ({ id: x.id, data: () => x })) }) }) }) }
    return { get: async () => ({ docs: (p.endsWith('/ledgers') ? ledgers : p.endsWith('/accounts') ? ctx.accounts : []).map((x) => ({ id: x.id, data: () => x })) }) }
  },
})

test('runUserTxBackup：上傳 CSV、只保留最近 4 份、超過上限標記截斷', async () => {
  const calls: { url: string; method: string }[] = []
  const old = ['20260101', '20260108', '20260115', '20260122', '20260129'].map((d, i) => ({ id: `F${i}`, name: `transactions-L1-${d}.csv` }))
  const fetchFn = asFetch(async (url, init: Init = {}) => {
    calls.push({ url, method: init.method ?? 'GET' })
    if (url.startsWith('https://oauth2')) return json({ access_token: 'at' })
    if (url.includes('upload')) return json({})
    if (init.method === 'DELETE') return json({})
    if (url.includes('name%20contains')) return json({ files: old })
    return json({ files: [] })
  })
  const r = await runUserTxBackup({ db: fakeDb(), uid: 'u', refreshToken: 'r', clientId: 'i', clientSecret: 's', fetchFn, now: Date.UTC(2026, 1, 3), cap: 3 })
  assert.deepEqual([r.count, r.truncated, r.errors], [1, true, []])
  assert.equal(calls.filter((c) => c.method === 'DELETE').length, 1) // 5 份 → 刪最舊 1 份
  assert.equal(txFileName('L1', Date.UTC(2026, 1, 3)), 'transactions-L1-20260203.csv')
})

test('runAllTxBackups：未滿 6 天的跳過、時間預算用完就延後、失敗不影響其他人', async () => {
  const mk = (id: string, last: number) => ({ id, data: () => ({ refreshToken: id, lastTxBackupAt: last }), ref: { update: async (v: Doc) => { updates[id] = v } } })
  const updates: Record<string, Doc> = {}
  const now = 10 * 24 * 3600 * 1000
  const docs = [mk('recent', now - 1000), mk('bad', 0), mk('good', 5)]
  const fetchFn = asFetch(async (url, init: Init = {}) => {
    if (url.startsWith('https://oauth2')) return String(init.body).includes('bad') ? json({ error: 'invalid_grant' }, 400) : json({ access_token: 'at' })
    return json({ files: [] })
  })
  const stats = await runAllTxBackups({ db: fakeDb({ docs, ledgers: [] }), clientId: 'i', clientSecret: 's', fetchFn, now, log: {} })
  assert.deepEqual(stats, { ok: 1, failed: 0, revoked: 1, deferred: 0 })
  assert.equal(updates.recent, undefined)
  assert.equal(updates.good.lastTxBackupAt, now)
  assert.equal(updates.bad.enabled, false)
  // 預算 0：第一個之後全部延後
  let t = 0
  const s2 = await runAllTxBackups({ db: fakeDb({ docs: [mk('a', 0), mk('b', 0)], ledgers: [] }), clientId: 'i', clientSecret: 's', fetchFn, now, nowFn: () => (t += 1000), budgetMs: 500, log: {} })
  assert.equal(s2.deferred, 2)
})

test('listTxBackups / readTxBackup：只認帳目備份檔名，不接受任意檔名', async () => {
  const fetchFn = asFetch(async (url) => (url.includes('alt=media') ? { ok: true, text: async () => 'csv' } : json({ files: [{ id: 'F', name: 'transactions-L1-20260101.csv', size: '12' }, { id: 'G', name: 'settings-L1.json' }] })))
  assert.deepEqual((await listTxBackups({ accessToken: 't', fetchFn })).map((f) => f.name), ['transactions-L1-20260101.csv'])
  assert.deepEqual(await readTxBackup({ accessToken: 't', name: 'transactions-L1-20260101.csv', fetchFn }), { name: 'transactions-L1-20260101.csv', csv: 'csv' })
  await assert.rejects(readTxBackup({ accessToken: 't', name: '../x', fetchFn }), { code: 'invalid_name' })
})

test('collectSettingsFiles：設定檔超過 2MB 時，存提款紀錄略過並標記，目標保留', async () => {
  const big = Array.from({ length: 6000 }, (_, i) => ({ id: `e${i}`, data: () => ({ type: 'save', amount: 1, title: 'x'.repeat(300), date: '2026-01-01' }) }))
  const colls: Record<string, { id: string; data: () => Doc }[]> = {
    'users/u/ledgers': [{ id: 'L', data: () => ({ name: 'x', baseCurrency: 'TWD' }) }],
    'users/u/savingsGoals': [{ id: 'g', data: () => ({ title: '旅費', targetAmount: 10, currency: 'TWD' }) }],
    'users/u/savingsGoals/g/entries': big,
  }
  const db = asDb({ doc: () => ({ get: async () => ({ exists: false }) }), collection: (p: string) => ({ get: async () => ({ docs: colls[p] ?? [] }) }) })
  const [{ file }] = await collectSettingsFiles(db, 'u', 1)
  assert.equal(file.user?.entriesOmitted, true)
  assert.equal(file.user?.savingsGoals.length, 1)
  assert.deepEqual(file.user?.savingsGoals[0].entries, [])
})
