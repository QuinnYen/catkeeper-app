import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../config/firebase'
import type { Uid } from '../types/group.ts'

// 我的權限：admin、vip、paid、free（說明見私有文件 project-notes）。資料在 plans/{uid}，只有後端能寫；
// 沒有文件、尚未載入、讀取失敗都當 free（載入中先顯示 free，不會因此多給權限；實際放寬額度的判斷在後端）。
// enabled 為 false（沒登入或是訪客）時不訂閱
const ROLES = ['admin', 'vip', 'paid', 'free']

// { role, ready }：ready 是第一次回應（成功或失敗）之後才 true；不訂閱時（訪客、沒登入）直接是 true。給要區分「載入中」與「免費」的畫面用
export const usePlanState = (uid: Uid | undefined, enabled = true) => {
  const [state, setState] = useState<{ role: string; loadedFor: Uid | null }>({ role: 'free', loadedFor: null })
  useEffect(() => {
    if (!uid || !enabled) return
    return onSnapshot(doc(db, 'plans', uid), (snap) => {
      const r = snap.exists() ? snap.data().role : null
      setState({ role: ROLES.includes(r) ? r : 'free', loadedFor: uid })
    }, (err) => {
      console.error('Failed to load plan', err)
      setState({ role: 'free', loadedFor: uid })
    })
  }, [uid, enabled])
  const subscribed = !!uid && enabled
  return { role: subscribed ? state.role : 'free', ready: !subscribed || state.loadedFor === uid }
}

const usePlan = (uid: Uid | undefined, enabled = true) => usePlanState(uid, enabled).role

export default usePlan
