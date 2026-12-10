import test from 'node:test'
import assert from 'node:assert/strict'
import { deleteDriveBackupOf, exchangeCode, refreshAccessToken, putAppDataFile, buildSettingsFile, runAllBackups, DRIVE_SCOPE, DriveError } from './driveBackup.js'
import { buildSettingsBackup } from '../src/features/cloudBackup/settingsBackup.js'

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })

test('exchangeCode：成功、缺 refresh token、缺 scope、invalid_grant', async () => {
  let sent
  const ok = async (url, init) => { sent = init.body.toString(); return json({ refresh_token: 'rt', scope: `openid ${DRIVE_SCOPE}` }) }
  assert.deepEqual(await exchangeCode({ code: 'c', clientId: 'i', clientSecret: 's', fetchFn: ok }), { refreshToken: 'rt' })
  assert.match(sent, /redirect_uri=postmessage/)
  await assert.rejects(exchangeCode({ code: 'c', clientId: 'i', clientSecret: 's', fetchFn: async () => json({ scope: DRIVE_SCOPE }) }), { code: 'no_refresh_token' })
  await assert.rejects(exchangeCode({ code: 'c', clientId: 'i', clientSecret: 's', fetchFn: async () => json({ refresh_token: 'x', scope: 'openid' }) }), { code: 'scope_missing' })
  await assert.rejects(exchangeCode({ code: 'c', clientId: 'i', clientSecret: 's', fetchFn: async () => json({ error: 'invalid_grant' }, 400) }), { code: 'code_invalid' })
})

test('exchangeCode：Google 的錯誤原因會分開回報', async () => {
  for (const [err, code] of [['redirect_uri_mismatch', 'redirect_uri_mismatch'], ['invalid_client', 'invalid_client'], ['weird', 'exchange_failed']]) {
    await assert.rejects(exchangeCode({ code: 'c', clientId: 'i', clientSecret: 's', fetchFn: async () => json({ error: err }, 400) }), { code })
  }
})

test('refreshAccessToken：invalid_grant 視為撤銷', async () => {
  assert.equal(await refreshAccessToken({ refreshToken: 'r', clientId: 'i', clientSecret: 's', fetchFn: async () => json({ access_token: 'at' }) }), 'at')
  await assert.rejects(refreshAccessToken({ refreshToken: 'r', clientId: 'i', clientSecret: 's', fetchFn: async () => json({ error: 'invalid_grant' }, 400) }), { code: 'revoked' })
})

test('putAppDataFile：沒有舊檔就建立（帶 parents），有就覆蓋', async () => {
  const calls = []
  const mk = (existing) => async (url, init = {}) => {
    calls.push({ url, method: init.method ?? 'GET', body: init.body })
    return url.includes('upload') ? json({}) : json({ files: existing ? [{ id: 'F1' }] : [] })
  }
  await putAppDataFile({ accessToken: 't', name: 'settings-a.json', json: { a: 1 }, fetchFn: mk(false) })
  assert.equal(calls[1].method, 'POST')
  assert.match(calls[1].body, /appDataFolder/)
  calls.length = 0
  await putAppDataFile({ accessToken: 't', name: 'settings-a.json', json: { a: 1 }, fetchFn: mk(true) })
  assert.equal(calls[1].method, 'PATCH')
  assert.match(calls[1].url, /F1\?uploadType/)
  assert.doesNotMatch(calls[1].body, /parents/)
})

test('functions 的設定檔格式與前端 buildSettingsBackup 一致', () => {
  const ts = (n) => ({ toMillis: () => n })
  const ledger = { id: 'L', name: 'x', baseCurrency: 'TWD', createdAt: ts(1) }
  const accounts = [{ id: 'a', name: '現金', type: 'cash', currency: 'TWD', initialBalance: 5, balance: 77, kind: 'normal', createdAt: ts(2) }, { id: 'g', kind: 'group', name: 'g', currency: 'TWD' }]
  const categories = [{ id: 'expense_food', kind: 'expense', key: 'food', order: 0 }]
  const recurring = [{ id: 'r', kind: 'expense', name: 'n', accountId: 'a', amount: 1, frequency: 'monthly', startDate: '2026-01-01', createdAt: ts(3) }]
  const trips = [{ id: 't', name: 'T', currency: 'JPY', createdAt: ts(4), deletedAt: ts(9) }]
  const a = buildSettingsFile({ ledger, accounts, categories, recurring, trips, now: 10 })
  const b = buildSettingsBackup({ ledger, accounts, categories, recurring, trips, now: 10 })
  assert.deepEqual(a, JSON.parse(JSON.stringify(b)))
})

test('runAllBackups：一人撤銷不影響其他人，並標記狀態', async () => {
  const updates = {}
  const docs = [['u1', 'good'], ['u2', 'bad']].map(([id, rt]) => ({ id, data: () => ({ refreshToken: rt }), ref: { update: async (v) => { updates[id] = v } } }))
  const colls = { 'users/u1/ledgers': [], 'users/u2/ledgers': [] }
  const db = { collection: (p) => (p === 'driveBackups' ? { where: () => ({ get: async () => ({ docs }) }) } : { get: async () => ({ docs: colls[p].map((x) => ({ id: x, data: () => ({}) })) }) }) }
  const fetchFn = async (url, init) => (init.body.toString().includes('bad') ? json({ error: 'invalid_grant' }, 400) : json({ access_token: 'at' }))
  const stats = await runAllBackups({ db, clientId: 'i', clientSecret: 's', fetchFn, now: 5, log: {} })
  assert.deepEqual(stats, { ok: 1, failed: 0, revoked: 1 })
  assert.equal(updates.u1.lastBackupAt, 5)
  assert.deepEqual(updates.u2, { enabled: false, lastError: 'revoked' })
  assert.ok(new DriveError('x') instanceof Error)
})

test('deleteDriveBackupOf：撤銷失敗仍會刪文件；沒有文件也不出錯', async () => {
  let deleted = 0
  const mk = (exists) => ({ doc: () => ({ get: async () => ({ exists, data: () => ({ refreshToken: 'rt' }) }), delete: async () => { deleted++ } }) })
  await deleteDriveBackupOf(mk(true), 'u1', async () => { throw new Error('network') })
  assert.equal(deleted, 1)
  let revoked = 0
  await deleteDriveBackupOf(mk(false), 'u1', async () => { revoked++ })
  assert.equal(revoked, 0)
  assert.equal(deleted, 2)
})
