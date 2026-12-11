// 共用導覽（P29）：同一個元件，手機（<1024px）是底部五格，桌機（≥1024px）是左側欄，用 CSS 變形（.cs-appnav，index.css）。
// 五個大項：首頁、記帳、分帳、目標、匯率。純呈現：換頁由呼叫端傳 onGo（用 useGoRoot）。
// desktopOnly：手機不顯示（首頁的入口票券本身就是導覽，手機不放底部列）；其他頁以後遷移進共用外殼時不帶這個參數。
// 桌機版固定在視窗左側，頁面要在 ≥1024px 加 .cs-with-sidenav 讓出 232px。
// guest：訪客的記帳與目標灰色，點了呼叫 onLocked。
import { House, BookOpen, Users, PiggyBank, ArrowLeftRight } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
import { CAT_LOGO } from '../utils/brand'
import { ROUTES } from '../routes'

const ITEMS = [
  { id: 'home', path: ROUTES.home, Icon: House, label: 'tab.home' },
  { id: 'ledger', path: ROUTES.ledger, Icon: BookOpen, label: 'tab.ledger', needsAccount: true },
  { id: 'split', path: ROUTES.split, Icon: Users, label: 'tab.split' },
  { id: 'goals', path: ROUTES.savings, Icon: PiggyBank, label: 'tab.goals', needsAccount: true },
  { id: 'fx', path: ROUTES.fx, Icon: ArrowLeftRight, label: 'tab.fx' },
]

const AppNav = ({ current, onGo, guest = false, onLocked, desktopOnly = false }) => {
  const { t, lang } = useI18n()
  return (
    <nav className="cs-appnav" data-desktop-only={desktopOnly || undefined} aria-label={t('app.title')}>
      <div className="cs-appnav-brand">
        <img src={CAT_LOGO} alt="" width={38} height={38} />
        <span>{t('app.title').split(' ')[0]}</span>
      </div>
      {ITEMS.map(({ id, path, Icon, label, needsAccount }) => {
        const locked = guest && needsAccount
        return (
          <button
            key={id}
            type="button"
            className="cs-appnav-item"
            aria-current={id === current ? 'page' : undefined}
            aria-disabled={locked || undefined}
            onClick={() => (locked ? onLocked?.() : onGo(path))}
          >
            <Icon size={22} strokeWidth={1.8} />
            <span>{t(label)}</span>
          </button>
        )
      })}
      <div className="cs-appnav-foot">
        <a href={lang === 'en' ? '/terms.html#english' : '/terms.html'}>{t('home.menu.terms')}</a>
        <a href={lang === 'en' ? '/privacy.html#english' : '/privacy.html'}>{t('home.menu.privacy')}</a>
      </div>
    </nav>
  )
}

export default AppNav
