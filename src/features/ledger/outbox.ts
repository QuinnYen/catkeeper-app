// 離線排隊寫入的簡易紀錄（P19 2c）：離線時送出的每個 batch 記一筆到 localStorage，伺服器確認或拒絕時移除。
// 兩個用途：(1) 待同步筆數顯示在頭像列；(2) 重新整理後才被 rules 拒絕的寫入偵測——原本的 Promise 已隨頁面消失，
// 啟動後若紀錄還在，等上線並把排隊的寫入送完後，逐一檢查「新增」的文件是否真的存在於伺服器、「刪除」的文件是否真的不見了，
// 不符就是被拒絕（本機的變更已還原），通知使用者。這是最佳努力的偵測：只檢查新增與刪除，編輯（覆寫既有文件）無法判斷。
export type OutboxCheck = { path: string; op: 'create' | 'delete' }
export interface OutboxEntry { id: string; at: number; checks: OutboxCheck[] }
interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }

export const OUTBOX_KEY = 'cs_outbox_v1'
const MAX_ENTRIES = 200 // 異常堆積時的保險，最舊的先丟

const read = (s: Store): OutboxEntry[] => {
  try {
    const v = JSON.parse(s.getItem(OUTBOX_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((e) => e && typeof e.id === 'string' && Array.isArray(e.checks)) : []
  } catch { return [] }
}
const write = (s: Store, list: OutboxEntry[]) => { try { s.setItem(OUTBOX_KEY, JSON.stringify(list.slice(-MAX_ENTRIES))) } catch { /* 存不了就算了 */ } }

export const readOutbox = (s: Store) => read(s)
export const addToOutbox = (s: Store, entry: OutboxEntry) => write(s, [...read(s), entry])
export const removeFromOutbox = (s: Store, id: string) => write(s, read(s).filter((e) => e.id !== id))
export const clearOutbox = (s: Store) => write(s, [])

/** 找出被拒絕的 batch：新增的文件不在伺服器、或刪除的文件還在。existsOnServer 查不到結果（丟錯）的檢查略過，不算被拒絕 */
export const findRejected = async (entries: OutboxEntry[], existsOnServer: (path: string) => Promise<boolean>): Promise<OutboxEntry[]> => {
  const rejected: OutboxEntry[] = []
  for (const e of entries) {
    let bad = false
    for (const c of e.checks) {
      try {
        const exists = await existsOnServer(c.path)
        if ((c.op === 'create' && !exists) || (c.op === 'delete' && exists)) { bad = true; break }
      } catch { /* 查不到就不判斷 */ }
    }
    if (bad) rejected.push(e)
  }
  return rejected
}

// ---- 訂閱（待同步筆數）----
const listeners = new Set<() => void>()
export const subscribeOutbox = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb) } }
export const notifyOutbox = () => listeners.forEach((l) => l())
