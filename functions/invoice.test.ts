import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Firestore } from 'firebase-admin/firestore'
import { runInvoiceAction, testInvoiceRead, previousPeriod, periodOfMonth, INVOICE_MCP_URL } from './invoice.ts'

const mkDb = (role: string | null, store: Record<string, Record<string, unknown>> = {}) => {
  const data: Record<string, Record<string, unknown>> = { ...(role && { 'plans/u1': { role } }), ...store }
  const db = {
    doc: (p: string) => ({
      get: async () => ({ exists: p in data, data: () => data[p] }),
      set: async (v: Record<string, unknown>) => { data[p] = v },
      delete: async () => { delete data[p] },
    }),
  }
  return { db: db as unknown as Firestore, data }
}

const act = (db: Firestore, body: Record<string, unknown>, fetchFn?: typeof fetch) => runInvoiceAction(db, { callerUid: 'u1', body, fetchFn, now: 1 })
const code = (c: string) => (e: unknown) => (e as { code?: string }).code === c

test('只有管理員能用', async () => {
  for (const role of [null, 'paid', 'vip']) await assert.rejects(act(mkDb(role).db, { action: 'status' }), code('forbidden'))
})

const save = (db: Firestore, name: string, key: string, now = 1) => runInvoiceAction(db, { callerUid: 'u1', body: { action: 'save', name, key, days: 30 }, now })

test('儲存最多兩把、刪除；只回名稱、末 4 碼與到期時間', async () => {
  const { db } = mkDb('admin')
  assert.deepEqual(await save(db, ' 我 ', '  inv_abcdWXYZ '), { keys: [{ id: 'k1', name: '我', last4: 'WXYZ', expiresAt: 1 + 30 * 86_400_000 }] })
  await save(db, '家人', 'inv_q', 2)
  await assert.rejects(save(db, '第三把', 'inv_r', 3), code('key_limit'))
  const after = await act(db, { action: 'delete', id: 'k1' }) as { keys: { id: string }[] }
  assert.deepEqual(after.keys.map((k) => k.id), ['k2'])
  await assert.rejects(act(db, { action: 'delete', id: 'k1' }), code('no_key'))
})

test('金鑰格式、名稱、時效不對，或沒存金鑰', async () => {
  const { db } = mkDb('admin')
  for (const key of ['', 'abc', 'inv_a b', 'inv_a\nx']) await assert.rejects(save(db, '我', key), code('key_format'))
  await assert.rejects(save(db, ' ', 'inv_x'), code('invalid_request'))
  await assert.rejects(act(db, { action: 'save', name: '我', key: 'inv_x', days: 7 }), code('invalid_request'))
  await assert.rejects(act(db, { action: 'test', id: 'k1' }), code('no_key'))
  await assert.rejects(act(db, { action: 'list', month: '2026-12' }), code('no_key'))
})

// 假的 MCP 伺服器：initialize 回 session id，工具呼叫用 SSE 回
const mcp = (pages: Record<string, unknown[]>) => (async (url: string, init: RequestInit) => {
  assert.equal(url, INVOICE_MCP_URL)
  const req = JSON.parse(String(init.body))
  if (req.method === 'notifications/initialized') return new Response(null, { status: 202 })
  if (req.method === 'initialize') return Response.json({ jsonrpc: '2.0', id: req.id, result: {} }, { headers: { 'mcp-session-id': 's1' } })
  assert.equal((init.headers as Record<string, string>)['Mcp-Session-Id'], 's1')
  const { name, arguments: args } = req.params
  const list = pages[args.period] ?? []
  const data = name === 'get_current_invoice_period'
    ? { period: '11602' }
    : { invoices: list.slice(args.page - 1, args.page), paging: { current_page: args.page, total_pages: list.length || 1, total_count: list.length } }
  const msg = { jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(data) }] } }
  return new Response(`event: message\ndata: ${JSON.stringify(msg)}\n\n`, { headers: { 'content-type': 'text/event-stream' } })
}) as unknown as typeof fetch

test('測試讀取：本期與上期，跨頁找最新時間，只回欄位名稱', async () => {
  const pages = { '11512': [{ number: 'AB1', issued_at: '2026-12-30 10:00:00' }, { number: 'AB2', issued_at: '2026-12-31 09:00:00' }] }
  const r = await testInvoiceRead('inv_x', mcp(pages))
  assert.deepEqual(r.periods, [{ period: '11602', count: 0, latest: null }, { period: '11512', count: 2, latest: '2026-12-31 09:00:00' }])
  assert.ok(r.fields.includes('invoices[].issued_at'))
  assert.ok(!JSON.stringify(r).includes('AB1'))
})

test('401 是金鑰問題，其他錯誤是讀取失敗', async () => {
  await assert.rejects(testInvoiceRead('inv_x', (async () => new Response('', { status: 401 })) as typeof fetch), code('key_invalid'))
  await assert.rejects(testInvoiceRead('inv_x', (async () => { throw new Error('network') }) as typeof fetch), code('invoice_failed'))
  await assert.rejects(testInvoiceRead('inv_x', (async () => new Response('<html>')) as typeof fetch), code('invoice_failed'))
})

test('上一期別跨年', () => {
  assert.equal(previousPeriod('11602'), '11512')
  assert.equal(previousPeriod('11512'), '11510')
})

test('月份對期別', () => {
  assert.equal(periodOfMonth('2026-11'), '11512')
  assert.equal(periodOfMonth('2026-12'), '11512')
  assert.equal(periodOfMonth('2027-01'), '11602')
})

test('清單：只留該月、金額大於 0；一把金鑰失敗不擋另一把', async () => {
  const pages = { '11512': [
    { invoice_number: 'AB1', invoice_datetime: '2026-12-31 09:00:00 +0800', price: 65, seller: { name: '超商' }, items: [{ name: '飲料' }] },
    { invoice_number: 'AB2', invoice_datetime: '2026-11-30 09:00:00 +0800', price: 10 },
    { invoice_number: 'AB3', invoice_datetime: '2026-12-01 09:00:00 +0800', price: 0 },
  ] }
  const { db } = mkDb('admin')
  await save(db, '我', 'inv_ok', 1)
  await save(db, '家人', 'inv_old', 2)
  const ok = mcp(pages)
  const fetchFn = ((url: string, init: RequestInit) => ((init.headers as Record<string, string>).Authorization === 'Bearer inv_old' ? Promise.resolve(new Response('', { status: 401 })) : ok(url, init))) as typeof fetch
  assert.deepEqual(await act(db, { action: 'list', month: '2026-12' }, fetchFn), {
    invoices: [{ id: 'einv_20261231_AB1', date: '2026-12-31', amount: 65, currency: 'TWD', seller: '超商', items: ['飲料'], keyName: '我' }],
    failures: [{ name: '家人', error: 'key_invalid' }],
  })
})
