// /ledger/accounts — 兩個分頁：「帳戶」（淨資產、帳戶清單與餘額、新增帳戶；點帳戶進明細頁 /ledger/accounts/:id，編輯帳戶在明細頁）、
// 「旅程」（?tab=trips，旅程的顯示狀態與帳目，見 AccountTripsTab）。重新計算餘額在設定頁的「資料」分頁。
// 快照帳戶（群組同步）獨立一區，不計入淨資產。
import { useSearchParams } from 'react-router-dom'
import AccountTripsTab from './AccountTripsTab'
import AccountsPanel from './AccountsPanel'
import { useI18n } from '../../i18n/I18nProvider'
import HomeButton from '../../components/HomeButton'

const LedgerAccountsPage = () => {
  const { t } = useI18n()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'trips' ? 'trips' : 'accounts'
  const pickTab = (id: string) => setParams(id === 'trips' ? { tab: 'trips' } : {}, { replace: true })

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>
      <div className="cs-header" style={{ background: 'var(--cs-rc-head)' }}>
        <div className="cs-header-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ color: 'var(--cs-rc-head-text)', fontSize: 16, fontWeight: 500 }}>{t('ledger.tab.accounts')}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <HomeButton />
          </div>
        </div>
      </div>

      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div role="tablist" style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--cs-soft)', borderRadius: 8 }}>
          {['accounts', 'trips'].map((id) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => pickTab(id)} style={{ flex: 1, padding: '7px 0', border: 'none', borderRadius: 6, fontSize: 13.5, fontWeight: tab === id ? 600 : 400, cursor: 'pointer', background: tab === id ? 'var(--cs-card)' : 'transparent', color: tab === id ? 'var(--cs-text)' : 'var(--cs-text-sub)' }}>
              {t(`ledger.accounts.tab.${id}`)}
            </button>
          ))}
        </div>

        {tab === 'trips' ? <AccountTripsTab /> : <AccountsPanel />}
      </div>
    </div>
  )
}

export default LedgerAccountsPage
