// 離線排隊寫入：待同步筆數（顯示在頭像列），以及重新整理後才被拒絕的寫入偵測（啟動且上線後檢查一次）。
import { useEffect, useSyncExternalStore } from 'react'
import { readOutbox, subscribeOutbox } from '../features/ledger/outbox'
import { captureStartupOutbox, reconcileOutbox } from '../features/ledger/outboxReconcile'

// 沒有紀錄時回傳固定的 0，有紀錄回傳筆數（useSyncExternalStore 要求快照值穩定）
const snapshot = () => { try { return readOutbox(localStorage).length } catch { return 0 } }

export const usePendingCount = () => useSyncExternalStore(subscribeOutbox, snapshot, () => 0)

/** 登入後呼叫：記下上次留下的紀錄；上線時（含離線轉上線）檢查一次 */
export const useOutboxReconcile = (active: boolean) => {
  useEffect(() => {
    if (!active) return undefined
    captureStartupOutbox()
    let done = false
    const run = () => {
      if (done || !navigator.onLine) return
      done = true
      reconcileOutbox().catch((e) => { done = false; console.warn('outbox reconcile failed', e) })
    }
    run()
    window.addEventListener('online', run)
    return () => window.removeEventListener('online', run)
  }, [active])
}
