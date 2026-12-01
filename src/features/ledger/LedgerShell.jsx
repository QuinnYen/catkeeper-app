// /ledger/* 的殼層：路由與底部導覽列。載入帳本與帳戶、記帳面板、提示由 LedgerProvider 提供（匯率頁也用它）。
import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useLedger } from './LedgerContext'
import LedgerProvider from './LedgerProvider'
import LedgerTabBar from './LedgerTabBar'
import LedgerBookPage from './LedgerBookPage'
import LedgerAccountsPage from './LedgerAccountsPage'
import LedgerAccountDetailPage from './LedgerAccountDetailPage'
import { ROUTES } from '../../routes'

// 帳本主頁與帳戶頁直接載入；統計與設定（含備份、CSV、群組匯入等）用到才下載，主頁的下載量因此變小
const loadStats = () => import('./LedgerStatsPage')
const loadSettings = () => import('./LedgerSettingsPage')
const LedgerStatsPage = lazy(loadStats)
const LedgerSettingsPage = lazy(loadSettings)
const LedgerSettingsSubPage = lazy(() => import('./LedgerSettingsSubPage'))

// 主頁畫面出來、瀏覽器閒下來之後，把統計與設定頁先下載好（不搶主頁的頻寬），第一次點底部導覽列時不用再等
const preloadWhenIdle = () => {
  const run = () => { loadStats().catch(() => {}); loadSettings().catch(() => {}) }
  if ('requestIdleCallback' in window) { const id = window.requestIdleCallback(run, { timeout: 5000 }); return () => window.cancelIdleCallback(id) }
  const id = setTimeout(run, 2000)
  return () => clearTimeout(id)
}

// 要在 Provider 底下才拿得到 openEntry（底部「記帳」鈕）
const LedgerRoutes = () => {
  const { openEntry } = useLedger()
  useEffect(preloadWhenIdle, [])
  return (
    <>
      {/* 下載頁面時底部導覽列不動，內容區先顯示同底色的空白，不出現整頁的載入畫面 */}
      <Suspense fallback={<div style={{ minHeight: '100vh', background: 'var(--cs-bg)' }} />}>
      <Routes>
        <Route index element={<LedgerBookPage />} />
        <Route path="accounts" element={<LedgerAccountsPage />} />
        <Route path="accounts/:accountId" element={<LedgerAccountDetailPage />} />
        <Route path="stats" element={<LedgerStatsPage />} />
        <Route path="settings" element={<LedgerSettingsPage />} />
        <Route path="settings/:section" element={<LedgerSettingsSubPage />} />
        <Route path="*" element={<Navigate to={ROUTES.ledger} replace />} />
      </Routes>
      </Suspense>
      <LedgerTabBar onAdd={() => openEntry(undefined)} />
    </>
  )
}

const LedgerShell = () => (
  <LedgerProvider>
    <LedgerRoutes />
  </LedgerProvider>
)

export default LedgerShell
