import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { verifySignature, paymentDocId, parseEvent, isEmail, buildEmail, sendWithResend, handleDonation, handleRefund, CODE_VALID_DAYS } from './bmcWebhook.js'

// 最小的記憶體 Firestore：doc(path).get/create/set/update/delete，runTransaction 的 tx.get/set/create/update/delete
const fakeDb = () => {
  const store = new Map()
  const ref = (path) => ({
    path,
    get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
    update: async (p) => { if (!store.has(path)) throw new Error('not found'); store.set(path, { ...store.get(path), ...p }) },
    set: async (d) => { store.set(path, d) },
    create: async (d) => { if (store.has(path)) throw new Error('exists'); store.set(path, d) },
  })
  const db = {
    store,
    doc: ref,
    runTransaction: async (fn) => {
      const tx = {
        get: async (r) => r.get(),
        set: (r, d) => { store.set(r.path, d) },
        create: (r, d) => { if (store.has(r.path)) throw new Error('exists'); store.set(r.path, d) },
        update: (r, p) => { store.set(r.path, { ...store.get(r.path), ...p }) },
        delete: (r) => { store.delete(r.path) },
      }
      return fn(tx)
    },
  }
  return db
}

const NOW = 1_800_000_000_000
const donation = (over = {}) => ({ type: 'donation.created', live_mode: true, data: { id: 9, transaction_id: 'pi_ABC123', supporter_email: 'a@example.com', supporter_name: 'Alex', amount: 5, currency: 'USD', ...over } })

test('verifySignature：正確簽章通過；改內容、密鑰不對、缺少、長度不對都失敗', () => {
  const body = '{"a":1}'
  const sig = createHmac('sha256', 'sek').update(body).digest('hex')
  assert.equal(verifySignature(body, 'sek', sig), true)
  assert.equal(verifySignature(body, 'sek', sig.toUpperCase()), true)
  assert.equal(verifySignature(body + ' ', 'sek', sig), false)
  assert.equal(verifySignature(body, 'other', sig), false)
  for (const bad of [undefined, null, '', 'abc']) assert.equal(verifySignature(body, 'sek', bad), false)
  assert.equal(verifySignature(body, '', sig), false)
})

test('paymentDocId：只留安全字元；沒有 transaction_id 用 BMC 付款 id；都沒有回 null', () => {
  assert.equal(paymentDocId({ transaction_id: 'pi_3Qx/../y' }), 'pi_3Qx____y')
  assert.equal(paymentDocId({ id: 77 }), 'bmc_77')
  assert.equal(paymentDocId({}), null)
  assert.equal(paymentDocId(undefined), null)
})

test('parseEvent：只處理 donation.created 與 donation.refunded', () => {
  const e = parseEvent(donation())
  assert.deepEqual(e, { type: 'donation.created', liveMode: true, id: 'pi_ABC123', email: 'a@example.com', name: 'Alex', amount: 5, currency: 'USD' })
  assert.equal(parseEvent({ ...donation(), live_mode: false }).liveMode, false)
  assert.equal(parseEvent({ type: 'membership.started', data: { id: 1 } }), null)
  assert.equal(parseEvent({ type: 'donation.created', data: {} }), null)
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
})

test('sendWithResend：帶授權標頭與內容；非 2xx 丟錯', async () => {
  let seen
  await sendWithResend({ apiKey: 'k', from: 'f@x.com', to: 't@x.com', subject: 's', text: 'b', fetchImpl: async (url, init) => { seen = { url, init }; return { ok: true } } })
  assert.equal(seen.url, 'https://api.resend.com/emails')
  assert.equal(seen.init.headers.Authorization, 'Bearer k')
  assert.deepEqual(JSON.parse(seen.init.body), { from: 'f@x.com', to: ['t@x.com'], subject: 's', text: 'b' })
  await assert.rejects(() => sendWithResend({ apiKey: 'k', from: 'f', to: 't', subject: 's', text: 'b', fetchImpl: async () => ({ ok: false, status: 500 }) }), /resend 500/)
})

