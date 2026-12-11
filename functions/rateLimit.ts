// 簡單的頻率限制（固定時間窗）：計數存在 Firestore（rateLimits/{key}），雲端函式的多個實例共用；客戶端 rules 全部拒絕。
// 用在沒有登入就能呼叫的端點（目前是 guestLogin）。限制是「擋腳本大量亂打」，不是帳號安全機制：
// 失敗時放行（Firestore 出問題不能讓正常使用者進不來），限制值要寬鬆到不會誤擋一群朋友同時用邀請連結加入。
import { createHash } from 'node:crypto'
import type { Firestore } from 'firebase-admin/firestore'

export interface WindowState { start: number; count: number }

/**
 * 固定時間窗的下一個狀態。state 是 { start, count } 或 null；now、windowMs 單位毫秒。
 * 時間窗過了（或時鐘倒退）就重新開始；窗內次數到上限就拒絕並回傳還要等多久。
 * @returns { allowed, state, retryAfterMs }
 */
export const nextWindowState = ({ state, now, limit, windowMs }: { state: WindowState | null | undefined; now: number; limit: number; windowMs: number }) => {
  const fresh = !state || typeof state.start !== 'number' || typeof state.count !== 'number' || now < state.start || now - state.start >= windowMs
  if (fresh) return { allowed: true, state: { start: now, count: 1 }, retryAfterMs: 0 }
  if (state.count >= limit) return { allowed: false, state, retryAfterMs: state.start + windowMs - now }
  return { allowed: true, state: { start: state.start, count: state.count + 1 }, retryAfterMs: 0 }
}

/**
 * 用戶端 IP：優先取 X-Forwarded-For 的最後一個。Cloud Run 會把實際連線的 IP 加在最後，前面的是用戶端自己填的，可以偽造。
 * 沒有就用 req.ip，再沒有就 'unknown'（所有這類請求共用一個計數，所以限制值要夠寬）。
 */
export const clientIpFrom = ({ forwardedFor, ip }: { forwardedFor?: unknown; ip?: string | null }) => {
  const last = typeof forwardedFor === 'string' ? forwardedFor.split(',').map((s) => s.trim()).filter(Boolean).at(-1) : null
  return last || ip || 'unknown'
}

// 不存原始 IP：雜湊後只留前 24 個十六進位字元
export const hashIp = (ip: unknown) => createHash('sha256').update(String(ip)).digest('hex').slice(0, 24)

// Firestore 文件 id：只含英數與底線
export const limitKey = (...parts: unknown[]) => parts.map((p) => String(p).replace(/[^A-Za-z0-9_]/g, '')).join('_')

/**
 * 檢查並計數一次（在 Firestore transaction 內）。回傳 { allowed, retryAfterMs }。
 * 文件帶 expireAt，之後可以在 Firestore 設 TTL 政策自動清除過期文件（沒設也只是文件慢慢累積，不影響功能）。
 */
export const checkRateLimit = async (db: Firestore, { key, limit, windowMs, now = Date.now() }: { key: string; limit: number; windowMs: number; now?: number }) => {
  const ref = db.doc(`rateLimits/${key}`)
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const r = nextWindowState({ state: snap.exists ? (snap.data() as WindowState) : null, now, limit, windowMs })
    if (r.allowed) tx.set(ref, { ...r.state, expireAt: new Date(r.state.start + windowMs * 2) })
    return { allowed: r.allowed, retryAfterMs: r.retryAfterMs }
  })
}
