import type { Uid } from '../../types/group.ts'
import type { StorageLike } from '../../types/merge.ts'
// 匯率頁只存本機的偏好（localStorage，不同步）：每個帳本目前選的旅程；沒選旅程（或訪客）時的換算列與實付幣別。
// storage 由呼叫端傳入（瀏覽器用 localStorage），讀寫失敗（無痕模式、容量滿）一律靜默忽略。
const tripKey = (uid: Uid, ledgerId: string) => `cs-fx-trip:${uid}:${ledgerId}`
const calcKey = (uid: Uid) => `cs-fx-calc:${uid}`

export const readCurrentTripId = (storage: StorageLike, uid: Uid, ledgerId: string) => {
  try {
    return storage.getItem(tripKey(uid, ledgerId)) || null
  } catch {
    return null
  }
}

// tripId 是 null 代表「不選旅程」
export const writeCurrentTripId = (storage: StorageLike, uid: Uid, ledgerId: string, tripId: string | null) => {
  try {
    if (tripId) storage.setItem(tripKey(uid, ledgerId), tripId)
    else storage.removeItem(tripKey(uid, ledgerId))
  } catch { /* 存不了就不記 */ }
}

// 管理旅程頁的排序（每個使用者一份）；值由呼叫端用 trips.ts 的 normalizeTripSort 檢查
const sortKey = (uid: Uid) => `cs-fx-trip-sort:${uid}`
export const readTripSort = (storage: StorageLike, uid: Uid) => {
  try {
    return storage.getItem(sortKey(uid)) || null
  } catch {
    return null
  }
}
export const writeTripSort = (storage: StorageLike, uid: Uid, sort: string) => {
  try {
    storage.setItem(sortKey(uid), sort)
  } catch { /* 存不了就不記 */ }
}

// { rows?, pay? }；壞掉的內容回 {}
export interface LocalCalc { rows?: string[]; pay?: string }

export const readLocalCalc = (storage: StorageLike, uid: Uid): LocalCalc => {
  try {
    const v = JSON.parse(storage.getItem(calcKey(uid)) ?? 'null')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

export const writeLocalCalc = (storage: StorageLike, uid: Uid, patch: LocalCalc) => {
  try {
    storage.setItem(calcKey(uid), JSON.stringify({ ...readLocalCalc(storage, uid), ...patch }))
  } catch { /* 同上 */ }
}
