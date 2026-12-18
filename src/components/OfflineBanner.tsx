// 離線提示（P19）：沒有網路時在 <html> 加 data-offline，全站頂部列由 CSS 變成離線色（index.css）；頭像列另外顯示「[離線模式]」與同步說明（UserHeader）。
// 這裡也負責「離線寫入連線後被伺服器拒絕」的提示。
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
  useEffect(() => {
    document.documentElement.toggleAttribute('data-offline', !online)
    return () => document.documentElement.removeAttribute('data-offline')
  }, [online])
  // 離線時送出的寫入，連線後被伺服器拒絕（本機的變更已被還原）：使用者當下看不到錯誤，所以這裡提示
  useEffect(() => onWriteFailed(() => showToast(t('offline.writeFailed'))), [showToast, t])
  return <Toast message={toast} />
}

export default OfflineBanner
