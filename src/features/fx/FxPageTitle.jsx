// 匯率二級頁（設定、幣別、回收桶）頂部列下方的標題列：返回鍵＋標題（可選副標）。
// 頂部藍色條統一用 UserHeader；返回鍵移到這裡，樣式和旅程明細頁一致。to：返回的路徑。
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../../i18n/I18nProvider'

const FxPageTitle = ({ title, subtitle, to, backLabel }) => {
  const navigate = useNavigate()
  const { t } = useI18n()
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <button
        onClick={() => navigate(to)} aria-label={backLabel ?? t('tab.fx')}
        style={{ background: 'none', border: 'none', color: 'var(--cs-text)', fontSize: 26, lineHeight: 1, padding: 0, cursor: 'pointer', flexShrink: 0 }}
      >‹</button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 17, fontWeight: 600, color: 'var(--cs-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
        {subtitle && <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', marginTop: 2 }}>{subtitle}</div>}
      </div>
    </div>
  )
}

export default FxPageTitle
