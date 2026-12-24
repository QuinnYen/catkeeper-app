// 整頁載入畫面（貓咪＋「載入中」）。App 的 Suspense、登入狀態確認、記帳／匯率資料就緒前共用同一個，
// 不同階段切換時畫面完全一樣，看起來是同一個載入畫面而不是兩層。
// 「載入中」文字延遲 1.2 秒才淡入：一般啟動很快，只會看到和開機畫面完全一樣的 logo，不會先出現 logo、再冒出文字；載入偏慢時才補上文字提示。
// logo 固定在畫面正中央，和 index.html 的開機畫面同一個位置；文字絕對定位在它下面，有沒有文字都不會讓 logo 移位。
import { useI18n } from '../i18n/I18nProvider'
import { CAT_LOGO } from '../utils/brand'

const LoadingScreen = () => {
  const { t } = useI18n()
  return (
    <div className="flex items-center justify-center h-screen" style={{ background: 'var(--cs-bg)', position: 'relative' }}>
      <img src={CAT_LOGO} alt={t('app.title')} style={{ width: 64, height: 64 }} />
      <p style={{ position: 'absolute', left: 0, right: 0, top: 'calc(50% + 48px)', textAlign: 'center', color: 'var(--cs-text-sub)', animation: 'cs-fade-in 0.3s ease 1.2s both' }}>{t('common.loading')}</p>
    </div>
  )
}

export default LoadingScreen
