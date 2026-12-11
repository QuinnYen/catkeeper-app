// 儲蓄目標的純計算：已存金額、進度、剩餘天數

// 存提款紀錄（只列計算用到的欄位）
export interface SavingsEntryLike {
  type: 'save' | 'withdraw' | string
  amount: number
}

// 存款加總減提款加總，四捨五入到小數 2 位避免浮點誤差
export const sumSaved = (entries: SavingsEntryLike[]) => {
  const total = entries.reduce((sum, e) => sum + (e.type === 'withdraw' ? -e.amount : e.amount), 0)
  return Math.round(total * 100) / 100 || 0 // || 0 避免 -0 顯示成「-0」
}

const round2 = (n: number) => Math.round(n * 100) / 100 || 0

// 一筆存提款對已存金額的有號影響：存款 +、提款 −；沒有這筆（新增前、刪除後）是 0
export const signedAmount = (e: SavingsEntryLike | null | undefined) => (e ? (e.type === 'withdraw' ? -e.amount : e.amount) : 0)

// 新增（old 為 null）、編輯、刪除（next 為 null）一筆存提款時，目標文件 savedAmount 要加的差額
export const savedDelta = (old: SavingsEntryLike | null | undefined, next: SavingsEntryLike | null | undefined) => round2(signedAmount(next) - signedAmount(old))

// 目標文件上的 savedAmount（P31 彙總欄位）：是數字就回傳（取到小數 2 位），舊資料沒有欄位回 null，呼叫端要自己讀 entries 補算
export const resolveSaved = (goal: { savedAmount?: unknown } | null | undefined): number | null => (typeof goal?.savedAmount === 'number' && Number.isFinite(goal.savedAmount) ? round2(goal.savedAmount) : null)

// 金額須為大於 0、小於 1e12、最多 2 位小數的有限數字（支援的貨幣最多用到小數 2 位）。
// 用誤差容忍比較小數位數，避免 1.15 * 100 = 114.999… 被誤判
export const isValidAmount = (n: number) =>
  Number.isFinite(n) && n > 0 && n < 1e12 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6

// 進度夾在 0～1；目標不是正數時回傳 0
export const progressRatio = (saved: number, target: number) =>
  target > 0 ? Math.min(1, Math.max(0, saved / target)) : 0

// 顯示用的整數百分比（無條件捨去）；先四捨五入到 0.01% 以免 29/100*100 = 28.999… 少算 1%
export const progressPercent = (saved: number, target: number) =>
  Math.floor(Math.round(progressRatio(saved, target) * 10000) / 100)

const toUtcDay = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

// 目標日期 − 今天的日數（皆為 YYYY-MM-DD）；沒有目標日期回傳 null，已逾期為負數
export const daysLeft = (targetDate: string | null | undefined, today: string) =>
  targetDate ? Math.round((toUtcDay(targetDate) - toUtcDay(today)) / 86400000) : null
