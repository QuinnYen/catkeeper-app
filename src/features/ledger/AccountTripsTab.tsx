// /ledger/accounts?tab=trips — 旅程分頁：每趟旅程一列，可編輯旅程（記帳顯示狀態在編輯面板裡改），
// 點整列進旅程明細頁（LedgerTripDetailPage）。每頁 5 趟，頁碼在網址 ?page=（從明細頁返回時回到同一頁）；不足 5 趟的頁留空補滿，按鈕位置不跳動。
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronRight, Pencil } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from './LedgerContext'
import { liveTrips, tripHome } from '../fx/trips'
import TripSheet from '../fx/TripSheet'
import { ROUTES } from '../../routes'
import type { Trip } from '../../types/ledger'
import { Card } from '@/components/ui/card'
import { IconButton } from '@/components/ui/icon-button'
import Pager, { PAGE_SIZE } from './Pager'

const ROW_H = 64

const AccountTripsTab = () => {
  const { ledger, trips } = useLedger()
  const { t } = useI18n()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [sheet, setSheet] = useState<Trip | null>(null)
  const list = useMemo(() => liveTrips(trips), [trips])
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE))
  const page = Math.min(Math.max(1, Number(params.get('page')) || 1), pages)
  const goPage = (n: number) => { setParams({ tab: 'trips', ...(n > 1 ? { page: String(n) } : {}) }, { replace: true }); window.scrollTo({ top: 0 }) }
  const shown = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  if (list.length === 0) {
    return <Card className="block flex-row gap-0 py-0" style={{ padding: 16, fontSize: 13, color: 'var(--cs-text-mute)', textAlign: 'center' }}>{t('ledger.accounts.trips.empty')}</Card>
  }

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {shown.map((trip) => (
          <Card className="block flex-row gap-0 py-0" style={{ overflow: 'hidden', height: ROW_H, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 6, padding: '0 10px 0 4px' }} key={trip.id}>
            <button onClick={() => navigate(ROUTES.ledgerTrip(trip.id), { state: { fromList: true } })} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', color: 'var(--cs-text)', padding: '2px 6px' }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{trip.name}</span>
                <span style={{ display: 'block', fontSize: 11.5, color: 'var(--cs-text-sub)', marginTop: 2 }}>{trip.currency} → {tripHome(trip, ledger.baseCurrency)}</span>
              </span>
              <ChevronRight size={18} style={{ flexShrink: 0, color: 'var(--cs-text-sub)' }} />
            </button>
            <IconButton onClick={() => setSheet(trip)} aria-label={t('ledger.accounts.trips.editTrip')}><Pencil size={16} /></IconButton>
          </Card>
        ))}
        {pages > 1 && Array.from({ length: PAGE_SIZE - shown.length }, (_, i) => <div key={`pad${i}`} aria-hidden="true" style={{ height: ROW_H }} />)}
      </div>
      {pages > 1 && <Pager page={page} pages={pages} onChange={goPage} />}
      {sheet && <TripSheet key={sheet.id} trip={sheet} onClose={() => setSheet(null)} onTrashed={() => setSheet(null)} />}
    </>
  )
}

export default AccountTripsTab
