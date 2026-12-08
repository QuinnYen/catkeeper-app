// Buy Me a Coffee webhook（贊助後自動寄 paid 邀請碼，見 docs/guides/permissions.md「贊助自動發碼」）。
// 這個檔案放純函式與「接 db／fetch 參數」的邏輯，方便測試；HTTP 端點（bmcWebhook）在 index.js。
// 流程：驗簽 → 只處理 donation.created（live_mode 為 true）→ 同一筆贊助只處理一次（以 transaction_id 為準）→
//   產生 1 次可用的 paid 邀請碼寫進 inviteCodes → 寄到贊助者 email。寄信失敗就回 500，BMC 會重送（最多 4 次），重送沿用同一組碼。
// donation.refunded：碼還沒被兌換就作廢；已兌換的只記錄，不自動降級。
import { createHmac, timingSafeEqual } from 'node:crypto'
import { generateCode } from './adminOps.js'
import { formatCode } from './inviteCode.js'

const DAY_MS = 24 * 3600 * 1000
export const CODE_VALID_DAYS = 60

/** 驗證 x-signature-sha256：HMAC-SHA256(原始內容, 簽署密鑰) 的十六進位字串，用定時比較；缺少或長度不對一律失敗 */
export const verifySignature = (rawBody, secret, signature) => {
  if (!secret || typeof signature !== 'string' || !signature) return false
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex')
  const a = Buffer.from(expected)
  const b = Buffer.from(signature.trim().toLowerCase())
  return a.length === b.length && timingSafeEqual(a, b)
}

/** 付款文件 id：Stripe 的 transaction_id（pi_…）只留安全字元，沒有就用 BMC 的付款 id */
export const paymentDocId = (data) => {
  const raw = String(data?.transaction_id || (data?.id != null ? `bmc_${data.id}` : ''))
  const id = raw.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 100)
  return id || null
}

/** 把 webhook 內容整理成要用的欄位；不是我們處理的事件回傳 null */
export const parseEvent = (body) => {
  const type = body?.type
  if (type !== 'donation.created' && type !== 'donation.refunded') return null
  const data = body.data || {}
  const id = paymentDocId(data)
  if (!id) return null
  return {
    type,
    liveMode: body.live_mode === true,
    id,
    email: typeof data.supporter_email === 'string' ? data.supporter_email.trim() : '',
    name: typeof data.supporter_name === 'string' ? data.supporter_name.slice(0, 60) : '',
    amount: typeof data.amount === 'number' ? data.amount : null,
    currency: typeof data.currency === 'string' ? data.currency : null,
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const isEmail = (s) => typeof s === 'string' && s.length <= 254 && EMAIL_RE.test(s)

/** 寄給贊助者的信（中英文各一段） */
export const buildEmail = ({ name, code, expireAtMs }) => {
  const shown = formatCode(code)
  const date = new Date(expireAtMs + 8 * 3600 * 1000).toISOString().slice(0, 10)
  const who = name ? `${name}，` : ''
  return {
    subject: '貓掌櫃 CatKeeper：你的付費用戶邀請碼 / Your invite code',
    text: [
      `${who}謝謝你的支持！`,
      '',
      `你的邀請碼：${shown}`,
      `使用期限：${date} 前`,
      '',
      '兌換方式：開啟貓掌櫃，點頭像選單的「贊助」，在最下方輸入邀請碼。',
      '',
      '---',
      '',
      `${name ? `Hi ${name}, ` : ''}thank you for your support!`,
      '',
      `Your invite code: ${shown}`,
      `Valid until: ${date}`,
      '',
      'To redeem: open CatKeeper, choose "Support" in the avatar menu, and enter the code at the bottom.',
    ].join('\n'),
  }
}

/** 透過 Resend 寄信（REST）。失敗丟錯，讓呼叫端回 500 觸發重送 */
export const sendWithResend = async ({ apiKey, from, to, subject, text, fetchImpl = fetch }) => {
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ from, to: [to], subject, text }),
  })
  if (!res.ok) throw new Error(`resend ${res.status}`)
}

/**
 * 處理 donation.created。回傳 { status }：
 *  - 'sent'：新的贊助，已產生碼並寄出；'resent'：重送時補寄；'duplicate'：已處理過；'no_email'：沒有可用的 email（已記錄，要人工處理）
 * 寄信失敗會丟錯（呼叫端回 500）；碼與付款記錄已先寫入，重送時沿用。
 */
export const handleDonation = async (db, evt, { nowMs = Date.now(), rng, sendEmail }) => {
  const payRef = db.doc(`bmcPayments/${evt.id}`)
  const expireAtMs = nowMs + CODE_VALID_DAYS * DAY_MS
  const rec = await db.runTransaction(async (tx) => {
    const snap = await tx.get(payRef)
    if (snap.exists) return { ...snap.data(), fresh: false }
    const emailOk = isEmail(evt.email)
    const base = { createdAtMs: nowMs, email: evt.email || null, name: evt.name || null, amount: evt.amount, currency: evt.currency, status: 'received', emailSent: false }
    if (!emailOk) {
      tx.set(payRef, { ...base, status: 'no_email', code: null })
      return { ...base, status: 'no_email', code: null, fresh: true }
    }
    const code = generateCode(rng)
    const codeRef = db.doc(`inviteCodes/${code}`)
    if ((await tx.get(codeRef)).exists) throw new Error('code_collision') // 機率趨近於零；丟錯讓 BMC 重送
    tx.create(codeRef, { role: 'paid', maxUses: 1, usedCount: 0, usedBy: [], expireAtMs, createdAtMs: nowMs, createdBy: 'bmc', note: `bmc ${evt.id}`.slice(0, 30) })
    tx.set(payRef, { ...base, code, expireAtMs })
    return { ...base, code, expireAtMs, fresh: true }
  })
  if (rec.status === 'no_email') return { status: 'no_email' }
  if (rec.emailSent) return { status: 'duplicate' }
  const mail = buildEmail({ name: rec.name, code: rec.code, expireAtMs: rec.expireAtMs })
  await sendEmail({ to: rec.email, ...mail })
  await payRef.update({ emailSent: true, emailSentAtMs: nowMs })
  return { status: rec.fresh ? 'sent' : 'resent' }
}

/** 處理 donation.refunded：碼還沒兌換就刪除；已兌換只記錄。沒有對應的付款記錄就忽略 */
export const handleRefund = async (db, evt, { nowMs = Date.now() } = {}) => {
  const payRef = db.doc(`bmcPayments/${evt.id}`)
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(payRef)
    if (!snap.exists) return { status: 'unknown_payment' }
    const rec = snap.data()
    if (rec.status === 'refunded' || rec.status === 'refunded_used') return { status: 'duplicate' }
    let status = 'refunded'
    if (rec.code) {
      const codeRef = db.doc(`inviteCodes/${rec.code}`)
      const codeSnap = await tx.get(codeRef)
      if (codeSnap.exists) {
        if ((codeSnap.data().usedCount || 0) > 0) status = 'refunded_used'
        else tx.delete(codeRef)
      }
    }
    tx.update(payRef, { status, refundedAtMs: nowMs })
    return { status }
  })
}
