// functions 測試共用的假物件轉型（只給測試用，不會編進部署用的 lib/）。
// 測試裡的假 fetch、假 Firestore 只實作用到的那幾個方法，轉成真正的型別才能傳進被測函式。
import type { Firestore } from 'firebase-admin/firestore'

import type { Doc } from '../../scripts/tests/helpers/loose.ts'

export { loose, type Doc } from '../../scripts/tests/helpers/loose.ts'

/** 假的 fetch：測試只看網址與請求內容，回傳 { ok, status, json() } 這類最小物件 */
export const asFetch = (fn: (url: string, init: { method?: string; body?: unknown; headers?: Record<string, string> }) => unknown) => fn as unknown as typeof fetch
/** 假的 Firestore：只實作被測函式用到的方法 */
export const asDb = <T>(fake: T) => fake as unknown as Firestore & T

/** 記憶體版的文件庫：get 直接回傳文件（測試確定存在才讀），省去到處加 ! */
export type Store = Omit<Map<string, Doc>, 'get'> & { get(key: string): Doc }
export const newStore = () => new Map<string, Doc>() as unknown as Store
