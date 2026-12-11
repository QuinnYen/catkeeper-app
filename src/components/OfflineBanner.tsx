// 離線提示：沒有網路時顯示在畫面頂端。離線期間的記帳會先存在本機，連線後自動同步（P19）。
import { useEffect } from 'react'
import useToast from '../hooks/useToast'
import Toast from './Toast'
import { onWriteFailed } from '../features/ledger/writeSync'
import useOnlineStatus from '../hooks/useOnlineStatus'
import { useI18n } from '../i18n/I18nProvider'

const OfflineBanner = () => {
  const { t } = useI18n()
  const online = useOnlineStatus()
  const { toast, showToast } = useToast()
  // 離線時送出的寫入，連線後被伺服器拒絕（本機的變更已被還原）：使用者當下看不到錯誤，所以這裡提示
  useEffect(() => onWriteFailed(() => showToast(t('offline.writeFailed'))), [showToast, t])
  return (
    <>
      <Toast message={toast} />
      {!online && <div
      role="status"
      style={{ position: 'fixed', top: 0, left: 'var(--sidenav-w, 0px)', right: 0, zIndex: 400, background: 'var(--cs-rc-ink)', color: 'var(--cs-rc-bg)', fontSize: 12, textAlign: 'center', padding: 'calc(6px + env(safe-area-inset-top, 0px)) 12px 6px' }}
    >
      {t('offline.banner')}
    </div>}
    </>
  )
}

export default OfflineBanner
