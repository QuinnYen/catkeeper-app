// 新帳號第一次進個人帳本：還沒有任何帳本時，先讓使用者確認統計幣別（依裝置語言與時區預選，見 detectCurrency），確認後才建立預設帳本。
// 統計幣別建立後不能改（每筆帳目的換算金額都以它為單位），所以建立前問一次；已有帳本的使用者不會看到這一頁。
import { useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import CurrencySelect from '../../components/CurrencySelect'
import { PINNED_CURRENCIES } from '../../config/currencies'
import { detectCurrencyHere } from './detectCurrency'
import { ensureDefaultLedger } from './data'

const DefaultLedgerDialog = ({ uid }: { uid: string }) => {
  const { t } = useI18n()
  const [currency, setCurrency] = useState(detectCurrencyHere)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const confirm = async () => {
    setBusy(true)
    setError('')
    try {
      await ensureDefaultLedger(uid, { name: t('ledger.default.name'), baseCurrency: currency, cashName: t('ledger.default.cash') })
      // 成功後帳本清單的即時訂閱會更新，這一頁就自動被換掉
    } catch (e) {
      console.error('Failed to create default ledger', e)
      setError(t('ledger.firstRun.failed'))
      setBusy(false)
    }
  }

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--cs-bg)', display: 'grid', placeItems: 'center', padding: 20, boxSizing: 'border-box' }}>
      <div role="dialog" aria-modal="true" aria-label={t('ledger.firstRun.title')} style={{ width: '100%', maxWidth: 380, background: 'var(--cs-card)', borderRadius: 16, padding: 20, boxSizing: 'border-box' }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--cs-text)' }}>{t('ledger.firstRun.title')}</div>
        <p style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--cs-text-sub)', margin: '8px 0 14px' }}>{t('ledger.firstRun.body')}</p>
        <CurrencySelect value={currency} onChange={setCurrency} pinned={[currency, ...PINNED_CURRENCIES.filter((c) => c !== currency)]} disabled={busy} ariaLabel={t('ledger.firstRun.title')} />
        <div style={{ fontSize: 12, color: 'var(--cs-text-mute)', margin: '8px 0 16px' }}>{t('ledger.firstRun.locked')}</div>
        {error && <div role="alert" style={{ fontSize: 12.5, color: 'var(--cs-danger)', marginBottom: 10 }}>{error}</div>}
        <button onClick={confirm} disabled={busy} style={{ width: '100%', padding: '12px 0', border: 'none', borderRadius: 12, background: 'var(--cs-rc-stamp)', color: '#fff', fontSize: 16, fontWeight: 700, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
          {t(busy ? 'common.loading' : 'ledger.firstRun.confirm')}
        </button>
      </div>
    </div>
  )
}

export default DefaultLedgerDialog
