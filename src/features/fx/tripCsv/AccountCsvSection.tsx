// 「設定 → 帳號」裡的匯入/匯出 CSV 區塊：外框（PaidSection）、標題、說明文字永遠在，只有裡面依帳本與方案狀態更新——
// 方案載入中是中性樣式、載入後才變成「付費」或「已解鎖」標籤；帳本載入前按鈕先以停用狀態佔位，載入後才可按。
// 帳本資料自己帶一份輕量版（LedgerProvider lite、embedded，設定頁不在帳本範圍內），用 React.lazy 載入，沒打開帳號分頁就不訂閱任何帳本資料。
// 雲端備份卡片在它上方，兩者外觀與行為互不依賴。
import type { CSSProperties } from 'react'
import LedgerProvider from '../../ledger/LedgerProvider'
import { useLedger } from '../../ledger/LedgerContext'
import PaidSection from '../../../components/PaidSection'
import useCsvAccessStatus from '../../../hooks/useCsvAccessStatus'
import { useI18n } from '../../../i18n/I18nProvider'
import TripCsvPanel from './TripCsvPanel'
import CloudBackupCard from '../../cloudBackup/CloudBackupCard'

const LedgerPicker = () => {
  const { ledger, ledgers, setActiveLedger } = useLedger()
  const { t } = useI18n()
  if (!ledgers || ledgers.length < 2) return null
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--cs-text-sub)' }}>
      <span style={{ flexShrink: 0 }}>{t('tripCsv.ledger')}</span>
      <select value={ledger.id} onChange={(e) => setActiveLedger(e.target.value)} aria-label={t('tripCsv.ledger')} style={{ flex: 1, minWidth: 0, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '8px 10px', fontSize: 14, background: 'var(--cs-card)', color: 'var(--cs-text)' }}>
        {ledgers.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.baseCurrency})</option>)}
      </select>
    </label>
  )
}

const hint: CSSProperties = { fontSize: 11.5, color: 'var(--cs-text-mute)', lineHeight: 1.6 }
const placeholderButton: CSSProperties = { flex: 1, padding: '10px 0', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'transparent', color: 'var(--cs-text)', fontSize: 14, opacity: 0.5, cursor: 'not-allowed' }

const AccountCsvSection = () => {
  const { t } = useI18n()
  const accessStatus = useCsvAccessStatus()
  const placeholder = (
    <div style={{ display: 'flex', gap: 8 }}>
      <button type="button" disabled style={placeholderButton}>{t('tripCsv.export')}</button>
      <button type="button" disabled style={placeholderButton}>{t('tripCsv.import')}</button>
    </div>
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <CloudBackupCard />
      <PaidSection title={t('tripCsv.title')} status={accessStatus}>
        <div style={hint}>{t('tripCsv.desc')}</div>
        <LedgerProvider lite embedded fallback={placeholder}>
          <LedgerPicker />
          <TripCsvPanel />
        </LedgerProvider>
      </PaidSection>
    </div>
  )
}

export default AccountCsvSection
