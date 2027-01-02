// 每個群組「已導入帳戶」的帳目筆數。快照帳戶上的 syncedCount 只算還沒匯入的，已匯入的另外向伺服器數（不下載帳目）。
// 數到之前（或離線數不到）是 undefined，畫面就不顯示。
import { useEffect, useState } from 'react'
import { collection, getCountFromServer, query, where } from 'firebase/firestore'
import { db } from '../../config/firebase'
import { useLedger } from './LedgerContext'
import { transactionsPath, snapshotAccountId } from './paths'

export const useImportedCounts = (groupIds: string[]) => {
  const { uid, ledger, accounts, sync } = useLedger()
  const [counts, setCounts] = useState<Record<string, number>>({})
  // 導入會改快照帳戶的筆數、同步可能刪掉已導入的帳目：兩者有變就重數
  const key = groupIds.map((id) => `${id}:${accounts.find((a) => a.id === snapshotAccountId(id))?.syncedCount ?? 0}`).join(',')

  useEffect(() => {
    if (!key || sync.syncing) return
    let cancelled = false
    const ids = key.split(',').map((k) => k.slice(0, k.lastIndexOf(':')))
    Promise.all(ids.map(async (id) => {
      const q = query(collection(db, ...transactionsPath(uid, ledger.id)), where('source.groupId', '==', id), where('source.detached', '==', true))
      return [id, (await getCountFromServer(q)).data().count] as const
    }))
      .then((list) => { if (!cancelled) setCounts(Object.fromEntries(list)) })
      .catch((e) => console.error('Failed to count imported rows', e))
    return () => { cancelled = true }
  }, [uid, ledger.id, key, sync.syncing])

  return counts
}
