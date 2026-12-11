// 讓別的元件（雲端備份的「還原備份」彈窗）把一段 CSV 文字交給匯入預覽，行為與使用者自己選檔完全相同
// （同樣的解析、預覽、重複帳目略過）。匯入面板（TripCsvPanel）掛載時註冊處理函式，卸載時取消。
type Handler = (name: string, text: string) => void

let handler: Handler | null = null

export const registerImportHandler = (fn: Handler) => {
  handler = fn
  return () => { if (handler === fn) handler = null }
}

// 回傳是否有面板接手（沒有面板時呼叫端要提示）
export const sendToImport = (name: string, text: string) => {
  if (!handler) return false
  handler(name, text)
  return true
}
