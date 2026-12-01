// /ledger/accounts/:accountId — 某個帳戶的帳目明細：依月份、依日期分組，點一筆開記帳面板編輯。
// 顯示這個帳戶的全部帳目（含旅程帳目與轉帳），不套用旅程的「不顯示」設定，這樣明細加總才對得上帳戶餘額；旅程帳目會標旅程名稱。
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Pencil } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import MonthPicker from '../../components/MonthPicker'
import { useLedger } from './LedgerContext'
import { useMonthTransactions } from './hooks'
import { groupByDate } from '../fx/tripSummary'
import { todayStr, monthKeyOf, shiftMonthDate, dateForMonth, periodSettings, weekdayOf, shortDate } from './dates'
import AccountSheet from './AccountSheet'
import TxRow from './TxRow'
import { ROUTES } from '../../routes'

const NONE = new Set() // 不隱藏任何旅程

const LedgerAccountDetailPage = () => {
  const { accountId } = useParams()
  const navigate = useNavigate()
  const { uid, ledger, accounts } = useLedger()
  const { t, fmt } = useI18n()
  const [date, setDate] = useState(() => todayStr())
  const [pickerOpen, setPickerOpen] = useState(false)
  const [editing, setEditing] = useState(false)

  const { monthStartDay } = periodSettings(ledger)
  const monthKey = monthKeyOf(date, monthStartDay)
  const [year, month] = monthKey.split('-').map(Number)
  const all = useMonthTransactions(uid, ledger.id, monthKey, monthStartDay, NONE)
  const txs = useMemo(() => (all ? all.filter((tx) => tx.accountId === accountId || tx.toAccountId === accountId) : null), [all, accountId])
  const groups = useMemo(() => (txs ? groupByDate(txs) : []), [txs])

  const account = accounts.find((a) => a.id === accountId && a.kind !== 'group')
  const back = () => navigate(ROUTES.ledgerAccounts)
  const navBtn = { background: 'none', border: 'none', color: 'var(--cs-text)', fontSize: 22, lineHeight: 1, padding: '0 14px', cursor: 'pointer' }

  if (!account) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', padding: 16 }}>
        <button onClick={back} style={{ background: 'none', border: 'none', color: 'var(--cs-text)', fontSize: 14, cursor: 'pointer', padding: 0 }}>‹ {t('ledger.account.detail.back')}</button>
        <div style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--cs-text-sub)', fontSize: 14 }}>{t('ledger.account.detail.notFound')}</div>
      </div>
    )
  }

  const activeNormalCount = accounts.filter((a) => a.kind !== 'group' && !a.archived).length
  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 24px)' }}>
      <div className="cs-header" style={{ background: 'var(--cs-rc-head)', padding: '20px 16px 22px', color: 'var(--cs-rc-head-text)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <button onClick={back} aria-label={t('ledger.account.detail.back')} style={{ background: 'none', border: 'none', color: 'inherit', fontSize: 26, lineHeight: 1, padding: 0, cursor: 'pointer' }}>‹</button>
          <div style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{account.name}</div>
          <button onClick={() => setEditing(true)} aria-label={t('ledger.account.detail.edit')} style={{ background: 'none', border: '1px solid rgba(255,255,255,0.5)', borderRadius: '50%', width: 32, height: 32, display: 'grid', placeItems: 'center', color: 'inherit', cursor: 'pointer' }}>
            <Pencil size={16} />
          </button>
        </div>
        <div style={{ textAlign: 'center', marginTop: 14 }}>
          <div style={{ fontSize: 12, opacity: 0.8 }}>{t('ledger.account.detail.balance')}</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{fmt.money(account.balance ?? 0, account.currency)}</div>
        </div>
      </div>

      <div className="cs-body" style={{ padding: '8px 0 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4px 0 8px' }}>
          <button onClick={() => setDate(shiftMonthDate(date, -1, todayStr(), monthStartDay))} aria-label={t('month.prev')} style={navBtn}>‹</button>
          <button onClick={() => setPickerOpen(true)} style={{ background: 'none', border: 'none', color: 'var(--cs-text)', fontSize: 16, fontWeight: 600, padding: '4px 6px', cursor: 'pointer' }}>
            {t('ledger.month.label', { year, month })} ▾
          </button>
          <button onClick={() => setDate(shiftMonthDate(date, 1, todayStr(), monthStartDay))} aria-label={t('month.next')} style={navBtn}>›</button>
        </div>

        <div style={{ background: 'var(--cs-rc-card)', borderTop: '1px solid var(--cs-rc-rule)', minHeight: 200 }}>
          {txs === null
            ? <div style={{ textAlign: 'center', padding: '28px 0', color: 'var(--cs-text-mute)', fontSize: 13 }}>{t('common.loading')}</div>
            : groups.length === 0
              ? <div style={{ textAlign: 'center', padding: '28px 16px', color: 'var(--cs-text-mute)', fontSize: 13 }}>{t('ledger.account.detail.empty')}</div>
              : groups.map((g) => (
                <div key={g.date}>
                  <div style={{ padding: '10px 16px 6px', borderBottom: '1.5px dashed var(--cs-rc-rule)', fontSize: 13 }}>
                    <b style={{ color: 'var(--cs-text)' }}>{t('ledger.day.header', { date: shortDate(g.date), weekday: t(`date.weekday.${weekdayOf(g.date)}`) })}</b>
                  </div>
                  {g.items.map((tx) => <TxRow key={tx.id} tx={tx} perspective={account} />)}
                </div>
              ))}
        </div>
      </div>

      {pickerOpen && (
        <MonthPicker
          value={monthKey}
          onPick={(key) => { setPickerOpen(false); setDate(dateForMonth(key, todayStr(), monthStartDay)) }}
          onClose={() => setPickerOpen(false)}
        />
      )}
      {editing && <AccountSheet account={account} activeNormalCount={activeNormalCount} onClose={() => setEditing(false)} />}
    </div>
  )
}

export default LedgerAccountDetailPage
