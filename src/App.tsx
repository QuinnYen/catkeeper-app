import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useApp } from './context/AppContext'
import NicknameSetupPage from './pages/NicknameSetupPage'
import LoginScreen from './pages/LoginScreen'
import { useI18n } from './i18n/I18nProvider'
import { StartupFallback, StartMarker } from './components/BootScreen'
import useMyGroups from './hooks/useMyGroups'
import useSyncMemberProfile from './hooks/useSyncMemberProfile'
import useOfficialAccountPrompt from './hooks/useOfficialAccountPrompt'
import { pageTitleKey } from './utils/pageTitle'
import UpdateBanner from './components/UpdateBanner'
import DialogHost from './components/DialogHost'
import OfflineBanner from './components/OfflineBanner'
import RequireOnline from './components/RequireOnline'
import useRateRefresh from './hooks/useRateRefresh'
import { useOutboxReconcile } from './hooks/useOutbox'

// 首頁與群組頁是主要落地頁（含邀請連結），直接載入；其餘頁面用到才下載
import HomePage from './pages/HomePage'
import PortalPage from './pages/PortalPage'
import AppShell from './components/AppShell'
import GroupPage from './pages/GroupPage'
import BackGuard from './components/BackGuard'
import { ROUTES, ROUTE_PATTERNS } from './routes'
const CreateGroupPage = lazy(() => import('./pages/CreateGroupPage'))
const AddExpensePage = lazy(() => import('./pages/AddExpensePage'))
const SettlePage = lazy(() => import('./pages/SettlePage'))
const EditGroupPage = lazy(() => import('./pages/EditGroupPage'))
const MembersPage = lazy(() => import('./pages/MembersPage'))
const TransferPage = lazy(() => import('./pages/TransferPage'))
const EditExpensePage = lazy(() => import('./pages/EditExpensePage'))
const ExpenseDetailPage = lazy(() => import('./pages/ExpenseDetailPage'))
const PaymentMethodsPage = lazy(() => import('./pages/PaymentMethodsPage'))
const SpendMethodsPage = lazy(() => import('./pages/SpendMethodsPage'))
const SavingsListPage = lazy(() => import('./pages/SavingsListPage'))
const SavingsGoalPage = lazy(() => import('./pages/SavingsGoalPage'))
const StatsPage = lazy(() => import('./pages/StatsPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const SupportPage = lazy(() => import('./pages/SupportPage'))
const InviteAdminPage = lazy(() => import('./pages/InviteAdminPage'))
const MergePage = lazy(() => import('./pages/MergePage'))
const LinkPage = lazy(() => import('./pages/LinkPage'))
const AuthCallbackPage = lazy(() => import('./pages/AuthCallbackPage'))
// 記帳與匯率共用同一個 Provider（來回切換不重新訂閱）：三個元件在同一個檔案、同一個 chunk，第一次進來只下載一次
const loadPersonal = () => import('./features/ledger/PersonalArea')
const PersonalLayout = lazy(() => loadPersonal().then((m) => ({ default: m.PersonalLayout })))
const LedgerShell = lazy(() => loadPersonal().then((m) => ({ default: m.LedgerShell })))
const FxShell = lazy(() => loadPersonal().then((m) => ({ default: m.FxShell })))

// 不論從哪個網址進來（首頁、LINE 公告的群組連結…），登入後都把 LINE 頭像與名字同步到自己的群組
const ProfileSync = () => {
  const { groups, groupsLoaded } = useMyGroups()
  useSyncMemberProfile(groups, groupsLoaded)
  return null
}

// 登入後在任何頁面都檢查一次是否要請使用者加官方帳號好友
const OfficialAccountPrompt = () => {
  useOfficialAccountPrompt()
  return null
}

const ProtectedRoutes = () => {
  const { user, loading, loginWithLine, loginWithGoogle, switchGuestGroup, guestNames, needsNickname, nicknameLoading } = useApp()
  const location = useLocation()
  useOutboxReconcile(!!user) // 上次離線排隊、重新整理後才被拒絕的寫入偵測
  useRateRefresh(!!user && !user.guest) // 匯率表：啟動、回到前景、離線轉上線時更新（本機 6 小時內不連網）
  // 訪客進入另一個選過名字的群組時，先自動切換成該群組的名字再顯示頁面
  const pathGroupId = location.pathname.match(/^\/group\/([^/]+)/)?.[1]
  const needGuestSwitch = !!user?.guest && !!pathGroupId && pathGroupId !== user.groupId
    && guestNames.some(g => g.groupId === pathGroupId)
  useEffect(() => {
    if (needGuestSwitch) switchGuestGroup(pathGroupId)
  }, [needGuestSwitch, pathGroupId]) // eslint-disable-line react-hooks/exhaustive-deps

  if (loading || needGuestSwitch) return <StartupFallback />
  // 登入後要回到原本開啟的頁面（例如邀請連結的群組頁）
  // 只有邀請連結（群組頁）提供訪客名字；訪客不能建立群組
  const inviteGroupId = location.pathname.match(/^\/group\/([^/]+)(?:\/add)?\/?$/)?.[1]
  if (!user) return <LoginScreen onLogin={() => loginWithLine(location.pathname + location.search)} onGoogleLogin={loginWithGoogle} guestGroupId={inviteGroupId} />
  // Google 帳號：先等雲端暱稱讀完；還沒有暱稱就先設定（LINE 使用者與訪客不經過這裡）
  if (nicknameLoading) return <StartupFallback />
  if (needsNickname) return <NicknameSetupPage />

  return (
    <>
    {!user.guest && <ProfileSync />}
    {!user.guest && <OfficialAccountPrompt />}
    <BackGuard />
    <Routes>
      <Route path={ROUTE_PATTERNS.root} element={<Navigate to={ROUTES.home} replace />} />
      {/* 共用外殼（P30）：全站提示、頁首收合、頁面載入中畫面 */}
      <Route element={<AppShell />}>
        <Route path={ROUTE_PATTERNS.split} element={<HomePage />} />
        <Route path={ROUTE_PATTERNS.home} element={<PortalPage />} />
        <Route element={<PersonalLayout />}>
          <Route path={ROUTE_PATTERNS.ledger} element={user.guest ? <Navigate to={ROUTES.split} /> : <LedgerShell />} />
          <Route path={ROUTE_PATTERNS.fx} element={<FxShell />} />
        </Route>
        <Route path={ROUTE_PATTERNS.create} element={<RequireOnline>{user.guest ? <Navigate to={ROUTES.split} /> : <CreateGroupPage />}</RequireOnline>} />
        <Route path={ROUTE_PATTERNS.settings} element={<SettingsPage />} />
        <Route path={ROUTE_PATTERNS.support} element={user.guest ? <Navigate to={ROUTES.split} /> : <SupportPage />} />
        <Route path={ROUTE_PATTERNS.adminInvites} element={user.guest ? <Navigate to={ROUTES.split} /> : <InviteAdminPage />} />
        <Route path={ROUTE_PATTERNS.merge} element={<RequireOnline>{user.guest ? <Navigate to={ROUTES.split} /> : <MergePage />}</RequireOnline>} />
        <Route path={ROUTE_PATTERNS.paymentMethods} element={user.guest ? <Navigate to={ROUTES.split} /> : <PaymentMethodsPage />} />
        <Route path={ROUTE_PATTERNS.spendMethods} element={user.guest ? <Navigate to={ROUTES.split} /> : <SpendMethodsPage />} />
        <Route path={ROUTE_PATTERNS.savings} element={user.guest ? <Navigate to={ROUTES.split} /> : <SavingsListPage />} />
        <Route path={ROUTE_PATTERNS.savingsGoal} element={user.guest ? <Navigate to={ROUTES.split} /> : <SavingsGoalPage />} />
        <Route path={ROUTE_PATTERNS.group} element={<GroupPage />} />
        <Route path={ROUTE_PATTERNS.groupAdd} element={<AddExpensePage />} />
        <Route path={ROUTE_PATTERNS.groupSettle} element={<RequireOnline><SettlePage /></RequireOnline>} />
        <Route path={ROUTE_PATTERNS.groupStats} element={<StatsPage />} />
        <Route path={ROUTE_PATTERNS.groupTransfer} element={<RequireOnline><TransferPage /></RequireOnline>} />
        <Route path={ROUTE_PATTERNS.expense} element={<ExpenseDetailPage />} />
        <Route path={ROUTE_PATTERNS.expenseEdit} element={<EditExpensePage />} />
        <Route path={ROUTE_PATTERNS.income} element={<ExpenseDetailPage kind="income" />} />
        <Route path={ROUTE_PATTERNS.incomeEdit} element={<EditExpensePage kind="income" />} />
        <Route path={ROUTE_PATTERNS.groupEdit} element={<RequireOnline><EditGroupPage /></RequireOnline>} />
        <Route path={ROUTE_PATTERNS.groupMembers} element={<RequireOnline><MembersPage /></RequireOnline>} />
      </Route>
      <Route path="*" element={<Navigate to={ROUTES.home} replace />} />
    </Routes>
    </>
  )
}

const AppRoutes = () => {
  const location = useLocation()
  // OAuth callback 路徑直接走 callback page，跳過登入檢查
  if (location.pathname === ROUTES.authCallback) {
    return (
      <Routes>
        <Route path={ROUTE_PATTERNS.authCallback} element={<AuthCallbackPage />} />
      </Routes>
    )
  }
  // /link：從 LINE 內「用 Google 綁定」帶到外部瀏覽器的一次性連結，頁面自己兌換並登入，不經過登入檢查
  if (location.pathname === ROUTES.link) {
    return (
      <Routes>
        <Route path={ROUTE_PATTERNS.link} element={<LinkPage />} />
      </Routes>
    )
  }
  return <ProtectedRoutes />
}

// 網頁標題：貓掌櫃 | 頁面名稱（隨語言與頁面變動；不認得的頁面只顯示 app 名稱）
const PageTitle = () => {
  const { pathname } = useLocation()
  const { t } = useI18n()
  useEffect(() => {
    const key = pageTitleKey(pathname)
    document.title = key ? `${t('app.name')} | ${t(key)}` : t('app.title')
  }, [pathname, t])
  return null
}

const App = () => (
  <BrowserRouter>
    <PageTitle />
    <UpdateBanner />
    <DialogHost />
    <OfflineBanner />
    <Suspense fallback={<StartupFallback />}>
      <StartMarker />
      <AppRoutes />
    </Suspense>
  </BrowserRouter>
)

export default App
