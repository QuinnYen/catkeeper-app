import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from './theme/ThemeProvider'
import { I18nProvider } from './i18n/I18nProvider'
import { AppProvider } from './context/AppContext'
import App from './App.tsx'
import './index.css'
import { launchRedirect } from './utils/startPage'
import { capturePlayPrice } from './utils/playBilling'
import { registerServiceWorker } from './utils/swRegister'
import { installGlobalErrorReport } from './utils/errorReport'
import ErrorBoundary from './components/ErrorBoundary'

// 從 liff.line.me/{liffId}/group/xxx 開啟時會先落在 /?liff.state=%2Fgroup%2Fxxx；
// LIFF 在外部瀏覽器未登入時不會自動轉過去，這裡先換成真正的路徑，讓路由與邀請畫面判斷正確
const params = new URLSearchParams(window.location.search)
const liffState = params.get('liff.state')
if (window.location.pathname === '/' && liffState?.startsWith('/') && !liffState.startsWith('//')) {
  params.delete('liff.state')
  const [path, query = ''] = liffState.split('?')
  const merged = new URLSearchParams(query)
  params.forEach((v, k) => merged.set(k, v))
  const qs = merged.toString()
  window.history.replaceState(null, '', path + (qs ? `?${qs}` : '') + window.location.hash)
}

// Google Play 版啟動網址帶的價格，要在下面的轉址把參數丟掉之前收下
capturePlayPrice(window.location.search)

// 開 App 時依「預設開啟頁面」先把網址換好（React 與登入都還沒啟動，第一個畫面就是目標頁，不會先閃出分帳列表）
const launchPath = launchRedirect(window.location)
if (launchPath) window.history.replaceState(null, '', launchPath)

// 註冊 Service Worker（只在正式環境，失敗不影響使用）：LINE 內建瀏覽器用最小版（只為了可安裝），其餘用離線外殼版，見 utils/swRegister.ts
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { void registerServiceWorker() })
}

installGlobalErrorReport()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <I18nProvider>
        <ErrorBoundary>
          <AppProvider>
            <App />
          </AppProvider>
        </ErrorBoundary>
      </I18nProvider>
    </ThemeProvider>
  </StrictMode>,
)
