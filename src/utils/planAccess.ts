// 依權限決定能不能用的功能（前端顯示用；伺服器端的判斷在 functions/plan.js，見 私有文件（project-notes））。
// 匯出 CSV：paid、vip、admin 可以，免費用戶不行。
export const canExportCsv = (role: string | null | undefined) => role === 'paid' || role === 'vip' || role === 'admin'

// 付費功能區塊（PaidSection）的樣式狀態：方案還在載入 → 'loading'（中性樣式，避免橘色閃一下）；可以用 → 'unlocked'；其他（免費、訪客、讀取失敗）→ 'locked'
export const csvAccessStatus = (role: string | null | undefined, ready: boolean): 'loading' | 'unlocked' | 'locked' => (!ready ? 'loading' : canExportCsv(role) ? 'unlocked' : 'locked')
