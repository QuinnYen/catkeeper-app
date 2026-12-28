// 共用外殼（P30）：登入後功能頁的 layout route。桌機（≥1024px）左邊蓋上共用側欄（AppNav），版面仍以視窗中線置中；手機不顯示任何東西，各頁自己的底部列維持原樣。
// 側欄寬度只有一個來源：index.css 的 --sidenav-w。外殼存在時在 <html> 加 cs-has-sidenav，CSS 才會把變數設成 232px（≥1024px），內容欄寬據此在左右各留出空間。
// 目前只包首頁；其他功能區依私有文件 guides/home-and-shell.md 逐步遷移。
import { Suspense, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import { useGoRoot } from '../hooks/useGoRoot'
import useToast from '../hooks/useToast'
import { useHeaderCollapse } from '../hooks/useHeaderCollapse'
import { navSectionOf } from '../utils/navSection'
import { onAppToast } from '../utils/appToast'
import AppNav from './AppNav'
import Toast from './Toast'
import LoadingScreen from './LoadingScreen'

const AppShell = () => {
  const { user } = useApp()
  const { t } = useI18n()
  const goRoot = useGoRoot()
  const { pathname } = useLocation()
  const { toast, showToast } = useToast()
  useEffect(() => onAppToast(showToast), [showToast])
  useHeaderCollapse()
  useEffect(() => {
    document.documentElement.classList.add('cs-has-sidenav')
    return () => document.documentElement.classList.remove('cs-has-sidenav')
  }, [])
  return (
    <>
      <AppNav current={navSectionOf(pathname)} onGo={goRoot} guest={!!user?.guest} onLocked={() => showToast(t('tab.guestLocked'))} desktopOnly />
      {/* 頁面程式碼載入中只換掉內容區，側欄留著 */}
      <Suspense fallback={<LoadingScreen />}>
        <Outlet />
      </Suspense>
      <Toast message={toast} />
    </>
  )
}

export default AppShell
