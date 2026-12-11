import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Mail } from './kofiWebhook.ts'
import { escapeHtml, verifyToken, parseBody, paymentDocId, parseEvent, isEmail, buildEmail, sendWithResend, handleDonation, CODE_VALID_DAYS } from './kofiWebhook.ts'
import type { Doc } from '../scripts/tests/helpers/loose.ts'
import type { Firestore } from 'firebase-admin/firestore'

interface SendErr extends Error { rejected?: boolean; detail?: string }
type Store = Omit<Map<string, Doc>, 'get'> & { get(key: string): Doc }

// 最小的記憶體 Firestore：doc(path).get/create/set/update/delete，runTransaction 的 tx.get/set/create/update/delete
const fakeDb = () => {
  const store = new Map<string, Doc>()
  const ref = (path: string) => ({
    path,
    get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
    update: async (p: Doc) => { if (!store.has(path)) throw new Error('not found'); store.set(path, { ...store.get(path), ...p }) },
    set: async (d: Doc) => { store.set(path, d) },
    create: async (d: Doc) => { if (store.has(path)) throw new Error('exists'); store.set(path, d) },
  })
  const db = {
    store,
    doc: ref,
    runTransaction: async (fn: (tx: unknown) => unknown) => {
      const tx = {
        get: async (r: ReturnType<typeof ref>) => r.get(),
        set: (r: { path: string }, d: Doc) => { store.set(r.path, d) },
        create: (r: { path: string }, d: Doc) => { if (store.has(r.path)) throw new Error('exists'); store.set(r.path, d) },
        update: (r: { path: string }, p: Doc) => { store.set(r.path, { ...store.get(r.path), ...p }) },
        delete: (r: { path: string }) => { store.delete(r.path) },
      }
      return fn(tx)
    },
  }
  return db as unknown as Firestore & { store: Store }
}

const NOW = 1_800_000_000_000
const donation = (over = {}) => ({ type: 'Donation', kofi_transaction_id: 'tx-ABC123', message_id: 'm1', email: 'a@example.com', from_name: 'Alex', amount: '5.00', currency: 'USD', is_subscription_payment: false, ...over })

test('verifyToken：相同通過；不同、缺少、空字串都失敗', () => {
  assert.equal(verifyToken('tok-123', 'tok-123'), true)
  assert.equal(verifyToken('tok-124', 'tok-123'), false)
  for (const bad of [undefined, null, '', 123]) assert.equal(verifyToken(bad, 'tok-123'), false, String(bad))
  assert.equal(verifyToken('tok-123', ''), false)
  assert.equal(verifyToken('tok-123', undefined), false)
})

test('parseBody：data 是 JSON 字串或物件；壞掉回 null', () => {
  assert.deepEqual(parseBody({ data: '{"a":1}' }), { a: 1 })
  assert.deepEqual(parseBody({ data: { a: 1 } }), { a: 1 })
  for (const bad of [undefined, null, {}, { data: '{oops' }, { data: '5' }, { data: 'null' }]) assert.equal(parseBody(bad), null, JSON.stringify(bad))
})

test('paymentDocId：只留安全字元；沒有交易編號用 message_id；都沒有回 null', () => {
  assert.equal(paymentDocId({ kofi_transaction_id: 'a/../b' }), 'a____b')
  assert.equal(paymentDocId({ message_id: 'm-77' }), 'm-77')
  assert.equal(paymentDocId({}), null)
  assert.equal(paymentDocId(undefined), null)
})

test('parseEvent：只處理一次性贊助（Donation），訂閱款項、其他類型、沒有編號都忽略', () => {
  assert.deepEqual(parseEvent(donation()), { id: 'tx-ABC123', email: 'a@example.com', name: 'Alex', amount: 5, currency: 'USD' })
  assert.equal(parseEvent(donation({ amount: 'abc' }))!.amount, null)
  assert.equal(parseEvent(donation({ is_subscription_payment: true })), null)
  for (const type of ['Subscription', 'Shop Order', 'Commission', undefined]) assert.equal(parseEvent(donation({ type })), null, String(type))
  assert.equal(parseEvent(donation({ kofi_transaction_id: '', message_id: '' })), null)
  assert.equal(parseEvent(null), null)
})

