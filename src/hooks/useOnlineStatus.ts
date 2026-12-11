// 是否在線上：用瀏覽器的 online／offline 事件。
// 只代表「裝置有沒有網路」，不保證連得到伺服器；Firestore 離線時寫入會自動排隊（見 config/firebase.ts）
import { useSyncExternalStore } from 'react'

const subscribe = (cb: () => void) => {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb) }
}

export default function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true)
}
