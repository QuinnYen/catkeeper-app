// Ko-fi webhook（贊助後自動寄 paid 邀請碼，見 docs/guides/permissions.md「贊助自動發碼」）。
// 這個檔案放純函式與「接 db／fetch 參數」的邏輯，方便測試；HTTP 端點（kofiWebhook）在 index.js。
// Ko-fi 的 webhook 是 form 編碼，欄位 data 裡放 JSON 字串；驗證靠內容裡的 verification_token（後台顯示的私密 token，不是簽章）。
// 流程：驗 token → 只處理 type 為 Donation 的一次性贊助 → 同一筆贊助只處理一次（以 kofi_transaction_id 為準）→
//   產生 1 次可用的 paid 邀請碼寫進 inviteCodes → 寄到贊助者 email。寄信失敗回 500；Ko-fi 是否會重送沒有文件說明，所以付款記錄與碼先寫入，
//   失敗的記錄（emailSent 為 false）可以在 Firestore Console 看到並人工補寄。Ko-fi 沒有退款事件，退款要人工處理。
import { createHash, timingSafeEqual } from 'node:crypto'
import { generateCode } from './adminOps.js'
import { formatCode } from './inviteCode.js'

const DAY_MS = 24 * 3600 * 1000
export const CODE_VALID_DAYS = 60

/** 驗證 verification_token：與後台的 token 相同。先各自雜湊再用定時比較（長度固定）；缺少一律失敗 */
export const verifyToken = (given, secret) => {
  if (!secret || typeof given !== 'string' || !given) return false
  const h = (v) => createHash('sha256').update(v).digest()
  return timingSafeEqual(h(given), h(secret))
}

/** 取出 Ko-fi 的內容：form 欄位 data 是 JSON 字串（也容忍已經是物件）；解析失敗回傳 null */
export const parseBody = (body) => {
  try {
    const raw = body?.data
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw
    return obj && typeof obj === 'object' ? obj : null
  } catch {
    return null
  }
}

/** 付款文件 id：kofi_transaction_id 只留安全字元；沒有就用 message_id；都沒有回 null */
export const paymentDocId = (data) => {
  const raw = String(data?.kofi_transaction_id || data?.message_id || '')
  const id = raw.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 100)
  return id || null
}

