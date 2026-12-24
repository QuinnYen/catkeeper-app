// /ledger/accounts/trips/:tripId — 某趟旅程的帳目明細：依日期分組，點一筆開記帳面板編輯；可切換顯示狀態、編輯旅程。
// 版面照帳戶明細頁（LedgerAccountDetailPage）。帳目與個人記帳是同一套資料，只是歸在 tripId 底下。
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Pencil } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from './LedgerContext'
import { tripMode, TRIP_MODES } from './summary'
import { tripHome } from '../fx/trips'
import { useTripTransactions } from '../fx/hooks'
import { setTripMode } from '../fx/data'
import { tripTotals, groupByDate } from '../fx/tripSummary'
import TripSheet from '../fx/TripSheet'
import TxRow from './TxRow'
import { weekdayOf, shortDate } from './dates'
import { ROUTES } from '../../routes'
import type { TripStatsMode } from '../../types/ledger'

const LedgerTripDetailPage = () => {
  const { tripId } = useParams()
  const navigate = useNavigate()
  const { uid, ledger, trips, showToast } = useLedger()
  const { t, fmt } = useI18n()
  const [sheet, setSheet] = useState(false)
  const trip = trips.find((x) => x.id === tripId && !x.deletedAt)
  const txs = useTripTransactions(uid, ledger.id, trip?.id, trip?.groupId)
  const groups = useMemo(() => (txs ? groupByDate(txs) : []), [txs])
  const back = () => navigate(ROUTES.ledgerTrips)

  if (!trip) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', padding: 16 }}>
        <button onClick={back} style={{ background: 'none', border: 'none', color: 'var(--cs-text)', fontSize: 14, cursor: 'pointer', padding: 0 }}>‹ {t('ledger.trip.detail.back')}</button>
        <div style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--cs-text-sub)', fontSize: 14 }}>{t('ledger.trip.detail.notFound')}</div>
      </div>
    )
  }

  const changeMode = async (mode: TripStatsMode) => {
    try {
      await setTripMode(uid, ledger.id, trip.id, mode)
    } catch (e) {
      console.error('Failed to change trip mode', e)
      showToast(t('fx.trip.failed'))
    }
  }
  const totals = txs ? tripTotals(txs, trip) : null

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 24px)' }}>
      <div className="cs-header" style={{ background: 'var(--cs-rc-head)', padding: '20px 16px 22px', color: 'var(--cs-rc-head-text)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <button onClick={back} aria-label={t('ledger.trip.detail.back')} style={{ background: 'none', border: 'none', color: 'inherit', fontSize: 26, lineHeight: 1, padding: 0, cursor: 'pointer' }}>‹</button>
          <div style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{trip.name}</div>
          <button onClick={() => setSheet(true)} aria-label={t('ledger.accounts.trips.editTrip')} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 6, display: 'flex' }}><Pencil size={18} /></button>
        </div>
        <div style={{ textAlign: 'center', marginTop: 14 }}>
          <div style={{ fontSize: 12, opacity: 0.8 }}>{trip.currency} → {tripHome(trip, ledger.baseCurrency)}{totals ? ` · ${t('ledger.accounts.trips.entries', { n: totals.count })}` : ''}</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{totals ? fmt.money(totals.base, ledger.baseCurrency) : '—'}</div>
          <div style={{ fontSize: 12, opacity: 0.8, marginTop: 2 }}>{t('ledger.trips.total')}</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
          <select
            value={tripMode(trip)} onChange={(e) => changeMode(e.target.value as TripStatsMode)} aria-label={t('ledger.accounts.trips.mode')}
            style={{ maxWidth: 200, border: '1px solid currentColor', borderRadius: 6, padding: '6px 8px', fontSize: 12, color: 'var(--cs-text)', background: 'var(--cs-card)' }}
          >
            {TRIP_MODES.slice().reverse().map((m) => <option key={m} value={m}>{t(`trip.mode.${m}`)}</option>)}
          </select>
        </div>
      </div>

      <div className="cs-body" style={{ padding: '8px 0 0' }}>
        <div style={{ background: 'var(--cs-rc-card)', borderTop: '1px solid var(--cs-rc-rule)', minHeight: 200 }}>
          {txs === null
            ? <div style={{ textAlign: 'center', padding: '28px 0', color: 'var(--cs-text-mute)', fontSize: 13 }}>{t('common.loading')}</div>
            : groups.length === 0
              ? <div style={{ textAlign: 'center', padding: '28px 16px', color: 'var(--cs-text-mute)', fontSize: 13 }}>{t('ledger.accounts.trips.noEntries')}</div>
              : groups.map((g) => (
                <div key={g.date}>
                  <div style={{ padding: '10px 16px 6px', borderBottom: '1.5px dashed var(--cs-rc-rule)', fontSize: 13 }}>
                    <b style={{ color: 'var(--cs-text)' }}>{t('ledger.day.header', { date: shortDate(g.date), weekday: t(`date.weekday.${weekdayOf(g.date)}`) })}</b>
                  </div>
                  {g.items.map((tx) => <TxRow key={tx.id} tx={tx} />)}
                </div>
              ))}
        </div>
      </div>

      {sheet && <TripSheet key={trip.id} trip={trip} onClose={() => setSheet(false)} onTrashed={back} />}
    </div>
  )
}

export default LedgerTripDetailPage