test('isEmail', () => {
  assert.equal(isEmail('a@example.com'), true)
  for (const bad of ['', 'a', 'a@b', 'a b@c.com', null, undefined, 'x'.repeat(260) + '@a.com']) assert.equal(isEmail(bad), false, String(bad))
})

test('buildEmail：含格式化的碼與期限', () => {
  const m = buildEmail({ name: 'Alex', code: 'ABCDEFGHJKMN', expireAtMs: Date.UTC(2027, 0, 31, 12) })
  assert.match(m.text, /ABCD-EFGH-JKMN/)
  assert.match(m.text, /2027-01-31/)
  assert.match(m.text, /Alex/)
  assert.equal(m.subject, '貓掌櫃 歡迎你的加入')
  assert.match(m.text, /support\.acorn487@aleeas\.com/)
  assert.match(m.text, /https:\/\/catkeeper\.org\/support/)
  assert.match(m.text, /elcome to CatKeeper/)
  assert.doesNotMatch(buildEmail({ name: '', code: 'ABCDEFGHJKMN', expireAtMs: Date.UTC(2027, 0, 31, 12) }).text, /Hi ,|^，/m)
})

test('buildEmail：HTML 版含邀請碼、按鈕連結、客服信箱；名字會跳脫，不能塞進標籤', () => {
  const m = buildEmail({ name: '<script>alert(1)</script>&"', code: 'ABCDEFGHJKMN', expireAtMs: Date.UTC(2027, 0, 31, 12) })
  assert.match(m.html!, /^<!DOCTYPE html>/)
  assert.match(m.html!, /ABCD-EFGH-JKMN/)
  assert.match(m.html!, /href="https:\/\/catkeeper\.org\/support"/)
  assert.match(m.html!, /mailto:support\.acorn487@aleeas\.com/)
  assert.match(m.html!, /2027-01-31/)
  assert.doesNotMatch(m.html!, /<script/i)
  assert.match(m.html!, /&lt;script&gt;alert\(1\)&lt;\/script&gt;&amp;&quot;/)
  assert.doesNotMatch(m.html!, /<img/i)
})

test('escapeHtml：五個特殊字元，空值回空字串', () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;')
  assert.equal(escapeHtml(null), '')
})

test('sendWithResend：帶授權標頭與內容；非 2xx 丟錯', async () => {
  let seen: { url: unknown; init: Doc } | undefined
  await sendWithResend({ apiKey: 'k', from: 'f@x.com', to: 't@x.com', subject: 's', text: 'b', fetchImpl: (async (url: unknown, init: Doc) => { seen = { url, init }; return { ok: true } }) as never })
  assert.equal(seen!.url, 'https://api.resend.com/emails')
  assert.equal(seen!.init.headers.Authorization, 'Bearer k')
  assert.deepEqual(JSON.parse(seen!.init.body), { from: 'f@x.com', to: ['t@x.com'], subject: 's', text: 'b' })
  await sendWithResend({ apiKey: 'k', from: 'f@x.com', to: 't@x.com', subject: 's', text: 'b', html: '<p>h</p>', fetchImpl: (async (url: unknown, init: Doc) => { seen = { url, init }; return { ok: true } }) as never })
  assert.equal(JSON.parse(seen!.init.body).html, '<p>h</p>')
  await assert.rejects(() => sendWithResend({ apiKey: 'k', from: 'f', to: 't', subject: 's', text: 'b', fetchImpl: (async () => ({ ok: false, status: 500 })) as never }), /resend 500/)
})

test('handleDonation：新贊助產生 paid 碼、寄信、標記已寄；同一筆再來是 duplicate 不再寄', async () => {
  const db = fakeDb()
  const sent: (Mail & { to: string })[] = []
  const sendEmail = async (m: Mail & { to: string }) => { sent.push(m) }
  const evt = parseEvent(donation())!
  assert.deepEqual(await handleDonation(db, evt, { nowMs: NOW, sendEmail }), { status: 'sent' })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].to, 'a@example.com')
  const pay = db.store.get('kofiPayments/tx-ABC123')
  assert.equal(pay.emailSent, true)
  const code = db.store.get(`inviteCodes/${pay.code}`)
  assert.deepEqual({ role: code.role, maxUses: code.maxUses, usedCount: code.usedCount, createdBy: code.createdBy }, { role: 'paid', maxUses: 1, usedCount: 0, createdBy: 'kofi' })
  assert.equal(code.expireAtMs, NOW + CODE_VALID_DAYS * 24 * 3600 * 1000)
  assert.deepEqual(await handleDonation(db, evt, { nowMs: NOW, sendEmail }), { status: 'duplicate' })
  assert.equal(sent.length, 1)
})