test('handleDonation：新贊助產生 paid 碼、寄信、標記已寄；同一筆再來是 duplicate 不再寄', async () => {
  const db = fakeDb()
  const sent = []
  const sendEmail = async (m) => { sent.push(m) }
  const evt = parseEvent(donation())
  assert.deepEqual(await handleDonation(db, evt, { nowMs: NOW, sendEmail }), { status: 'sent' })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].to, 'a@example.com')
  const pay = db.store.get('bmcPayments/pi_ABC123')
  assert.equal(pay.emailSent, true)
  const code = db.store.get(`inviteCodes/${pay.code}`)
  assert.deepEqual({ role: code.role, maxUses: code.maxUses, usedCount: code.usedCount, createdBy: code.createdBy }, { role: 'paid', maxUses: 1, usedCount: 0, createdBy: 'bmc' })
  assert.equal(code.expireAtMs, NOW + CODE_VALID_DAYS * 24 * 3600 * 1000)
  assert.deepEqual(await handleDonation(db, evt, { nowMs: NOW, sendEmail }), { status: 'duplicate' })
  assert.equal(sent.length, 1)
})

test('handleDonation：寄信失敗丟錯，重送時沿用同一組碼補寄，不會多發一組', async () => {
  const db = fakeDb()
  const evt = parseEvent(donation())
  await assert.rejects(() => handleDonation(db, evt, { nowMs: NOW, sendEmail: async () => { throw new Error('boom') } }), /boom/)
  const codes1 = [...db.store.keys()].filter((k) => k.startsWith('inviteCodes/'))
  assert.equal(codes1.length, 1)
  assert.equal(db.store.get('bmcPayments/pi_ABC123').emailSent, false)
  const sent = []
  assert.deepEqual(await handleDonation(db, evt, { nowMs: NOW, sendEmail: async (m) => { sent.push(m) } }), { status: 'resent' })
  assert.equal([...db.store.keys()].filter((k) => k.startsWith('inviteCodes/')).length, 1)
  assert.match(sent[0].text, new RegExp(codes1[0].replace('inviteCodes/', '').match(/.{4}/g).join('-')))
})

test('handleDonation：沒有可用 email 只記錄，不發碼、不寄信', async () => {
  const db = fakeDb()
  let called = false
  const evt = parseEvent(donation({ supporter_email: '' }))
  assert.deepEqual(await handleDonation(db, evt, { nowMs: NOW, sendEmail: async () => { called = true } }), { status: 'no_email' })
  assert.equal(called, false)
  assert.equal(db.store.get('bmcPayments/pi_ABC123').status, 'no_email')
  assert.equal([...db.store.keys()].some((k) => k.startsWith('inviteCodes/')), false)
})

test('handleRefund：碼未兌換就刪除；已兌換只記錄；沒有付款記錄忽略；重複退款不重做', async () => {
  const db = fakeDb()
  const evt = parseEvent(donation())
  assert.deepEqual(await handleRefund(db, { ...evt, type: 'donation.refunded' }, { nowMs: NOW }), { status: 'unknown_payment' })
  await handleDonation(db, evt, { nowMs: NOW, sendEmail: async () => {} })
  const code = db.store.get('bmcPayments/pi_ABC123').code
  assert.deepEqual(await handleRefund(db, evt, { nowMs: NOW }), { status: 'refunded' })
  assert.equal(db.store.has(`inviteCodes/${code}`), false)
  assert.deepEqual(await handleRefund(db, evt, { nowMs: NOW }), { status: 'duplicate' })

  const db2 = fakeDb()
  const e2 = parseEvent(donation({ transaction_id: 'pi_USED' }))
  await handleDonation(db2, e2, { nowMs: NOW, sendEmail: async () => {} })
  const c2 = db2.store.get('bmcPayments/pi_USED').code
  db2.store.set(`inviteCodes/${c2}`, { ...db2.store.get(`inviteCodes/${c2}`), usedCount: 1, usedBy: ['u1'] })
  assert.deepEqual(await handleRefund(db2, e2, { nowMs: NOW }), { status: 'refunded_used' })
  assert.equal(db2.store.has(`inviteCodes/${c2}`), true)
})
