// 短暫提示（toast）的狀態：showToast(訊息) 後顯示 2.2 秒自動消失，連續呼叫會換成新訊息並重新計時。
// 搭配 components/Toast.tsx 顯示：const { toast, showToast } = useToast() → <Toast message={toast} />
import { useCallback, useEffect, useRef, useState } from 'react'

export const TOAST_MS = 2200

const useToast = () => {
  const [toast, setToast] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const showToast = useCallback((message: string) => {
    setToast(message)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(''), TOAST_MS)
  }, [])

  useEffect(() => () => clearTimeout(timer.current), [])

  return { toast, showToast }
}

export default useToast