/** 把 Ko-fi 的內容整理成要用的欄位；只處理一次性贊助（type 為 Donation 且不是訂閱款項），其他回傳 null */
export const parseEvent = (data) => {
  if (!data || data.type !== 'Donation' || data.is_subscription_payment === true) return null
  const id = paymentDocId(data)
  if (!id) return null
  const amount = Number.parseFloat(data.amount)
  return {
    id,
    email: typeof data.email === 'string' ? data.email.trim() : '',
    name: typeof data.from_name === 'string' ? data.from_name.slice(0, 60) : '',
    amount: Number.isFinite(amount) ? amount : null,
    currency: typeof data.currency === 'string' ? data.currency : null,
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const isEmail = (s) => typeof s === 'string' && s.length <= 254 && EMAIL_RE.test(s)

/** 客服信箱與贊助頁網址（寫在信裡） */
export const SUPPORT_EMAIL = 'support.acorn487@aleeas.com'
export const SUPPORT_PAGE_URL = 'https://catkeeper.org/support'

/** 跳脫 HTML 特殊字元（贊助者名字是外部輸入，放進 HTML 前一定要跳脫） */
export const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang TC', 'Microsoft JhengHei', Arial, sans-serif"

/** 一段語言的內容（標題、說明、邀請碼色塊、按鈕、備註）。全部用 inline style 與 table，不用圖片與 JavaScript */
const htmlSection = ({ lang, title, intro, codeLabel, shown, bullets, button, thanks }) => `
        <tr><td lang="${lang}" style="padding:28px 28px 8px 28px;font-family:${FONT};color:#1b2a41;">
          <div style="font-size:22px;line-height:1.4;font-weight:700;margin:0 0 10px 0;">${title}</div>
          <div style="font-size:15px;line-height:1.7;margin:0 0 18px 0;">${intro}</div>
          <div style="font-size:12px;color:#5a667a;margin:0 0 6px 0;">${codeLabel}</div>
          <div style="background-color:#fff4ec;border:2px solid #d9540a;border-radius:10px;padding:16px 12px;text-align:center;margin:0 0 18px 0;">
            <span style="font-family:'SFMono-Regular',Menlo,Consolas,'Courier New',monospace;font-size:28px;line-height:1.2;font-weight:700;letter-spacing:3px;color:#1b2a41;user-select:all;-webkit-user-select:all;">${shown}</span>
          </div>
          <div style="margin:0 0 18px 0;text-align:center;">
            <a href="${SUPPORT_PAGE_URL}" style="display:inline-block;background-color:#d9540a;color:#ffffff;text-decoration:none;font-size:16px;font-weight:700;line-height:1;padding:14px 28px;border-radius:8px;">${button}</a>
          </div>
          <ul style="font-size:13px;line-height:1.7;color:#3b475a;margin:0 0 14px 0;padding:0 0 0 18px;">${bullets.map((x) => `<li style="margin:0 0 4px 0;">${x}</li>`).join('')}</ul>
          <div style="font-size:14px;line-height:1.6;margin:0 0 8px 0;">${thanks}</div>
        </td></tr>`

/** 寄給贊助者的歡迎信（HTML 版）：色塊顯示邀請碼（可整段選取），按鈕連到贊助頁；顏色都明確指定，深色模式被反轉時仍然讀得到 */
const buildHtml = ({ name, shown, date }) => {
  const n = escapeHtml(name)
  const mail = escapeHtml(SUPPORT_EMAIL)
  const url = escapeHtml(SUPPORT_PAGE_URL)
  const zh = htmlSection({
    lang: 'zh-Hant',
    title: `${n ? `${n}，` : ''}歡迎加入貓掌櫃！`,
    intro: '謝謝你的贊助，有你的支持，貓掌櫃才能一直維護下去。這是你的付費用戶邀請碼，兌換後就是永久的付費用戶，可以使用更多收據辨識次數與匯出 CSV。',
    codeLabel: '你的邀請碼',
    shown,
    button: '開啟貓掌櫃兌換',
    bullets: [
      `這組邀請碼只能使用一次，請在 ${date} 前兌換。`,
      `兌換方式：登入貓掌櫃，點頭像選單的「贊助」，在最下方輸入邀請碼（或直接開 <a href="${url}" style="color:#b8460a;">${url}</a>）。`,
      `遇到問題，或沒有收到預期的權限，請寄信到 <a href="mailto:${mail}" style="color:#b8460a;">${mail}</a>。`,
    ],
    thanks: '再次感謝你！<br>貓掌櫃 CatKeeper',
  })
  const en = htmlSection({
    lang: 'en',
    title: `${n ? `Hi ${n}, w` : 'W'}elcome to CatKeeper!`,
    intro: 'Thank you for your support. Because of people like you, CatKeeper can keep growing. Here is your invite code. Once redeemed, your account becomes a paid member for good, with more receipt scans and CSV export.',
    codeLabel: 'Your invite code',
    shown,
    button: 'Open CatKeeper to redeem',
    bullets: [
      `The code can be used once. Please redeem it before ${date}.`,
      `To redeem: sign in to CatKeeper, choose "Support" in the avatar menu, and enter the code at the bottom (or open <a href="${url}" style="color:#b8460a;">${url}</a>).`,
      `If you run into any problem, or your account does not look upgraded, email <a href="mailto:${mail}" style="color:#b8460a;">${mail}</a>.`,
    ],
    thanks: 'Thank you again!<br>CatKeeper',
  })
  return `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>貓掌櫃 歡迎你的加入</title></head>
<body style="margin:0;padding:0;background-color:#eef1f5;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#eef1f5;">你的邀請碼：${shown} / Your invite code: ${shown}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#eef1f5;">
    <tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#ffffff;border-radius:12px;border:1px solid #c5ccd6;">
        <tr><td style="background-color:#1b2a41;border-radius:12px 12px 0 0;padding:16px 28px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;">貓掌櫃 CatKeeper</td></tr>${zh}
        <tr><td style="padding:0 28px;"><div style="border-top:1px solid #c5ccd6;height:1px;line-height:1px;font-size:1px;">&nbsp;</div></td></tr>${en}
        <tr><td style="padding:8px 28px 24px 28px;font-family:${FONT};font-size:12px;line-height:1.6;color:#7a8699;">這是一封自動寄出的通知信，請勿直接回覆。 / This is an automated message, please do not reply to it.</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`
}

/** 寄給贊助者的歡迎信（純文字，中英文各一段） */
export const buildEmail = ({ name, code, expireAtMs }) => {
  const shown = formatCode(code)
  const date = new Date(expireAtMs + 8 * 3600 * 1000).toISOString().slice(0, 10)
  return {
    subject: '貓掌櫃 歡迎你的加入',
    html: buildHtml({ name, shown, date }),
    text: [
      `${name ? `${name}，` : ''}歡迎加入貓掌櫃！`,
      '',
      '謝謝你的贊助，有你的支持，貓掌櫃才能一直維護下去。',
      '這是你的付費用戶邀請碼，兌換後就是永久的付費用戶，可以使用更多收據辨識次數與匯出 CSV：',
      '',
      `    ${shown}`,
      '',
      `・這組邀請碼只能使用一次，請在 ${date} 前兌換。`,
      `・兌換方式：登入貓掌櫃，點頭像選單的「贊助」，在最下方輸入邀請碼（也可以直接開 ${SUPPORT_PAGE_URL}）。`,
      `・兌換遇到問題，或沒有收到預期的權限，請寄信到 ${SUPPORT_EMAIL}，我們會盡快回覆。`,
      '',
      '再次感謝你！',
      '貓掌櫃 CatKeeper',
      '',
      '------------------------------',
      '',
      `${name ? `Hi ${name}, w` : 'W'}elcome to CatKeeper!`,
      '',
      'Thank you for your support. Because of people like you, CatKeeper can keep growing.',
      'Here is your invite code. Once redeemed, your account becomes a paid member for good, with more receipt scans and CSV export:',
      '',
      `    ${shown}`,
      '',
      `- The code can be used once. Please redeem it before ${date}.`,
      `- To redeem: sign in to CatKeeper, choose "Support" in the avatar menu, and enter the code at the bottom (or open ${SUPPORT_PAGE_URL} directly).`,
      `- If you run into any problem, or your account does not look upgraded, email us at ${SUPPORT_EMAIL}.`,
      '',
      'Thank you again!',
      'CatKeeper',
    ].join('\n'),
  }
}

/** Resend 回這些狀態碼＝請求內容本身被拒（地址不合法等），重送也不會成功；401/403/429 是金鑰、網域、額度問題，不算 */
const REJECT_STATUS = new Set([400, 422])

/** 透過 Resend 寄信（REST）。失敗丟錯；內容被拒（400、422）的錯誤帶 rejected: true，其餘讓呼叫端回 500 */
export const sendWithResend = async ({ apiKey, from, to, subject, text, html, fetchImpl = fetch }) => {
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ from, to: [to], subject, text, ...(html ? { html } : {}) }),
  })
  if (!res.ok) {
    const err = new Error(`resend ${res.status}`)
    if (REJECT_STATUS.has(res.status)) {
      err.rejected = true
      // Resend 的錯誤內容只有 name、message（說明哪個欄位不合格），只留這兩個
      const body = typeof res.json === 'function' ? await res.json().catch(() => null) : null
      err.detail = [body?.name, body?.message].filter((x) => typeof x === 'string').join(': ').slice(0, 200)
    }
    throw err
  }
}

