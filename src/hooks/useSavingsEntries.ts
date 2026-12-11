import { useEffect, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '../config/firebase'
import type { Uid } from '../types/group.ts'
import type { SavingsEntry } from '../types/savings.ts'

// 監聽某個儲蓄目標的存提款紀錄；載入前為 null，不排序。enabled 為 false 時不訂閱（P31：目標已有 savedAmount 就不用讀）
const useSavingsEntries = (uid: Uid, goalId: string, enabled = true) => {
  const [entries, setEntries] = useState<(SavingsEntry & { id: string })[] | null>(null)
  useEffect(() => {
    if (!enabled) return
    return onSnapshot(collection(db, 'users', uid, 'savingsGoals', goalId, 'entries'), snap => {
      setEntries(snap.docs.map(d => ({ id: d.id, ...d.data() }) as SavingsEntry & { id: string }))
    }, err => {
      console.error('Failed to load savings entries', err)
      setEntries([])
    })
  }, [uid, goalId, enabled])
  return entries
}

export default useSavingsEntries
