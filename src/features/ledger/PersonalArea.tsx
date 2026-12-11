// 記帳（/ledger/*）與匯率（/fx/*）共用同一個 LedgerProvider：兩邊來回切換時帳本、帳戶、旅程的訂閱不拆掉重來，不會再回到「載入中」。
// 做法：PersonalLayout 是 App.jsx 裡包住兩個路由的上層路由（切換子路由時它不會卸載），裡面放 Provider 與 <Outlet />；
// 三個元件放在同一個檔案（同一個 chunk），第一次進來只下載一次，之後兩邊切換不用再下載。
// lite（不訂閱群組連結與固定收支、不跑群組同步與補入）依目前在不在匯率頁決定：在匯率頁是 true，進記帳才開始訂閱與同步（每個帳本一次）。
// 訪客沒有個人記帳，不放 Provider（FxShell 自己有訪客的純計算機）。
import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import LedgerProvider from './LedgerProvider'
import LedgerShell from './LedgerShell'
import FxShell from '../fx/FxShell'
import { prefetchRates } from '../../config/currencies'
import { ROUTES } from '../../routes'

export { LedgerShell, FxShell }

export const PersonalLayout = () => {
  const { user } = useApp()
  const { pathname } = useLocation()
  const inFx = pathname === ROUTES.fx || pathname.startsWith(`${ROUTES.fx}/`)
  // 進匯率頁的第一刻就開始抓匯率表（和帳本、計算機設定的 Firestore 載入同時進行），不等計算機畫面出來才抓；訪客的純計算機也一樣
  useEffect(() => { if (inFx) prefetchRates() }, [inFx])
  if (user!.guest) return <Outlet />
  return (
    <LedgerProvider lite={inFx}>
      <Outlet />
    </LedgerProvider>
  )
}
