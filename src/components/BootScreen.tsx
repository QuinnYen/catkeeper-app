// 啟動時的整頁畫面（品牌藏青底、logo、名稱、標語、載入條），文字依目前語言。畫面本體在 BootView.tsx，與 index.html 的開機畫面一致，React 接手時不會跳動。
// StartupFallback 只在第一個頁面出現前用 BootScreen，之後換成 LoadingScreen（頁面內的載入，底色跟頁面）。
import { useI18n } from '../i18n/I18nProvider'
import { BootView } from './BootView'
import LoadingScreen from './LoadingScreen'

const BootScreen = () => {
  const { t } = useI18n()
  return <BootView name={t('app.name')} tagline={t('login.hero.slogan')} />
}

// 第一個真正的頁面畫出來之前用 BootScreen（接續 index.html 的開機畫面），之後頁面切換載入程式碼時改用 LoadingScreen，不會在使用中閃出整頁藏青
let started = false
export const StartMarker = () => {
  started = true
  return null
}
export const StartupFallback = () => (started ? <LoadingScreen /> : <BootScreen />)

export default BootScreen
