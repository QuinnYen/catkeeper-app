// 跨頁的 toast：記帳存檔後馬上換頁，頁面自己的 toast 會跟著消失，所以由 AppShell 的 toast 顯示。
// emitAppToast(訊息, 顯示毫秒) 發出，AppShell 用 onAppToast 接收。
type Listener = (message: string, ms?: number) => void
const listeners = new Set<Listener>()

export const emitAppToast = (message: string, ms?: number) => listeners.forEach((fn) => fn(message, ms))

/** 訂閱；回傳取消訂閱 */
export const onAppToast = (fn: Listener) => {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
