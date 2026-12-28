// 取代原生 confirm()／alert() 的非同步彈窗：呼叫端 `if (!(await confirmDialog(msg))) return`。
// 畫面由 components/DialogHost.tsx 顯示（App 根部掛一份）；同時多個請求會排隊，一個一個顯示。
export interface DialogRequest {
  kind: 'confirm' | 'alert'
  message: string
  danger: boolean
  confirmText?: string
  resolve: (ok: boolean) => void
}

let queue: DialogRequest[] = []
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const subscribeDialogs = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
// 目前要顯示的那一個（佇列最前面）；沒有就是 null。未變動時回傳同一個物件，useSyncExternalStore 才不會一直重繪
export const currentDialog = (): DialogRequest | null => queue[0] ?? null

export const settleDialog = (ok: boolean) => {
  const req = queue.shift()
  if (!req) return
  emit()
  req.resolve(ok)
}

interface ConfirmOptions { danger?: boolean; confirmText?: string }

export const confirmDialog = (message: string, opts: ConfirmOptions = {}): Promise<boolean> =>
  new Promise((resolve) => {
    queue.push({ kind: 'confirm', message, danger: !!opts.danger, confirmText: opts.confirmText, resolve })
    emit()
  })

export const alertDialog = (message: string): Promise<void> =>
  new Promise((resolve) => {
    queue.push({ kind: 'alert', message, danger: false, resolve: () => resolve() })
    emit()
  })

// 測試用：清空佇列（未回應的請求視為取消）
export const resetDialogs = () => {
  const pending = queue
  queue = []
  pending.forEach((r) => r.resolve(false))
  emit()
}
