// 需要網路的頁面（P19）：進入時就離線，不顯示表單，改顯示說明與返回按鈕；進入時在線上、填到一半才離線不會被換掉（避免丟掉使用者正在填的內容）。
// 分帳群組離線唯讀（2f 之前）：新增／編輯／結算／成員管理等寫入頁都包這個。
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { CloudOff } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
import { ROUTES } from '../routes'

const RequireOnline = ({ children }: { children: ReactNode }) => {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [onlineAtEntry] = useState(() => navigator.onLine)
  if (onlineAtEntry) return <>{children}</>
  return (
    <div role="status" style={{ maxWidth: 420, margin: '0 auto', padding: '80px 24px', textAlign: 'center', color: 'var(--cs-text)' }}>
      <CloudOff size={40} color="var(--cs-text-sub)" />
      <h2 style={{ fontSize: 17, margin: '16px 0 8px' }}>{t('offline.needNetwork')}</h2>
      <p style={{ fontSize: 13, color: 'var(--cs-text-sub)', lineHeight: 1.6, margin: '0 0 20px' }}>{t('offline.pageNeedsNetwork')}</p>
      <button
        onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(ROUTES.home))}
        style={{ padding: '10px 20px', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'var(--cs-card)', color: 'var(--cs-text)', fontSize: 14, cursor: 'pointer' }}
      >
        {t('pay.back')}
      </button>
    </div>
  )
}

export default RequireOnline
