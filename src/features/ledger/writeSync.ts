// 帳目寫入的送出方式（P19 離線使用）。
// Firestore 離線時 batch.commit() 的 Promise 要等到連線、伺服器確認才完成，直接 await 會讓面板一直卡著。
// 本機快取會立刻更新畫面並把寫入排隊，所以離線時不等伺服器：先當作成功；連線後若被 rules 拒絕（本機的變更會被還原），
// 透過 onWriteFailed 通知畫面提示使用者。上線時照舊 await，失敗當場丟出錯誤（面板顯示「儲存失敗」）。
import type { WriteBatch } from 'firebase/firestore'
import { addToOutbox, removeFromOutbox, notifyOutbox, type OutboxCheck } from './outbox.ts'

type Listener = () => void
const listeners = new Set<Listener>()

/** 訂閱「離線期間送出的寫入，後來被伺服器拒絕」的通知；回傳取消訂閱 */
export const onWriteFailed = (cb: Listener) => {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

export const reportWriteFailed = (e: unknown) => {
  console.error('Queued write was rejected', e)
  listeners.forEach((cb) => cb())
}

const storage = (): Pick<Storage, 'getItem' | 'setItem'> | null => { try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null } }

/**
 * 送出 batch。checks：這個 batch 主要動到哪些文件（新增或刪除），離線時記進待送出紀錄（見 outbox.ts），重新整理後用來偵測被拒絕的寫入。
 * 離線時不等伺服器確認；上線時照舊 await。
 */
export const commitBatch = (batch: WriteBatch, checks: OutboxCheck[] = [], online: () => boolean = () => navigator.onLine): Promise<void> => {
  const p = batch.commit()
  if (online()) return p
  const store = storage()
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  if (store) { addToOutbox(store, { id, at: Date.now(), checks }); notifyOutbox() }
  const done = () => { if (store) { removeFromOutbox(store, id); notifyOutbox() } }
  p.then(done, (e) => { done(); reportWriteFailed(e) })
  return Promise.resolve()
}
