// /ledger/accounts?tab=trips — 旅程分頁：每趟旅程一列，可切換記帳顯示狀態（不顯示／顯示不計入／顯示並計入）、編輯旅程，
// 點整列進旅程明細頁（LedgerTripDetailPage）。每頁 5 趟，頁碼在網址 ?page=（從明細頁返回時回到同一頁）；不足 5 趟的頁留空補滿，按鈕位置不跳動。
import { useMemo, useState, type CSSProperties } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronRight, Pencil } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from './LedgerContext'
import { tripMode, TRIP_MODES } from './summary'
import { liveTrips, tripHome } from '../fx/trips'
import { setTripMode } from '../fx/data'
import TripSheet from '../fx/TripSheet'
import { ROUTES } from '../../routes'
import type { Trip, TripStatsMode } from '../../types/ledger'
import { NativeSelect } from '@/components/ui/native-select'

const PAGE_SIZE = 5
const ROW_H = 64
const card: CSSProperties = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)' }

const pagerBtn = (active: boolean, disabled: boolean): CSSProperties => ({
  minWidth: 34, height: 34, borderRadius: 8, border: active ? 'none' : '0.5px solid var(--cs-border)', fontSize: 14, fontWeight: active ? 700 : 400,
  background: active ? 'var(--cs-rc-head)' : 'var(--cs-card)', color: active ? 'var(--cs-rc-head-text)' : 'var(--cs-text)', opacity: disabled ? 0.35 : 1, cursor: disabled ? 'default' : 'pointer',
})

const AccountTripsTab = () => {
  const { uid, ledger, trips, showToast } = useLedger()
  const { t } = useI18n()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [sheet, setSheet] = useState<Trip | null>(null)
  const list = useMemo(() => liveTrips(trips), [trips])
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE))
  const page = Math.min(Math.max(1, Number(params.get('page')) || 1), pages)
  const goPage = (n: number) => { setParams({ tab: 'trips', ...(n > 1 ? { page: String(n) } : {}) }, { replace: true }); window.scrollTo({ top: 0 }) }
  const shown = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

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
        {shown.map((trip) => (
          <div key={trip.id} style={{ ...card, overflow: 'hidden', height: ROW_H, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 6, padding: '0 10px 0 4px' }}>
            <button onClick={() => navigate(ROUTES.ledgerTrip(trip.id))} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', color: 'var(--cs-text)', padding: '2px 6px' }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{trip.name}</span>
                <span style={{ display: 'block', fontSize: 11.5, color: 'var(--cs-text-sub)', marginTop: 2 }}>{trip.currency} → {tripHome(trip, ledger.baseCurrency)}</span>
              </span>
              <ChevronRight size={18} style={{ flexShrink: 0, color: 'var(--cs-text-sub)' }} />
            </button>
            <NativeSelect style={{ maxWidth: 150, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '6px 8px', fontSize: 12, color: 'var(--cs-text)', background: 'var(--cs-card)' }}
              value={tripMode(trip)} onChange={(e) => changeMode(trip, e.target.value as TripStatsMode)} aria-label={t('ledger.accounts.trips.mode')}
            >
              {TRIP_MODES.slice().reverse().map((m) => <option key={m} value={m}>{t(`trip.mode.${m}`)}</option>)}
            </NativeSelect>
            <button onClick={() => setSheet(trip)} aria-label={t('ledger.accounts.trips.editTrip')} style={{ background: 'none', border: 'none', color: 'var(--cs-text-sub)', cursor: 'pointer', padding: 6, display: 'flex' }}><Pencil size={16} /></button>
          </div>
        ))}
        {pages > 1 && Array.from({ length: PAGE_SIZE - shown.length }, (_, i) => <div key={`pad${i}`} aria-hidden="true" style={{ height: ROW_H }} />)}
      </div>
      {pages > 1 && (
        <nav aria-label={t('ledger.trips.page', { n: page })} style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 14 }}>
          <button onClick={() => goPage(page - 1)} disabled={page === 1} aria-label={t('ledger.trips.prevPage')} style={pagerBtn(false, page === 1)}>‹</button>
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <button key={n} onClick={() => goPage(n)} aria-current={n === page ? 'page' : undefined} aria-label={t('ledger.trips.page', { n })} style={pagerBtn(n === page, false)}>{n}</button>
          ))}
          <button onClick={() => goPage(page + 1)} disabled={page === pages} aria-label={t('ledger.trips.nextPage')} style={pagerBtn(false, page === pages)}>›</button>
        </nav>
      )}
      {sheet && <TripSheet key={sheet.id} trip={sheet} onClose={() => setSheet(null)} onTrashed={() => setSheet(null)} />}
    </>
  )
}

export default AccountTripsTab
