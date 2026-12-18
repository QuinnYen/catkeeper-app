// 啟動後檢查「上一次離線排隊、但頁面已重新整理」的寫入有沒有被伺服器拒絕（見 outbox.ts）。
// 只在上線時做：先等本機排隊的寫入全部送完（waitForPendingWrites），再逐一用伺服器確認新增與刪除的結果。
import { doc, getDocFromServer, waitForPendingWrites } from 'firebase/firestore'
import { db } from '../../config/firebase'
import { readOutbox, removeFromOutbox, findRejected, notifyOutbox, type OutboxEntry } from './outbox.ts'
import { reportWriteFailed } from './writeSync.ts'

let startupEntries: OutboxEntry[] | null = null // 這次載入時就在的紀錄（都是上一次留下的，本次的寫入有自己的 Promise 處理）

/** 載入時呼叫一次：記下上次留下的紀錄 */
export const captureStartupOutbox = () => { if (startupEntries === null) startupEntries = readOutbox(localStorage) }

/** 回傳被拒絕的 batch 數；沒有上次留下的紀錄就什麼都不做 */
export const reconcileOutbox = async (): Promise<number> => {
  captureStartupOutbox()
  const entries = startupEntries ?? []
  startupEntries = []
  if (entries.length === 0) return 0
  await waitForPendingWrites(db)
  const rejected = await findRejected(entries, async (path) => (await getDocFromServer(doc(db, path))).exists())
  // 只清掉上次留下的紀錄（本次新增的紀錄各自在 Promise 完成時移除）
  for (const e of entries) removeFromOutbox(localStorage, e.id)
  notifyOutbox()
  if (rejected.length > 0) reportWriteFailed(new Error(`${rejected.length} queued writes were rejected after reload`))
  return rejected.length
}
