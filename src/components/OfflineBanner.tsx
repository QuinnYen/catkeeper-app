// 離線提示：沒有網路時，沒有頭像列（UserHeader）的頁面在畫面頂端顯示細橫幅；有頭像列的頁面改由頭像列呈現。離線期間的記帳會先存在本機，連線後自動同步（P19）。
import { useEffect } from 'react'
import useToast from '../hooks/useToast'
import Toast from './Toast'
import { onWriteFailed } from '../features/ledger/writeSync'
import useOnlineStatus from '../hooks/useOnlineStatus'
import { useHasHeader } from '../hooks/useHeaderPresence'
import { useI18n } from '../i18n/I18nProvider'

const OfflineBanner = () => {
  const { t } = useI18n()
  const online = useOnlineStatus()
  const hasHeader = useHasHeader() // 有頭像列的頁面，離線狀態顯示在頭像列上，不再顯示橫幅
  const { toast, showToast } = useToast()
  // 離線時送出的寫入，連線後被伺服器拒絕（本機的變更已被還原）：使用者當下看不到錯誤，所以這裡提示
  useEffect(() => onWriteFailed(() => showToast(t('offline.writeFailed'))), [showToast, t])
  return (
    <>
      <Toast message={toast} />
      {!online && !hasHeader && <div
      role="status"
      style={{ position: 'fixed', top: 0, left: 'var(--sidenav-w, 0px)', right: 0, zIndex: 400, background: 'var(--cs-rc-ink)', color: 'var(--cs-rc-bg)', fontSize: 12, textAlign: 'center', padding: 'calc(6px + env(safe-area-inset-top, 0px)) 12px 6px' }}
    >
      [{t('offline.mode')}] {t('offline.syncNote')}
    </div>}
    </>
  )
}

export default OfflineBanner
