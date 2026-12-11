import type { Uid } from '../../types/group.ts'
import type { Transaction } from '../../types/ledger.ts'
// 統計頁趨勢圖用的「過去月份帳目」快取：同一次使用（頁面不重新整理）內，離開統計頁再回來不用重讀前幾個月。
// 帳目有任何寫入就要失效（saveTransaction、群組同步、固定收支、永久刪除旅程…都會呼叫 invalidateMonthCache），
// 另外有存活時間當保險（別的裝置、雲端函式的寫入看不到）。key 的格式見 hooks.ts 的 useMonthsOnce。
export const MONTH_CACHE_MS = 5 * 60 * 1000

const store = new Map<string, { at: number; docs: Transaction[] }>() // key -> { at, docs }
const prefix = (uid: Uid, ledgerId: string) => `${uid}/${ledgerId}/`

export const monthCacheKey = (uid: Uid, ledgerId: string, startDay: number, monthKey: string) => `${prefix(uid, ledgerId)}${startDay}/${monthKey}`

export const getCachedMonth = (key: string, now = Date.now()) => {
  const hit = store.get(key)
  if (!hit) return null
  if (now - hit.at >= MONTH_CACHE_MS) {
    store.delete(key)
    return null
  }
  return hit.docs
}

export const setCachedMonth = (key: string, docs: Transaction[], now = Date.now()) => { store.set(key, { at: now, docs }) }

// 這個帳本的帳目有寫入：清掉它所有月份的快取（不影響別的帳本）
export const invalidateMonthCache = (uid: Uid, ledgerId: string) => {
  const p = prefix(uid, ledgerId)
  for (const key of [...store.keys()]) if (key.startsWith(p)) store.delete(key)
}

export const clearMonthCache = () => store.clear()
