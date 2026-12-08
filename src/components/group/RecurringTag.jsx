// 固定項目產生的帳目在明細列、詳情與編輯頁的小標籤（判斷見 utils/groupRecurring.js 的 isRecurringEntry）。
import { Repeat } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'

// compact：群組頁列表用小圖示（aria-label 仍唸出「固定」）；預設為文字標籤
const RecurringTag = ({ compact = false }) => {
  const { t } = useI18n()
  if (compact) {
    return <Repeat size={13} aria-label={t('groupRecurring.badge')} role="img" style={{ flexShrink: 0, color: 'var(--cs-text-mute)', alignSelf: 'center' }} />
  }
  return (
    <span style={{ flexShrink: 0, whiteSpace: 'nowrap', fontSize: 10, lineHeight: 1.4, padding: '0 5px', borderRadius: 4, border: '0.5px solid var(--cs-border)', color: 'var(--cs-text-sub)', background: 'var(--cs-soft)' }}>
      {t('groupRecurring.badge')}
    </span>
  )
}

export default RecurringTag
