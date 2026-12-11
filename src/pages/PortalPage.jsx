// /home — 入口頁：頂部使用者列（右上角放應用程式圖示）加四張功能票券（記帳、分帳、目標、匯率），票券裡放摘要（features/home，P29），沒有底部列。
// 訪客只能用分帳與匯率，記帳與目標灰色，點了跳提示。
// 頁面最底下放使用條款與隱私權政策連結，英文版寫在這兩頁的下半部；Google OAuth 品牌驗證要求首頁看得到這兩個連結與應用程式圖示。
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import UserHeader from '../components/UserHeader'
import AppNav from '../components/AppNav'
import HomeEntries from '../features/home/HomeEntries'
import { useSplitSummary, useLedgerSummary, useGoalSummary, useFxSummary } from '../features/home/useHomeSummary'
import { useGoRoot } from '../hooks/useGoRoot'

const PortalPage = () => {
  const { user } = useApp()
  const { t, lang } = useI18n()
  const goRoot = useGoRoot()
  const sums = { ledger: useLedgerSummary(), split: useSplitSummary(), goals: useGoalSummary(), fx: useFxSummary() }
  const anyError = Object.values(sums).some((x) => x.status === 'error')
  const retryAll = () => Object.values(sums).forEach((x) => x.retry?.())
  // 新使用者：能讀的都是空（訪客用不到的不算）
  const allEmpty = Object.values(sums).every((x) => x.status === 'empty' || x.status === 'locked') && Object.values(sums).some((x) => x.status === 'empty')
  const [notice, setNotice] = useState(false)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  const showNotice = () => {
    setNotice(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setNotice(false), 2500)
  }

  return (
    <div className="cs-with-sidenav" style={{ minHeight: '100vh', background: 'var(--cs-rc-bg)', display: 'flex', flexDirection: 'column' }}>
      {/* 桌機左側欄；手機不放底部列（入口票券本身就是導覽） */}
      <AppNav current="home" onGo={goRoot} guest={!!user?.guest} onLocked={showNotice} desktopOnly />
      <UserHeader right={(
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, flexShrink: 0, color: 'var(--cs-rc-head-text)' }}>
          <img src="/icon-192.png" alt={t('app.title')} width={32} height={32} style={{ borderRadius: 7, display: 'block' }} />
          <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 500 }}>{t('tab.home')}</span>
        </div>
      )} />

      <div className="cs-body cs-home" style={{ padding: 16, flex: 1 }}>
        {anyError && (
          <div className="cs-home-banner" role="alert">
            <span>{t('portal.error.banner')}</span>
            <button type="button" onClick={retryAll}>{t('portal.error.retry')}</button>
          </div>
        )}
        {allEmpty && !anyError && (
          <div className="cs-home-hello"><b>{t('portal.hello.title')}</b>{t('portal.hello.sub')}</div>
        )}
        <HomeEntries sums={sums} guest={!!user?.guest} onOpen={goRoot} onLocked={showNotice} />
      </div>

      {/* 條款與隱私權放在頁面最底下（英文版文字直接寫在條款與隱私權頁面下半部） */}
      <footer className="cs-home-legal" style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '4px 16px', fontSize: 12, padding: '16px 16px calc(20px + env(safe-area-inset-bottom, 0px))' }}>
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
