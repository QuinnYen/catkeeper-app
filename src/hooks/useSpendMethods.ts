import { useEffect, useState } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '../config/firebase'
import type { Uid } from '../types/group.ts'
import type { Stamp } from '../types/ledger.ts'

export interface SpendMethod {
  id: string
  name?: string
  type?: string
  createdAt?: Stamp
  [field: string]: unknown
}

// 監聽我的付款方式清單（不含內建現金）；載入前為 null，依建立時間排序
const useSpendMethods = (uid: Uid | null | undefined) => {
  const [methods, setMethods] = useState<SpendMethod[] | null>(null)
  useEffect(() => {
    if (!uid) return
    return onSnapshot(collection(db, 'users', uid, 'spendMethods'), snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }) as SpendMethod)
      data.sort((a, b) => (a.createdAt?.toMillis?.() ?? Infinity) - (b.createdAt?.toMillis?.() ?? Infinity))
      setMethods(data)
    }, err => {
      console.error('Failed to load spend methods', err)
      setMethods([])
    })
  }, [uid])
  return methods
}

export default useSpendMethods
