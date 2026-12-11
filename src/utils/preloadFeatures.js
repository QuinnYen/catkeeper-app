// 首頁閒置時先把各功能頁的程式碼下載好（lazy chunk），點票券時不用再等下載。
// import() 同一個模組只會下載一次，和 App.jsx 的 lazy() 共用同一份。節省流量模式不預載。
const loaders = [
  () => import('../features/ledger/PersonalArea'), // 記帳、匯率
  () => import('../pages/SavingsListPage'), // 目標
  () => import('../pages/SavingsGoalPage'),
]

export const preloadFeatures = () => {
  if (typeof navigator !== 'undefined' && navigator.connection?.saveData) return () => {}
  const run = () => loaders.forEach((load) => load().catch(() => {}))
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(run, { timeout: 3000 })
    return () => window.cancelIdleCallback(id)
  }
  const id = setTimeout(run, 1500)
  return () => clearTimeout(id)
}
