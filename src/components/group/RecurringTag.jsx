// 固定項目產生的帳目在明細列、詳情與編輯頁的小標籤（判斷見 utils/groupRecurring.js 的 isRecurringEntry）。
import { useI18n } from '../../i18n/I18nProvider'

const RecurringTag = () => {
  const { t } = useI18n()
  return (
    <span style={{ flexShrink: 0, whiteSpace: 'nowrap', fontSize: 10, lineHeight: 1.4, padding: '0 5px', borderRadius: 4, border: '0.5px solid var(--cs-border)', color: 'var(--cs-text-sub)', background: 'var(--cs-soft)' }}>
      {t('groupRecurring.badge')}
    </span>
  )
}

export default RecurringTag
