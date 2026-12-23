import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { reportError } from '../utils/errorReport'

// 畫面渲染時丟出的錯誤會讓整頁白掉；這裡攔住、回報，並給一個重新載入的按鈕。
// 載入不到的舊程式碼區塊（部署後舊分頁）也是這裡處理：重新載入就會拿到新版。
const Fallback = () => {
  const { t } = useI18n()
  return (
    <div role="alert" style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center' }}>
      <p style={{ fontSize: 18, fontWeight: 600 }}>{t('error.title')}</p>
      <p style={{ fontSize: 14, opacity: 0.7 }}>{t('error.hint')}</p>
      <button onClick={() => window.location.reload()} style={{ background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', border: 'none', borderRadius: 6, padding: '8px 16px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>{t('error.reload')}</button>
    </div>
  )
}

export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error, _info: ErrorInfo) { reportError('boundary', error) }
  render() { return this.state.failed ? <Fallback /> : this.props.children }
}
