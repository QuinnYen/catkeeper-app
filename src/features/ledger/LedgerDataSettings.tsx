// 設定頁「資料」分頁：匯入/匯出 CSV 與雲端備份都在「設定 → 帳號」（fx/tripCsv、cloudBackup），這裡只留前往的入口與重新計算帳戶餘額。
// 舊的 JSON 備份與還原已移除（2026-12）。
import { useState, type CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from './LedgerContext'
import { repairBalances } from './data'
import { ROUTES } from '../../routes'
import { confirmDialog } from '../../utils/dialogs'
import { Card } from '@/components/ui/card'

const heading: CSSProperties = { fontSize: 14, fontWeight: 600, color: 'var(--cs-text)' }
const hint: CSSProperties = { fontSize: 11.5, color: 'var(--cs-text-mute)', lineHeight: 1.6, margin: '4px 0 12px' }
const button = (busy: boolean): CSSProperties => ({ width: '100%', padding: '10px 0', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'transparent', color: 'var(--cs-text)', fontSize: 14, cursor: busy ? 'not-allowed' : 'pointer' })

const LedgerDataSettings = () => {
  const { uid, ledger, accounts, showToast } = useLedger()
  const { t } = useI18n()
  const navigate = useNavigate()
  const [repairing, setRepairing] = useState(false)

  // 讀整個帳本的帳目，依「期初餘額＋帳目」重算每個帳戶，與記錄不同的才寫回（餘額漂移或帳號合併後用）
  const repair = async () => {
    if (repairing || !await confirmDialog(t('ledger.accounts.repairConfirm'))) return
    setRepairing(true)
    try {
      const fixes = await repairBalances(uid, ledger.id, accounts)
      showToast(fixes.length === 0 ? t('ledger.accounts.repairNone') : t('ledger.accounts.repairDone', { n: fixes.length }))
    } catch (e) {
      console.error('Failed to repair balances', e)
      showToast(t('ledger.accounts.repairFailed'))
    }
    setRepairing(false)
  }

  return (
    <>
      <Card className="block flex-row gap-0 py-0" style={{ padding: 14 }}>
        <div style={heading}>{t('tripCsv.title')}</div>
        <div style={hint}>{t('tripCsv.moved')}</div>
        <button onClick={() => navigate(`${ROUTES.settings}?tab=account`)} style={button(false)}>{t('tripCsv.goAccount')}</button>
      </Card>

      <Card className="block flex-row gap-0 py-0" style={{ padding: 14 }}>
        <div style={heading}>{t('ledger.accounts.repair')}</div>
        <div style={hint}>{t('ledger.accounts.repairHint')}</div>
        <button onClick={repair} disabled={repairing} style={button(repairing)}>{repairing ? t('common.processing') : t('ledger.accounts.repair')}</button>
      </Card>
    </>
  )
}

export default LedgerDataSettings
