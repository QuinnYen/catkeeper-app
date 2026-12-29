// 頁面最底下的一行：使用條款、隱私權、版本號（首頁與設定頁共用）。英文版的條款與隱私權文字直接寫在靜態頁下半部。
import { useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { BUILD_COMMIT } from '../utils/buildInfo'
import ChangelogModal from './ChangelogModal'
import { Button } from '@/components/ui/button'

const link = { color: 'var(--cs-text-sub)' } as const

const LegalLinks = () => {
  const { t, lang } = useI18n()
  const [showLog, setShowLog] = useState(false)
  return (
    <footer style={{ display: 'flex', justifyContent: 'center', gap: 16, fontSize: 12, whiteSpace: 'nowrap', padding: '16px 16px calc(20px + env(safe-area-inset-bottom, 0px))' }}>
      <a href={lang === 'en' ? '/terms.html#english' : '/terms.html'} style={link}>{t('home.menu.terms')}</a>
      <a href={lang === 'en' ? '/privacy.html#english' : '/privacy.html'} style={link}>{t('home.menu.privacy')}</a>
      {BUILD_COMMIT && <Button variant="link" className="h-auto p-0 text-xs font-normal text-[var(--cs-text-mute)] tabular-nums hover:no-underline" onClick={() => setShowLog(true)}>{t('settings.version', { commit: BUILD_COMMIT })}</Button>}
      {showLog && <ChangelogModal onClose={() => setShowLog(false)} />}
    </footer>
  )
}

export default LegalLinks
