import { useEffect, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '../config/firebase'

// 監聽某個儲蓄目標的存提款紀錄；載入前為 null，不排序。enabled 為 false 時不訂閱（P31：目標已有 savedAmount 就不用讀）
const useSavingsEntries = (uid, goalId, enabled = true) => {
  const [entries, setEntries] = useState(null)
  useEffect(() => {
    if (!enabled) return
    return onSnapshot(collection(db, 'users', uid, 'savingsGoals', goalId, 'entries'), snap => {
      setEntries(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    }, err => {
      console.error('Failed to load savings entries', err)
      setEntries([])
    })
  }, [uid, goalId, enabled])
  return entries
}

export default useSavingsEntries
