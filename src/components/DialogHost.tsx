// confirmDialog()／alertDialog() 的畫面（utils/dialogs.ts）。App 根部掛一份。
import { useEffect, useSyncExternalStore } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { currentDialog, settleDialog, subscribeDialogs } from '../utils/dialogs'
import Modal, { centerStyle } from './Modal'
import { Button } from '@/components/ui/button'

const DialogHost = () => {
  const { t } = useI18n()
  const req = useSyncExternalStore(subscribeDialogs, currentDialog)
  // 手機返回鍵＝取消（確認框不墊瀏覽記錄，所以直接聽 popstate）
  useEffect(() => {
    if (!req) return
    const cancel = () => settleDialog(false)
    window.addEventListener('popstate', cancel)
    return () => window.removeEventListener('popstate', cancel)
  }, [req])
  if (!req) return null
  const isConfirm = req.kind === 'confirm'
  return (
    <Modal
      key={req.message + req.kind}
      onClose={() => settleDialog(false)}
      label={req.message}
      zIndex={400}
      autoFocusFirst
      backClose={false}
      style={{ ...centerStyle(320), background: 'var(--cs-card)', borderRadius: 10, padding: '20px 18px 14px', boxShadow: '0 8px 32px rgba(0,0,0,0.3)' }}
    >
      <div role={isConfirm ? undefined : 'alert'} style={{ fontSize: 15, lineHeight: 1.6, color: 'var(--cs-text)', textAlign: 'center', whiteSpace: 'pre-line', padding: '4px 0 18px', overflowWrap: 'anywhere' }}>{req.message}</div>
      <div className="flex gap-2.5">
        {isConfirm && <Button variant="outline" className="flex-1" onClick={() => settleDialog(false)}>{t('common.cancel')}</Button>}
        <Button variant={req.danger ? 'destructive' : 'default'} className="flex-1" onClick={() => settleDialog(true)}>{req.confirmText ?? t('common.confirm')}</Button>
      </div>
    </Modal>
  )
}

export default DialogHost
