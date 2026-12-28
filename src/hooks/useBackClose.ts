// 手機的「上一頁」（返回鍵、側滑返回）關閉彈出頁，而不是去控制背景的頁面。
// 彈出頁打開時多推一筆瀏覽記錄；使用者按返回就退掉這一筆，我們趁機把彈出頁關掉，背景頁面不動。
// 彈出頁是用按鈕（X、儲存）關的，就把多推的那一筆拿掉，不然返回要多按一次。
// 多層彈出頁（記帳面板裡再開幣別選單）各自推一筆，返回時由內往外一層一層關。
// 電腦鍵盤的 Esc 等同按返回：只有最上面那一層（瀏覽記錄最上面那筆是自己的）會回應，所以多層時也是由內往外關。
// 彈出頁關閉的同時如果馬上換頁（navigate），當下最上面那一筆已不是我們的，就不處理（換頁時請用 replace 蓋掉它）。
import { useEffect, useRef } from 'react'

// Modal（Radix Dialog）自己的 Esc 處理會被關掉，改由這裡統一管層級：它在原生事件上做記號，下面的判斷就不把它當成「別人已經處理過」
export const MODAL_ESC_FLAG = '__csModalEsc'
const escHandledByOthers = (e: KeyboardEvent) => e.defaultPrevented && !(e as unknown as Record<string, unknown>)[MODAL_ESC_FLAG]

export const useBackClose = (onClose: () => void) => {
  const closeRef = useRef(onClose)
  const marker = useRef<string | null>(null)
  const alive = useRef(false)
  const popped = useRef(false)
  useEffect(() => { closeRef.current = onClose })

  useEffect(() => {
    alive.current = true
    // StrictMode 開發時 effect 會跑兩次：marker 存在 ref 裡，第二次不重複推
    if (!marker.current) {
      marker.current = `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      window.history.pushState({ ...window.history.state, backSheet: marker.current }, '')
    }
    const onPop = () => {
      // 回到我們這一筆（例如上層關閉了內層）不算離開
      if (window.history.state?.backSheet === marker.current) return
      popped.current = true
      closeRef.current()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !escHandledByOthers(e) && window.history.state?.backSheet === marker.current) window.history.back()
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('keydown', onKey)
    return () => {
      alive.current = false
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('keydown', onKey)
      // 晚一個 tick 再判斷：StrictMode 的假卸載會馬上重新掛載
      setTimeout(() => {
        if (alive.current || popped.current) return
        if (window.history.state?.backSheet === marker.current) window.history.back()
      }, 0)
    }
  }, [])
}
