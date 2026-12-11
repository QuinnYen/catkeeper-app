// 點入口（或滑過、按下）的瞬間，先開始讀目標功能頁會訂閱的資料（P31 後續：縮短「載入中」）。
// 做法：用和各頁完全相同的查詢開即時訂閱（onSnapshot）但不處理結果，保持 10 秒再放掉。
// Firestore SDK 會把相同的查詢併成同一個監聽，頁面真的掛載、訂閱同一個查詢時，直接拿到已經到的資料，不用再等一趟伺服器來回。
// 只預取「進頁面第一眼一定要有」的集合（不含帳目），沒讀到、讀失敗都不影響頁面自己的訂閱。
import { collection, doc, onSnapshot, type DocumentReference, type Query } from 'firebase/firestore'
import { db } from '../../config/firebase'
import { ledgersPath, accountsPath, categoriesPath, tripsPath } from '../ledger/paths.ts'
import { readActiveLedgerId } from '../ledger/prefs.ts'
import { fxSettingsPath } from '../fx/paths.ts'
import type { Uid } from '../../types/group.ts'
import type { SessionUser } from '../../types/session.ts'

type Ref = Query | DocumentReference

const HOLD_MS = 10 * 1000
const held = new Map<string, ReturnType<typeof setTimeout>>() // key -> 放掉的計時器；同一個功能 10 秒內不重複開

// 文件與查詢兩種參照的 onSnapshot 多載不同，TypeScript 要分開呼叫（行為一樣）
const hold = (refs: Ref[]) => {
  const offs = refs.map((ref) => (ref.type === 'document' ? onSnapshot(ref, () => {}, () => {}) : onSnapshot(ref, () => {}, () => {})))
  return () => offs.forEach((off) => off())
}

// 這個功能頁要預取哪些參照（純函式，方便測試）。ledgerId 是本機記的上次帳本；沒有就只預取帳本清單。
export const prefetchRefs = (feature: string, uid: Uid, ledgerId: string | null | undefined): Ref[] => {
  const ledgerRefs = (): Ref[] => [
    collection(db, ...ledgersPath(uid)),
    ...(ledgerId ? [collection(db, ...accountsPath(uid, ledgerId)), collection(db, ...categoriesPath(uid, ledgerId)), collection(db, ...tripsPath(uid, ledgerId))] : []),
  ]
  if (feature === 'ledger') return ledgerRefs()
  if (feature === 'fx') return [...ledgerRefs(), doc(db, ...fxSettingsPath(uid))]
  if (feature === 'goals') return [collection(db, 'users', uid, 'savingsGoals')]
  return [] // split：群組清單 App 一登入就訂閱了；home 沒有資料要等
}

export const prefetchFeature = (feature: string, user: SessionUser | null | undefined) => {
  if (!user || user.guest) return
  const key = `${user.uid}/${feature}`
  if (held.has(key)) return
  let refs: Ref[]
  try { refs = prefetchRefs(feature, user.uid, readActiveLedgerId(localStorage, user.uid)) } catch { return }
  if (refs.length === 0) return
  const release = hold(refs)
  held.set(key, setTimeout(() => { release(); held.delete(key) }, HOLD_MS))
}

// 入口元件（首頁票券、側欄、功能切換面板）共用的事件：滑過或按下就預取；鎖住的（訪客用不到）不預取
export const prefetchHandlers = (id: string, locked: boolean, user: SessionUser | null | undefined) => {
  const go = () => { if (!locked) prefetchFeature(id, user) }
  return { onPointerEnter: go, onPointerDown: go }
}
