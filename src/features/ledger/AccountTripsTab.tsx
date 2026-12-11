// /ledger/accounts?tab=trips — 旅程分頁：每趟旅程一列，可切換記帳顯示狀態（不顯示／顯示不計入／顯示並計入）、編輯旅程，
// 點開看這趟旅程的帳目並編輯。帳目與個人記帳是同一套資料，只是歸在 tripId 底下。
import { useMemo, useState, type CSSProperties } from 'react'
import { ChevronDown, ChevronRight, Pencil } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from './LedgerContext'
import { tripMode, TRIP_MODES } from './summary'
import { liveTrips, tripHome } from '../fx/trips'
import { useTripTransactions } from '../fx/hooks'
import { setTripMode } from '../fx/data'
import { tripTotals, groupByDate } from '../fx/tripSummary'
import TripSheet from '../fx/TripSheet'
import TxRow from './TxRow'
import type { Trip, TripStatsMode } from '../../types/ledger'

const card: CSSProperties = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)' }

const TripEntries = ({ trip }: { trip: Trip }) => {
  const { uid, ledger } = useLedger()
  const { t, fmt } = useI18n()
  const txs = useTripTransactions(uid, ledger.id, trip.id, trip.groupId)
  const groups = useMemo(() => (txs ? groupByDate(txs) : []), [txs])
  if (txs === null) return <div style={{ padding: 14, fontSize: 13, color: 'var(--cs-text-mute)', textAlign: 'center' }}>{t('common.loading')}</div>
  if (txs.length === 0) return <div style={{ padding: 14, fontSize: 13, color: 'var(--cs-text-mute)', textAlign: 'center' }}>{t('ledger.accounts.trips.noEntries')}</div>
  const totals = tripTotals(txs, trip)
  return (
    <div>
      <div style={{ padding: '6px 14px 8px', fontSize: 12, color: 'var(--cs-text-sub)' }}>
        {t('ledger.accounts.trips.entries', { n: totals.count })} · {t('ledger.accounts.trips.total', { amount: fmt.money(totals.base, ledger.baseCurrency) })}
      </div>
      {groups.flatMap((g) => g.items).map((tx) => <TxRow key={tx.id} tx={tx} />)}
    </div>
  )
}

const AccountTripsTab = () => {
  const { uid, ledger, trips, showToast } = useLedger()
  const { t } = useI18n()
  const [openId, setOpenId] = useState<string | null>(null)
  const [sheet, setSheet] = useState<Trip | null>(null)
  const list = useMemo(() => liveTrips(trips), [trips])

  const changeMode = async (trip: Trip, mode: TripStatsMode) => {
    try {
      await setTripMode(uid, ledger.id, trip.id, mode)
    } catch (e) {
      console.error('Failed to change trip mode', e)
      showToast(t('fx.trip.failed'))
    }
  }

  if (list.length === 0) {
    return <div style={{ ...card, padding: 16, fontSize: 13, color: 'var(--cs-text-mute)', textAlign: 'center' }}>{t('ledger.accounts.trips.empty')}</div>
  }

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {list.map((trip) => {
          const open = openId === trip.id
          const Chevron = open ? ChevronDown : ChevronRight
          return (
            <div key={trip.id} style={{ ...card, overflow: 'hidden' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 10px 10px 4px' }}>
                <button onClick={() => setOpenId(open ? null : trip.id)} aria-expanded={open} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', color: 'var(--cs-text)', padding: '2px 6px' }}>
                  <Chevron size={18} style={{ flexShrink: 0, color: 'var(--cs-text-sub)' }} />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{trip.name}</span>
                    <span style={{ display: 'block', fontSize: 11.5, color: 'var(--cs-text-sub)', marginTop: 2 }}>{trip.currency} → {tripHome(trip, ledger.baseCurrency)}</span>
                  </span>
                </button>
                <select
                  value={tripMode(trip)} onChange={(e) => changeMode(trip, e.target.value as TripStatsMode)} aria-label={t('ledger.accounts.trips.mode')}
                  style={{ maxWidth: 150, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '6px 8px', fontSize: 12, color: 'var(--cs-text)', background: 'var(--cs-card)' }}
                >
                  {TRIP_MODES.slice().reverse().map((m) => <option key={m} value={m}>{t(`trip.mode.${m}`)}</option>)}
                </select>
                <button onClick={() => setSheet(trip)} aria-label={t('ledger.accounts.trips.editTrip')} style={{ background: 'none', border: 'none', color: 'var(--cs-text-sub)', cursor: 'pointer', padding: 6, display: 'flex' }}><Pencil size={16} /></button>
              </div>
              {open && <div style={{ borderTop: '0.5px solid var(--cs-border)', background: 'var(--cs-rc-card)' }}><TripEntries trip={trip} /></div>}
            </div>
          )
        })}
      </div>
      {sheet && <TripSheet key={sheet.id} trip={sheet} onClose={() => setSheet(null)} onTrashed={() => setOpenId(null)} />}
    </>
  )
}

export default AccountTripsTab
