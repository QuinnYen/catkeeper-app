// 帳本專用底部導覽列：帳本（根頁）／統計／記帳（中間凸起，開啟記帳面板）／帳戶／設定（帳本設定）。
// 首頁不放在這裡，在各頁右上角（components/HomeButton.jsx）。
// 切換規則：回「帳本」用 goRoot（記錄只剩一筆）；從帳本進其他分頁是一般跳頁，分頁之間互換用 replace，返回鍵才會回到帳本。
import { useNavigate, useLocation } from 'react-router-dom'
import { BookOpen, BarChart3, Plus, CreditCard, Settings } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { useGoRoot } from '../../hooks/useGoRoot'
import { ROUTES } from '../../routes'

const TABS = [
  { id: 'book', Icon: BookOpen, label: 'ledger.tab.book', to: ROUTES.ledger, exact: true },
  { id: 'stats', Icon: BarChart3, label: 'ledger.tab.stats', to: ROUTES.ledgerStats },
  { id: 'add', Icon: Plus, label: 'ledger.tab.add' },
  { id: 'accounts', Icon: CreditCard, label: 'ledger.tab.accounts', to: ROUTES.ledgerAccounts },
  { id: 'settings', Icon: Settings, label: 'ledger.tab.settings', to: ROUTES.ledgerSettings },
]

// 設定的內頁（/ledger/settings/…）標示在「設定」
const isActive = (tab, pathname) => {
  if (tab.id === 'settings') return pathname === ROUTES.ledgerSettings || pathname.startsWith(`${ROUTES.ledgerSettings}/`)
  if (tab.id === 'accounts') return pathname === tab.to || pathname.startsWith(`${tab.to}/`)
  return !!tab.to && pathname === tab.to
}

const LedgerTabBar = ({ onAdd }) => {
  const navigate = useNavigate()
  const goRoot = useGoRoot()
  const { pathname } = useLocation()
  const { t } = useI18n()

  return (
    <nav
      className="cs-tabbar"
      style={{
        background: 'var(--cs-card)', borderTop: '0.5px solid var(--cs-border)', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', alignItems: 'end',
        padding: '6px 0 calc(6px + env(safe-area-inset-bottom, 0px))', position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 10,
      }}
    >
      {TABS.map((tab) => {
        const active = isActive(tab, pathname)
        if (tab.id === 'add') {
          return (
            <button
              key={tab.id}
              onClick={onAdd}
              aria-label={t(tab.label)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, marginTop: -22, padding: '2px 0', WebkitTapHighlightColor: 'transparent' }}
            >
              <span style={{ width: 48, height: 48, borderRadius: '50%', background: 'var(--cs-rc-stamp)', display: 'grid', placeItems: 'center', boxShadow: '0 3px 10px rgba(0,0,0,0.25)' }}>
                <Plus size={26} color="var(--cs-rc-stamp-text)" strokeWidth={2.4} />
              </span>
              <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 600, color: 'var(--cs-rc-stamp)' }}>{t(tab.label)}</span>
            </button>
          )
        }
        const color = active ? 'var(--cs-rc-owe)' : 'var(--cs-text-sub)'
        return (
          <button
            key={tab.id}
            onClick={() => {
              if (active) return
              if (tab.id === 'book') goRoot(tab.to)
              else navigate(tab.to, { replace: pathname !== ROUTES.ledger })
            }}
            aria-label={t(tab.label)}
            aria-current={active ? 'page' : undefined}
            style={{ background: 'none', border: 'none', cursor: active ? 'default' : 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '2px 0', WebkitTapHighlightColor: 'transparent' }}
          >
            <tab.Icon size={22} color={color} strokeWidth={active ? 2.4 : 1.8} />
            <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: active ? 700 : 500, color }}>{t(tab.label)}</span>
          </button>
        )
      })}
    </nav>
  )
}

export default LedgerTabBar
