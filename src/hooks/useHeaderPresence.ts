// 目前畫面上有沒有「頭像列」（UserHeader）：有的話離線狀態顯示在頭像列上，不需要再顯示最上方的橫幅（OfflineBanner）。
import { useEffect, useSyncExternalStore } from 'react'

let count = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb) } }

/** 頭像列掛上時呼叫（卸載時自動取消） */
export const useRegisterHeader = () => {
  useEffect(() => {
    count++
    emit()
    return () => { count--; emit() }
  }, [])
}

/** 畫面上是否有頭像列 */
export const useHasHeader = () => useSyncExternalStore(subscribe, () => count > 0, () => false)
