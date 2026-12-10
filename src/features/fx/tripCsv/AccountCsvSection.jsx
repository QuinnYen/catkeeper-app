// 「設定 → 帳號」裡的匯入/匯出 CSV 區塊：自己帶一份輕量的帳本資料（LedgerProvider lite、embedded，設定頁不在帳本範圍內），
// 上面有帳本下拉（和記帳共用「目前帳本」），下面是 TripCsvPanel。用 React.lazy 載入，沒打開帳號分頁就不訂閱任何帳本資料。
import LedgerProvider from '../../ledger/LedgerProvider'
import { useLedger } from '../../ledger/LedgerContext'
import { useI18n } from '../../../i18n/I18nProvider'
import TripCsvPanel from './TripCsvPanel'
import CloudBackupCard from '../../cloudBackup/CloudBackupCard'

const LedgerPicker = () => {
  const { ledger, ledgers, setActiveLedger } = useLedger()
  const { t } = useI18n()
  if (ledgers.length < 2) return null
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--cs-text-sub)' }}>
      <span style={{ flexShrink: 0 }}>{t('tripCsv.ledger')}</span>
      <select value={ledger.id} onChange={(e) => setActiveLedger(e.target.value)} aria-label={t('tripCsv.ledger')} style={{ flex: 1, minWidth: 0, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '8px 10px', fontSize: 14, background: 'var(--cs-card)', color: 'var(--cs-text)' }}>
        {ledgers.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.baseCurrency})</option>)}
      </select>
    </label>
  )
}

const AccountCsvSection = () => (
  <LedgerProvider lite embedded>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <CloudBackupCard />
      <LedgerPicker />
      <TripCsvPanel />
    </div>
  </LedgerProvider>
)

export default AccountCsvSection
