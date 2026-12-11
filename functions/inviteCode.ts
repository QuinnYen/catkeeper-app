// 邀請碼：兌換後把使用者的權限升到碼指定的等級（見 私有文件（project-notes））。
// 資料在 inviteCodes/{碼}（文件 id 就是正規化後的明碼；客戶端 rules 全拒，只有雲端函式讀寫）：
//   role（vip、paid）、maxUses、usedCount、usedBy（已兌換的 uid 陣列）、expireAtMs、createdAtMs、createdBy、note（選填）
// 碼用 12 個字元（32 種、去掉容易看錯的 I、O、0、1），約 60 位元，加上兌換端點的頻率限制，暴力猜碼不可行。
// 這個檔案放純函式與「接 db 參數」的交易，方便測試；HTTP 端點（redeemInviteCode）在 index.js。
import { MergeError } from './bind.ts'
import type { Firestore } from 'firebase-admin/firestore'
import { normalizeRole, isUpgrade, ROLES } from './plan.ts'
import type { Role } from './plan.ts'

export interface InviteCodeData { role: Role; maxUses: number; usedCount?: number; usedBy?: string[]; expireAtMs?: number }

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 12
// 可以用邀請碼發的權限：不含 admin（管理員只能用 shell 設定）與 free
export const GRANTABLE_ROLES: Role[] = ROLES.filter((r) => r !== 'admin' && r !== 'free')
// 用完最後一次後多留一天（管理頁還看得到），之後由每日清除任務刪掉
export const USED_UP_KEEP_MS = 24 * 3600 * 1000

/** 使用者輸入的碼整理成文件 id：去掉空白與連字號、轉大寫；格式不對回傳 null（含任何路徑字元） */
export const normalizeCode = (input: unknown) => {
  if (typeof input !== 'string') return null
  const code = input.replace(/[\s-]/g, '').toUpperCase()
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null
}

/** 顯示用：XXXX-XXXX-XXXX */
export const formatCode = (code: string) => code.match(/.{1,4}/g)!.join('-')

/**
 * 決定這次兌換的結果（純函式）。codeData 是邀請碼文件內容（沒有文件傳 null），currentRole 是兌換者目前的權限。
 * 回傳 { ok: true, role, usedUp } 或 { ok: false, error }。
 * 順序：不存在 → 碼本身不合法（發了 admin 等）→ 過期 → 用完 → 這個人已用過 → 不是升級（含管理員，不會被降級）
 */
export type RedeemError = 'code_not_found' | 'code_invalid' | 'code_expired' | 'code_used_up' | 'already_redeemed' | 'not_an_upgrade'
export const planRedeem = ({ codeData, uid, currentRole, nowMs }: { codeData: InviteCodeData | null | undefined; uid: string; currentRole: unknown; nowMs: number }): { ok: true; role: Role; usedUp: boolean } | { ok: false; error: RedeemError } => {
  if (!codeData) return { ok: false, error: 'code_not_found' }
  if (!GRANTABLE_ROLES.includes(codeData.role) || !(codeData.maxUses >= 1)) return { ok: false, error: 'code_invalid' }
  if (typeof codeData.expireAtMs === 'number' && codeData.expireAtMs <= nowMs) return { ok: false, error: 'code_expired' }
  const used = codeData.usedCount || 0
  if (used >= codeData.maxUses) return { ok: false, error: 'code_used_up' }
  if ((codeData.usedBy || []).includes(uid)) return { ok: false, error: 'already_redeemed' }
  if (!isUpgrade(currentRole, codeData.role)) return { ok: false, error: 'not_an_upgrade' }
  return { ok: true, role: codeData.role, usedUp: used + 1 >= codeData.maxUses }
}

const STATUS: Record<string, number> = { code_not_found: 404, code_invalid: 404, code_expired: 410, code_used_up: 410, already_redeemed: 409, not_an_upgrade: 409 }

/**
 * 兌換（單一交易：檢查、扣次數、寫權限同時成功或同時失敗，並發兌換最後一次名額時只有一個人成功）。
 * 失敗丟 MergeError（不扣次數）；成功回傳 { role }。
 */
export const redeemInviteCode = async (db: Firestore, { uid, code, nowMs = Date.now() }: { uid: string; code: unknown; nowMs?: number }) => {
  const id = normalizeCode(code)
  if (!id) throw new MergeError('code_not_found', 404)
  const codeRef = db.doc(`inviteCodes/${id}`)
  const planRef = db.doc(`plans/${uid}`)
  return db.runTransaction(async (tx) => {
    const [codeSnap, planSnap] = await Promise.all([tx.get(codeRef), tx.get(planRef)])
    const plan = planRedeem({
      codeData: codeSnap.exists ? (codeSnap.data() as InviteCodeData) : null,
      uid,
      currentRole: normalizeRole(planSnap.exists ? planSnap.data()?.role : null),
      nowMs,
    })
    if (!plan.ok) throw new MergeError(plan.error, STATUS[plan.error] ?? 400)
    const data = codeSnap.data() as InviteCodeData
    const patch: Record<string, unknown> = { usedCount: (data.usedCount || 0) + 1, usedBy: [...(data.usedBy || []), uid] }
    if (plan.usedUp) patch.expireAtMs = Math.min(data.expireAtMs ?? Infinity, nowMs + USED_UP_KEEP_MS)
    tx.update(codeRef, patch)
    tx.set(planRef, { role: plan.role, updatedAt: new Date(nowMs), updatedBy: 'invite' })
    return { role: plan.role }
  })
}
