// 使用者權限（admin、vip、paid、free）。資料在 plans/{uid}（欄位 role），客戶端只能讀自己的、不能寫；沒有文件就是 free。
// 各權限能做什麼見 私有文件（project-notes）。這個檔案只放純函式與「接 db 參數」的讀取，方便單元測試。

import type { Firestore } from 'firebase-admin/firestore'

export type Role = 'admin' | 'vip' | 'paid' | 'free'
export const ROLES: Role[] = ['admin', 'vip', 'paid', 'free']
export const DEFAULT_ROLE: Role = 'free'

// 高到低排序用的等級；不認得的值一律當 free
const RANK: Record<Role, number> = { free: 0, paid: 1, vip: 2, admin: 3 }

export const normalizeRole = (role: unknown): Role => (typeof role === 'string' && Object.hasOwn(RANK, role) ? (role as Role) : DEFAULT_ROLE)

/** 兩個權限取較高的（帳號合併用） */
export const higherRole = (a: unknown, b: unknown) => (RANK[normalizeRole(a)] >= RANK[normalizeRole(b)] ? normalizeRole(a) : normalizeRole(b))

/** target 是否比 current 高（邀請碼只升不降，同級也不算） */
export const isUpgrade = (current: unknown, target: unknown) => RANK[normalizeRole(target)] > RANK[normalizeRole(current)]

/** 收據辨識不限次數（個人與全站每日上限都不擋）：vip 以上 */
export const hasUnlimitedScan = (role: unknown) => RANK[normalizeRole(role)] >= RANK.vip

/** 匯出 CSV：paid 以上才行 */
export const hasCsvExport = (role: unknown) => RANK[normalizeRole(role)] >= RANK.paid

/**
 * 讀使用者權限。讀不到、讀取出錯或值不認得都當 free：權限只會放寬額度，出錯時取較嚴格的一邊
 */
export const getRole = async (db: Firestore, uid: string): Promise<Role> => {
  try {
    const snap = await db.doc(`plans/${uid}`).get()
    return snap.exists ? normalizeRole(snap.data()?.role) : DEFAULT_ROLE
  } catch (e) {
    console.error('getRole failed', e)
    return DEFAULT_ROLE
  }
}
