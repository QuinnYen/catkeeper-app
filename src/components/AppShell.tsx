// 共用外殼（P30）：登入後功能頁的 layout route。放全站共用的提示（Toast）、頁首收合與頁面程式碼載入中的畫面；導覽由各頁自己的底部列與右上角「菜單」負責。
import { Suspense, useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import useToast from '../hooks/useToast'
import { useHeaderCollapse } from '../hooks/useHeaderCollapse'
import { onAppToast } from '../utils/appToast'
import Toast from './Toast'
import LoadingScreen from './LoadingScreen'

const AppShell = () => {
  const { toast, showToast } = useToast()
  useEffect(() => onAppToast(showToast), [showToast])
  useHeaderCollapse()
  return (
    <>
      <Suspense fallback={<LoadingScreen />}>
        <Outlet />
      </Suspense>
      <Toast message={toast} />
    </>
  )
}

export default AppShell
