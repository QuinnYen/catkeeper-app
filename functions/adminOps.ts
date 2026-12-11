// 管理員操作（邀請碼的發放、管理，以及使用者權限的調整）。只有 plans/{uid}.role 是 admin 的人能呼叫（runAdminAction 檢查，
// 讀不到權限就當 free，所以出錯時是拒絕）。HTTP 端點 adminAction 在 index.js。規則與資料說明見私有文件（project-notes）。
import { randomInt } from 'node:crypto'
import type { Firestore } from 'firebase-admin/firestore'
import { MergeError } from './bind.ts'
import { getRole, normalizeRole } from './plan.ts'
import type { Role } from './plan.ts'
import { CODE_ALPHABET, CODE_LENGTH, GRANTABLE_ROLES, normalizeCode, formatCode } from './inviteCode.ts'

const DAY_MS = 24 * 3600 * 1000
export const DEFAULT_EXPIRE_DAYS = 30
const MAX_DATE_MS = 8.64e15 // JavaScript Date 能表示的最大值，只是避免存進顯示不出來的日期；到期日遠近由管理員自己決定
export const MAX_COUNT = 50 // 一次最多發幾組
export const MAX_USES = 1000
export const NOTE_MAX = 30
const LIST_LIMIT = 200

// field：哪個輸入不合法（role、count、maxUses、note、expire、code、uid），讓畫面能說清楚哪一欄要改
const bad = (field?: string) => new MergeError('invalid_request', 400, field ? { field } : {})
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max

/** 產生一組邀請碼（rng 可注入方便測試，預設用密碼學安全的亂數；randomInt 沒有取模偏差） */
export const generateCode = (rng: (max: number) => number = randomInt) => Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[rng(CODE_ALPHABET.length)]).join('')

/** 到期日：整數毫秒，必須在未來（遠近不限）；不合法丟 invalid_request */
export const checkExpire = (ms: unknown, nowMs: number): number => {
  if (typeof ms !== 'number' || !Number.isInteger(ms) || ms <= nowMs || ms > MAX_DATE_MS) throw bad('expire')
  return ms
}

/** 整理並驗證「發放」的輸入；沒給到期日就預設 30 天、沒給次數就是 1 */
export const parseCreateInput = (input: Record<string, unknown> | null | undefined, nowMs: number) => {
  const { role, count, maxUses = 1, expireAtMs, note } = (input ?? {}) as { role?: Role; count?: unknown; maxUses?: unknown; expireAtMs?: unknown; note?: unknown }
  if (!role || !GRANTABLE_ROLES.includes(role)) throw bad('role')
  if (!isInt(count, 1, MAX_COUNT)) throw bad('count')
  if (!isInt(maxUses, 1, MAX_USES)) throw bad('maxUses')
  if (note != null && (typeof note !== 'string' || note.length > NOTE_MAX)) throw bad('note')
  return {
    role, count, maxUses,
    expireAtMs: expireAtMs == null ? nowMs + DEFAULT_EXPIRE_DAYS * DAY_MS : checkExpire(expireAtMs, nowMs),
    note: (note as string | null | undefined)?.trim() || null,
  }
}

const ALREADY_EXISTS = 6

/** 發放：用 create() 寫入（碰到已存在的碼就重抽），回傳顯示格式的碼 */
export const createCodes = async (db: Firestore, { adminUid, input, nowMs = Date.now(), rng }: { adminUid: string; input: Record<string, unknown> | null | undefined; nowMs?: number; rng?: (max: number) => number }) => {
  const { role, count, maxUses, expireAtMs, note } = parseCreateInput(input, nowMs)
  const codes: string[] = []
  for (let i = 0; i < count; i += 1) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = generateCode(rng)
      try {
        await db.doc(`inviteCodes/${code}`).create({ role, maxUses, usedCount: 0, usedBy: [], expireAtMs, createdAtMs: nowMs, createdBy: adminUid, note })
        codes.push(formatCode(code))
        break
      } catch (e) {
        if ((e as { code?: number }).code !== ALREADY_EXISTS || attempt === 4) throw e
      }
    }
  }
  return { codes, role, maxUses, expireAtMs }
}

/** 管理：列出現有的邀請碼（新到舊，最多 200 筆；用完與過期的會在每日清除任務刪掉前一併列出） */
export const listCodes = async (db: Firestore) => {
  const snap = await db.collection('inviteCodes').orderBy('createdAtMs', 'desc').limit(LIST_LIMIT).get()
  return {
    codes: snap.docs.map((d) => {
      const c = d.data()
      return { code: formatCode(d.id), role: c.role, maxUses: c.maxUses, usedCount: c.usedCount || 0, expireAtMs: c.expireAtMs ?? null, createdAtMs: c.createdAtMs ?? null, note: c.note ?? null }
    }),
  }
}

