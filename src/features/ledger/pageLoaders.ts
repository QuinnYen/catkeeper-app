// 帳本分頁中「用到才下載」的頁面載入函式。放在獨立檔案，LedgerShell（lazy）與 LedgerTabBar（預載）才能共用同一份，不會互相引用
export const loadStats = () => import('./LedgerStatsPage')
export const loadSettings = () => import('./LedgerSettingsPage')
export const loadSettingsSub = () => import('./LedgerSettingsSubPage')

// 底部導覽列的分頁 id → 對應頁面的載入函式（帳本與帳戶頁是直接載入，不需要）
const PRELOADERS: Record<string, () => Promise<unknown>> = { stats: loadStats, settings: loadSettings }

// 手指或游標碰到分頁按鈕時先開始下載，點下去的時候通常已經好了；重複呼叫是同一個 Promise，不會重複下載
export const preloadTab = (tabId: string) => { PRELOADERS[tabId]?.().catch(() => {}) }