test('handleDonation：寄信失敗丟錯，重送時沿用同一組碼補寄，不會多發一組', async () => {
  const db = fakeDb()
  const evt = parseEvent(donation())!
  await assert.rejects(() => handleDonation(db, evt, { nowMs: NOW, sendEmail: async () => { throw new Error('boom') } }), /boom/)
  const codes1 = [...db.store.keys()].filter((k) => k.startsWith('inviteCodes/'))
  assert.equal(codes1.length, 1)
  assert.equal(db.store.get('kofiPayments/tx-ABC123').emailSent, false)
  const sent: (Mail & { to: string })[] = []
  assert.deepEqual(await handleDonation(db, evt, { nowMs: NOW, sendEmail: async (m: Mail & { to: string }) => { sent.push(m) } }), { status: 'resent' })
  assert.equal([...db.store.keys()].filter((k) => k.startsWith('inviteCodes/')).length, 1)
  assert.match(sent[0].text, new RegExp(codes1[0].replace('inviteCodes/', '').match(/.{4}/g)!.join('-')))
})

test('handleDonation：沒有可用 email 只記錄，不發碼、不寄信', async () => {
  const db = fakeDb()
  let called = false
  const evt = parseEvent(donation({ email: '' }))!
  assert.deepEqual(await handleDonation(db, evt, { nowMs: NOW, sendEmail: async () => { called = true } }), { status: 'no_email' })
  assert.equal(called, false)
  assert.equal(db.store.get('kofiPayments/tx-ABC123').status, 'no_email')
  assert.equal([...db.store.keys()].some((k) => k.startsWith('inviteCodes/')), false)
})

test('sendWithResend：400、422 帶 rejected 與 Resend 的錯誤說明；401、403、500 不算被拒', async () => {
  const mk = (status: number, body: unknown) => (async () => ({ ok: false, status, json: async () => body })) as never
  await assert.rejects(
    () => sendWithResend({ apiKey: 'k', from: 'f', to: 't', subject: 's', text: 'b', fetchImpl: mk(422, { name: 'validation_error', message: 'Invalid `to` field.' }) }),
    (e: SendErr) => e.rejected === true && /validation_error: Invalid `to` field\./.test(e.detail!) && /resend 422/.test(e.message),
  )
  await assert.rejects(() => sendWithResend({ apiKey: 'k', from: 'f', to: 't', subject: 's', text: 'b', fetchImpl: mk(400, null) }), (e: SendErr) => e.rejected === true)
  for (const st of [401, 403, 429, 500]) {
    await assert.rejects(() => sendWithResend({ apiKey: 'k', from: 'f', to: 't', subject: 's', text: 'b', fetchImpl: mk(st, null) }), (e: SendErr) => !e.rejected)
  }
})

test('handleDonation：地址被寄信服務拒絕（rejected）→ 記錄 email_rejected、不丟錯，之後重送不再嘗試寄信', async () => {
  const db = fakeDb()
  const evt = parseEvent(donation())!
  const rejected = async () => { const e: SendErr = new Error('resend 422'); e.rejected = true; e.detail = 'validation_error: Invalid `to` field.'; throw e }
  assert.deepEqual(await handleDonation(db, evt, { nowMs: NOW, sendEmail: rejected }), { status: 'email_rejected' })
  const rec = db.store.get('kofiPayments/tx-ABC123')
  assert.equal(rec.status, 'email_rejected')
  assert.equal(rec.emailSent, false)
  assert.match(rec.emailError, /Invalid `to` field/)
  let called = false
  assert.deepEqual(await handleDonation(db, evt, { nowMs: NOW, sendEmail: async () => { called = true } }), { status: 'email_rejected' })
  assert.equal(called, false)
})