/** 管理：改到期日與可用次數（次數不能低於已使用的次數） */
export const updateCode = async (db: Firestore, { code, expireAtMs, maxUses, nowMs = Date.now() }: { code: unknown; expireAtMs?: unknown; maxUses?: unknown; nowMs?: number }) => {
  const id = normalizeCode(code)
  if (!id || (expireAtMs == null && maxUses == null)) throw bad('code')
  if (expireAtMs != null) checkExpire(expireAtMs, nowMs)
  if (maxUses != null && !isInt(maxUses, 1, MAX_USES)) throw bad('maxUses')
  const ref = db.doc(`inviteCodes/${id}`)
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) throw new MergeError('code_not_found', 404)
    if (maxUses != null && (maxUses as number) < (snap.data()?.usedCount || 0)) throw new MergeError('max_uses_too_low', 409)
    const patch: Record<string, unknown> = {}
    if (expireAtMs != null) patch.expireAtMs = expireAtMs
    if (maxUses != null) patch.maxUses = maxUses
    tx.update(ref, patch)
  })
  return { ok: true }
}

/** 管理：刪除（不存在視為成功，重試安全） */
export const deleteCode = async (db: Firestore, { code }: { code: unknown }) => {
  const id = normalizeCode(code)
  if (!id) throw bad('code')
  await db.doc(`inviteCodes/${id}`).delete()
  return { ok: true }
}

/** 使用者：列出有特權（admin、vip、paid）的人，附名稱（暱稱優先，沒有就用 users 的名稱） */
export const listPlans = async (db: Firestore) => {
  const snap = await db.collection('plans').where('role', 'in', ['admin', 'vip', 'paid']).limit(LIST_LIMIT).get()
  const rows: { uid: string; role: Role; updatedAtMs: number | null; name?: string }[] = snap.docs.map((d) => ({ uid: d.id, role: normalizeRole(d.data().role), updatedAtMs: d.data().updatedAt?.toMillis?.() ?? null }))
  if (rows.length === 0) return { users: [] }
  const refs = rows.flatMap((r) => [db.doc(`users/${r.uid}/settings/profile`), db.doc(`users/${r.uid}`)])
  const docs = await db.getAll(...refs)
  rows.forEach((r, i) => {
    r.name = docs[i * 2].data()?.nickname || docs[i * 2 + 1].data()?.name || ''
  })
  const order: Record<string, number> = { admin: 0, vip: 1, paid: 2 }
  rows.sort((a, b) => order[a.role] - order[b.role] || (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0))
  return { users: rows }
}

/**
 * 調整某個使用者的權限（vip、paid、free）。不能改管理員（含自己），也不能設成 admin。
 * 設成 free 就是刪掉 plans 文件（沒有文件即 free）。
 */
export const setUserRole = async (db: Firestore, { adminUid, uid, role, nowMs = Date.now() }: { adminUid: string; uid: unknown; role: unknown; nowMs?: number }) => {
  if (typeof uid !== 'string' || !uid || uid.length > 128 || uid.includes('/') || !['vip', 'paid', 'free'].includes(role as string)) throw bad('uid')
  const ref = db.doc(`plans/${uid}`)
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (uid === adminUid || snap.data()?.role === 'admin') throw new MergeError('cannot_change_admin', 409)
    if (role === 'free') tx.delete(ref)
    else tx.set(ref, { role, updatedAt: new Date(nowMs), updatedBy: adminUid })
  })
  return { ok: true }
}

/** 分派：先確認呼叫者是管理員，再依 action 執行。action：createCodes、listCodes、updateCode、deleteCode、listPlans、setUserRole */
export const runAdminAction = async (db: Firestore, { callerUid, body, nowMs = Date.now(), rng }: { callerUid: string; body: Record<string, unknown> | null | undefined; nowMs?: number; rng?: (max: number) => number }) => {
  if ((await getRole(db, callerUid)) !== 'admin') throw new MergeError('forbidden', 403)
  const b = body ?? {}
  switch (b.action) {
    case 'createCodes': return createCodes(db, { adminUid: callerUid, input: b, nowMs, rng })
    case 'listCodes': return listCodes(db)
    case 'updateCode': return updateCode(db, { code: b.code, expireAtMs: b.expireAtMs, maxUses: b.maxUses, nowMs })
    case 'deleteCode': return deleteCode(db, { code: b.code })
    case 'listPlans': return listPlans(db)
    case 'setUserRole': return setUserRole(db, { adminUid: callerUid, uid: b.uid, role: b.role, nowMs })
    default: throw bad()
  }
}
