// 更新公告彈窗：列出 i18n/changelog.ts 最新的五行，新的在上面；日期和說明分兩欄，說明換行不會跑到日期下面。
import { X } from 'lucide-react'
import { CHANGELOG } from '../i18n/changelog'
import { useI18n } from '../i18n/I18nProvider'
import Modal, { centerStyle } from './Modal'
import { IconButton } from '@/components/ui/icon-button'

const ChangelogModal = ({ onClose }: { onClose: () => void }) => {
  const { t } = useI18n()
  return (
    <Modal onClose={onClose} label={t('changelog.title')} style={{ ...centerStyle(360), maxHeight: '70vh', display: 'flex', flexDirection: 'column', background: 'var(--cs-card)', borderRadius: 10, padding: '14px 18px 18px', boxShadow: '0 8px 32px rgba(0,0,0,0.3)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)' }}>{t('changelog.title')}</div>
        <IconButton onClick={onClose} aria-label={t('toast.close')}><X /></IconButton>
      </div>
      <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, overflowY: 'auto' }}>
        {CHANGELOG.slice(0, 5).map(([date, text]) => (
          <li key={date + text} style={{ display: 'flex', gap: 10, padding: '8px 0', borderTop: '0.5px solid var(--cs-border)', fontSize: 14, lineHeight: 1.6, color: 'var(--cs-text)' }}>
            <span style={{ flexShrink: 0, fontSize: 12, color: 'var(--cs-text-mute)', fontVariantNumeric: 'tabular-nums' }}>{date.replaceAll('-', '/')}</span>
            <span style={{ flex: 1, minWidth: 0 }}>{text}</span>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

export default ChangelogModal
