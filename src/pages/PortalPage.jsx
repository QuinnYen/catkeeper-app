// /home — 入口頁：頂部使用者列（右上角放應用程式圖示）加四張功能票券（記帳、分帳、目標、匯率），沒有底部列。
// 訪客只能用分帳與匯率，記帳與目標灰色，點了跳提示。
// 頁面最底下放使用條款與隱私權政策連結，英文版寫在這兩頁的下半部；Google OAuth 品牌驗證要求首頁看得到這兩個連結與應用程式圖示。
import { useEffect, useRef, useState } from 'react'
import { BookOpen, Users, PiggyBank, ArrowLeftRight } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import UserHeader from '../components/UserHeader'
import { useGoRoot } from '../hooks/useGoRoot'
import { ROUTES } from '../routes'

const FEATURES = [
  { id: 'ledger', path: ROUTES.ledger, Icon: BookOpen, label: 'tab.ledger', desc: 'portal.ledger', needsAccount: true },
  { id: 'split', path: ROUTES.split, Icon: Users, label: 'tab.split', desc: 'portal.split' },
  { id: 'goals', path: ROUTES.savings, Icon: PiggyBank, label: 'tab.goals', desc: 'portal.goals', needsAccount: true },
  { id: 'fx', path: ROUTES.fx, Icon: ArrowLeftRight, label: 'tab.fx', desc: 'portal.fx' },
]

const PortalPage = () => {
  const { user } = useApp()
  const { t, lang } = useI18n()
  const goRoot = useGoRoot()
  const [notice, setNotice] = useState(false)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  const showNotice = () => {
    setNotice(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setNotice(false), 2500)
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-rc-bg)', display: 'flex', flexDirection: 'column' }}>
      <UserHeader right={(
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, flexShrink: 0, color: 'var(--cs-rc-head-text)' }}>
          <img src="/icon-192.png" alt={t('app.title')} width={32} height={32} style={{ borderRadius: 7, display: 'block' }} />
          <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 500 }}>{t('tab.home')}</span>
        </div>
      )} />

      <div className="cs-body" style={{ padding: 16, flex: 1 }}>
        <div className="cs-tickets">
          {FEATURES.map(({ id, path, Icon, label, desc, needsAccount }) => {
            const locked = !!user?.guest && !!needsAccount
            return (
              <button key={id} className="cs-ticket" onClick={() => (locked ? showNotice() : goRoot(path))} aria-disabled={locked || undefined}>
                <span className="cs-ticket-text">
                  <span style={{ display: 'block', fontSize: 17, fontWeight: 700 }}>{t(label)}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--cs-text-sub)', marginTop: 2 }}>{t(desc)}</span>
                </span>
                <span className="cs-ticket-stamp"><Icon size={26} strokeWidth={1.8} /></span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 條款與隱私權放在頁面最底下（英文版文字直接寫在條款與隱私權頁面下半部） */}
      <footer style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '4px 16px', fontSize: 12, padding: '16px 16px calc(20px + env(safe-area-inset-bottom, 0px))' }}>
        <a href={lang === 'en' ? '/terms.html#english' : '/terms.html'} style={{ color: 'var(--cs-text-sub)' }}>{t('home.menu.terms')}</a>
        <a href={lang === 'en' ? '/privacy.html#english' : '/privacy.html'} style={{ color: 'var(--cs-text-sub)' }}>{t('home.menu.privacy')}</a>
      </footer>

      {notice && (
        <div role="status" style={{ position: 'fixed', left: 16, right: 16, bottom: 'calc(24px + env(safe-area-inset-bottom, 0px))', zIndex: 11, margin: '0 auto', maxWidth: 360, background: 'var(--cs-rc-ink)', color: 'var(--cs-rc-bg)', borderRadius: 6, padding: '10px 14px', fontSize: 13, lineHeight: 1.5, textAlign: 'center', boxShadow: '0 4px 16px rgba(0,0,0,0.25)' }}>
          {t('tab.guestLocked')}
        </div>
      )}
    </div>
  )
}

export default PortalPage
