// 下拉選單、浮動面板（沒有 BackClose 的那種）：開著的時候按 Esc 關閉。enabled 為 false（沒開）時不監聽。
// 彈出頁（有 BackClose）的 Esc 由 hooks/useBackClose.ts 處理，不要重複用。
import { useEffect, useRef } from 'react'

export const useEscClose = (onClose: () => void, enabled: boolean) => {
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose })
  useEffect(() => {
    if (!enabled) return undefined
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) closeRef.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled])
}
