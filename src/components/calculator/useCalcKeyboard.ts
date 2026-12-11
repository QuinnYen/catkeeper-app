// 計算機的實體鍵盤輸入（電腦、平板外接鍵盤）：把按鍵轉成 Keypad 的按鍵（'7'、'÷'、'⌫'、'C'、'='…）交給 onKey。
// 數字、小數點、+ - * x /、Enter 或 = 計算、Backspace 刪一格、Delete 與 Esc 清除。
// 不攔截的情況：按了 Ctrl／⌘／Alt、焦點在輸入框（日期、備註、金額欄…）、別的面板或選單開著。
// owner（選填，ref）：這個計算機自己所在的彈窗；它自己是 role="dialog" 時要傳，才不會被自己擋住，但它裡面再開的選單或別的彈窗仍會擋住。
// clearKeys：哪些實體鍵代表「清除」；彈窗裡 Esc 常拿來關閉，可以只留 Delete。
import { useEffect, useRef, type RefObject } from 'react'

const MAP: Record<string, string> = { '+': '+', '-': '−', '*': '×', x: '×', X: '×', '/': '÷', '=': '=', Enter: '=', Backspace: '⌫', '.': '.' }
const DEFAULT_CLEAR_KEYS = ['Delete', 'Escape']

// 實體鍵 → 計算機的鍵；不認得回傳 undefined
export const calcKeyFor = (key: string, clearKeys: string[] = DEFAULT_CLEAR_KEYS): string | undefined => {
  if (/^[0-9]$/.test(key)) return key
  if (clearKeys.includes(key)) return 'C'
  return MAP[key]
}

const BLOCKING = '[role="dialog"], [role="menu"]'

export const useCalcKeyboard = (onKey: (key: string) => void, { owner, clearKeys = DEFAULT_CLEAR_KEYS }: { owner?: RefObject<HTMLElement | null>; clearKeys?: string[] } = {}) => {
  const keyRef = useRef(onKey)
  useEffect(() => { keyRef.current = onKey })
  const clearRef = useRef(clearKeys)
  useEffect(() => { clearRef.current = clearKeys })
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]')) return
      const own = owner?.current
      const blocked = [...document.querySelectorAll(BLOCKING)].some((el) => el !== own && !own?.contains(el))
      if (blocked) return
      const k = calcKeyFor(e.key, clearRef.current)
      if (!k) return
      e.preventDefault()
      keyRef.current(k)
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [owner])
}