/**
 * 處理一次性贊助。回傳 { status }：
 *  - 'sent'：新的贊助，已產生碼並寄出；'resent'：重送時補寄；'duplicate'：已處理過；'no_email'：沒有可用的 email（已記錄，要人工處理）
 * 'email_rejected'：Resend 認為收件地址等內容不合法（重送也沒用），記錄在付款文件（emailError），回 200，要人工處理。
 * 其他寄信失敗會丟錯（呼叫端回 500）；碼與付款記錄已先寫入，重送（若有）時沿用。
 */
export const handleDonation = async (db, evt, { nowMs = Date.now(), rng, sendEmail }) => {
  const payRef = db.doc(`kofiPayments/${evt.id}`)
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
    if ((await tx.get(codeRef)).exists) throw new Error('code_collision') // 機率趨近於零；丟錯回 500
    tx.create(codeRef, { role: 'paid', maxUses: 1, usedCount: 0, usedBy: [], expireAtMs, createdAtMs: nowMs, createdBy: 'kofi', note: `kofi ${evt.id}`.slice(0, 30) })
    tx.set(payRef, { ...base, code, expireAtMs })
    return { ...base, code, expireAtMs, fresh: true }
  })
  if (rec.status === 'no_email') return { status: 'no_email' }
  if (rec.status === 'email_rejected') return { status: 'email_rejected' }
  if (rec.emailSent) return { status: 'duplicate' }
  const mail = buildEmail({ name: rec.name, code: rec.code, expireAtMs: rec.expireAtMs })
  try {
    await sendEmail({ to: rec.email, ...mail })
  } catch (e) {
    if (!e?.rejected) throw e
    await payRef.update({ status: 'email_rejected', emailError: e.detail || e.message })
    return { status: 'email_rejected' }
  }
  await payRef.update({ emailSent: true, emailSentAtMs: nowMs })
  return { status: rec.fresh ? 'sent' : 'resent' }
}
