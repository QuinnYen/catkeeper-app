// /fx/* 的殼層：計算機（首頁）、旅程列表、旅程明細。帳本資料與記帳面板由 PersonalArea 的 LedgerProvider 提供（在匯率頁是 lite：不跑群組同步與固定收支補入；和記帳共用同一份）。
// 訪客沒有個人記帳：只有純換算的計算機，沒有旅程。
import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import FxCalculatorPage, { FxCalculatorGuest } from './FxCalculatorPage'
import TripListPage from './TripListPage'
import TripDetailPage from './TripDetailPage'
import FxSettingsPage from './FxSettingsPage'
import FxCurrenciesPage, { FxCurrenciesGuest } from './FxCurrenciesPage'
import TripTrashPage from './TripTrashPage'
import TrashAutoPurge from './TrashAutoPurge'
import { ROUTES } from '../../routes'

// P26 一次性 CSV 匯入（隱藏網址，用完刪除這兩處與 ledger/oneoff-import 資料夾）
const OneoffImportPage = lazy(() => import('../ledger/oneoff-import/OneoffImportPage'))

const FxShell = () => {
  const { user } = useApp()
  if (user.guest) {
    return (
      <Routes>
        <Route index element={<FxCalculatorGuest />} />
        <Route path="currencies" element={<FxCurrenciesGuest />} />
        <Route path="*" element={<Navigate to={ROUTES.fx} replace />} />
      </Routes>
    )
  }
  return (
    <>
      <TrashAutoPurge />
      <Routes>
        <Route index element={<FxCalculatorPage />} />
        <Route path="trips" element={<TripListPage />} />
        <Route path="trips/:tripId" element={<TripDetailPage />} />
        <Route path="settings" element={<FxSettingsPage />} />
        <Route path="currencies" element={<FxCurrenciesPage />} />
        <Route path="trash" element={<TripTrashPage />} />
        <Route path="import-csv" element={<Suspense fallback={null}><OneoffImportPage /></Suspense>} />
        <Route path="*" element={<Navigate to={ROUTES.fx} replace />} />
      </Routes>
    </>
  )
}

export default FxShell
