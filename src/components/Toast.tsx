// 短暫提示（toast）的外觀：固定在畫面底部、底部導覽列上方（位置同 UpdateBanner、BackGuard 的提示），不擋操作。訊息為空時不顯示。
// 右邊有關閉鈕（更新提示 UpdateBanner 沒有）：按了就收起，訊息換掉或消失後才會再顯示。狀態與計時見 hooks/useToast.ts。
import { useState } from 'react'
import { X } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
import { IconButton } from '@/components/ui/icon-button'

const DEFAULT_BOTTOM = 'calc(var(--tabbar-h) + 16px + env(safe-area-inset-bottom, 0px))'

// bottom：沒有底部導覽列的頁面（例如入口頁）自己指定離底部的距離
const Toast = ({ message, bottom = DEFAULT_BOTTOM }: { message: string; bottom?: string }) => {
  const { t } = useI18n()
  // 記著被關掉的是哪一則：訊息換了（含消失再出現）就自然重新顯示
  const [dismissed, setDismissed] = useState('')
  if (!message) {
    if (dismissed) setDismissed('')
    return null
  }
  if (dismissed === message) return null
  return (
    <div role="status" style={{ pointerEvents: 'auto', position: 'fixed', left: 16, right: 16, bottom, zIndex: 300, margin: '0 auto', maxWidth: 360, background: 'var(--cs-text)', color: 'var(--cs-bg)', borderRadius: 6, padding: '10px 8px 10px 14px', fontSize: 13, lineHeight: 1.5, boxShadow: '0 4px 16px rgba(0,0,0,0.25)', display: 'flex', alignItems: 'center', gap: 8 }}>
      <span style={{ flex: 1, textAlign: 'center' }}>{message}</span>
      <IconButton className="text-inherit opacity-80 hover:bg-transparent hover:opacity-100" onClick={() => setDismissed(message)} aria-label={t('toast.close')} style={{ flexShrink: 0 }}>
        <X size={16} />
      </IconButton>
    </div>
  )
}

export default Toast
