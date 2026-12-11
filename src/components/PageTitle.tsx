// 二級頁（匯率的設定、幣別、回收桶，目標的明細）頂部列下方的標題列：返回鍵＋標題（可選副標）。
// 頂部藍色條統一用 UserHeader；返回鍵移到這裡。to：返回的路徑；返回的是功能根頁時用 goRoot（記錄只剩一筆），否則一般跳頁。
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../i18n/I18nProvider'
import { useGoRoot } from '../hooks/useGoRoot'
import { backTarget } from '../utils/backRules'
import type { ReactNode } from 'react'

const PageTitle = ({ title, subtitle, to, backLabel }: { title: ReactNode; subtitle?: ReactNode; to: string; backLabel?: string }) => {
  const navigate = useNavigate()
  const goRoot = useGoRoot()
  const { t } = useI18n()
  const back = () => (backTarget(to)?.type === 'exit' ? goRoot(to) : navigate(to))
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <button
        onClick={back} aria-label={backLabel ?? t('common.back')}
        style={{ background: 'none', border: 'none', color: 'var(--cs-text)', fontSize: 26, lineHeight: 1, padding: 0, cursor: 'pointer', flexShrink: 0 }}
      >‹</button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 17, fontWeight: 600, color: 'var(--cs-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
        {subtitle && <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', marginTop: 2 }}>{subtitle}</div>}
      </div>
    </div>
  )
}

export default PageTitle
