// /fx/trips — 管理旅程。點旅程列＝設成目前旅程並回計算機，列右側的箭頭進旅程明細。
// 底部列：匯率（回計算機）／新增旅程（中間凸起）／垃圾桶（右下角）；首頁在右上角。
import RowsSkeleton from '../../components/RowsSkeleton'
import { useState, type CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronRight, ChevronLeft, Trash2, ArrowLeftRight } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import FeatureTabBar from '../../components/FeatureTabBar'
import UserHeader from '../../components/UserHeader'
import { useLedger } from '../ledger/LedgerContext'
import HomeButton from '../../components/HomeButton'
import TripSheet from './TripSheet'
import { setTripEnded, setCurrentTrip } from './data'
import { useFxSettings } from './hooks'
import { liveTrips, tripHome, sortTrips, normalizeTripSort, TRIP_SORTS, TRIP_PAGE_SIZE, pageCount, clampPage, pageOfId, pageSlice } from './trips'
import { tripMode } from '../ledger/summary'
import { readTripSort, writeTripSort } from './fxLocalPrefs'
import { ROUTES } from '../../routes'
import type { Trip } from '../../types/ledger'
import { NativeSelect } from '@/components/ui/native-select'

const card: CSSProperties = { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', background: 'none', border: 'none', padding: '9px 12px', cursor: 'pointer' }
// 列高固定：清單區的最小高度＝一整頁的高度，最後一頁不足時下方留白，翻頁鈕才不會跳動
const ROW_H = 56
const ROW_GAP = 8
const rowBox = (on: boolean): CSSProperties => ({ display: 'flex', alignItems: 'stretch', height: ROW_H, boxSizing: 'border-box', background: 'var(--cs-card)', borderRadius: 6, border: `${on ? 1.5 : 0.5}px solid ${on ? 'var(--cs-rc-stamp)' : 'var(--cs-border)'}` })
const pagerBtn = (disabled: boolean): CSSProperties => ({ background: 'var(--cs-card)', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '6px 14px', color: 'var(--cs-text)', display: 'flex', alignItems: 'center', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.4 : 1 })

// 一列旅程（兩行精簡：名稱，幣別對與計入統計標記）：點列設成目前旅程，右側「明細」進明細
const TripRow = ({ trip, base, current, onPick, onDetail, onToggleEnded }: { trip: Trip; base: string; current: boolean; onPick: () => void; onDetail: () => void; onToggleEnded: () => void }) => {
  const { t } = useI18n()
  return (
    <div style={rowBox(current)}>
      <button onClick={onPick} aria-pressed={current} style={card}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 500, color: 'var(--cs-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{trip.name}</span>
          <span style={{ display: 'block', fontSize: 12, color: 'var(--cs-text-sub)', marginTop: 1 }}>
            {[`${trip.currency} → ${tripHome(trip, base)}`, tripMode(trip) === 'count' ? t('fx.trip.statsBadge') : null, trip.ended ? t('fx.trip.endedBadge') : null].filter(Boolean).join(' · ')}
          </span>
        </span>
        {current && <Check size={18} color="var(--cs-rc-stamp)" aria-label={t('fx.trips.current')} style={{ flexShrink: 0 }} />}
      </button>
      <button onClick={onToggleEnded} style={{ background: 'none', border: 'none', borderLeft: '0.5px solid var(--cs-border)', padding: '0 10px', color: trip.ended ? 'var(--cs-success)' : 'var(--cs-warn)', cursor: 'pointer', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>
        {t(trip.ended ? 'fx.trips.reopen' : 'fx.trips.end')}
      </button>
      <button onClick={onDetail} aria-label={t('fx.calc.detail')} style={{ background: 'none', border: 'none', borderLeft: '0.5px solid var(--cs-border)', padding: '0 10px 0 12px', color: 'var(--cs-text-sub)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 2, fontSize: 13 }}>
        {t('fx.trips.detailLink')}
        <ChevronRight size={16} />
      </button>
    </div>
  )
}

const TripListPage = () => {
  const { uid, ledger, trips, tripsReady } = useLedger()
  const { t } = useI18n()
  const navigate = useNavigate()
  const [sheet, setSheet] = useState(false)
  const [sort, setSort] = useState(() => normalizeTripSort(readTripSort(localStorage, uid)))
  const list = sortTrips(liveTrips(trips), sort)
  const { settings } = useFxSettings(uid)
  const currentId = settings.currentTripByLedger[ledger.id]
  // 分頁：每頁 3 趟。page 是 null 時（剛進來）停在目前旅程所在頁；翻頁或換排序後用明確的頁碼（換排序回第 1 頁）
  const [page, setPage] = useState<number | null>(null)
  const pages = pageCount(list.length)
  const shownPage = clampPage(page ?? pageOfId(list, currentId), list.length)
  const pickSort = (v: string) => { setSort(v); setPage(0); writeTripSort(localStorage, uid, v) }
  const detail = (id: string) => navigate(ROUTES.fxTrip(id))
  // 設成目前旅程（null＝無旅程，只換算）後回計算機
  // replace：從新增旅程面板來的時候，用「取代」換頁，蓋掉面板為了手機返回鍵多推的那一筆記錄（見 hooks/useBackClose.ts）
  const pick = (id: string | null, replace = false) => {
    setCurrentTrip(uid, ledger.id, id).catch((e) => console.error('Failed to save current trip', e))
    navigate(ROUTES.fx, { replace })
  }
  const toggleEnded = (trip: Trip) => { setTripEnded(uid, ledger.id, trip.id, !trip.ended).catch((e) => console.error('Failed to toggle trip ended', e)) }
  const noneOn = !list.some((x) => x.id === currentId)

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>
      <UserHeader right={<HomeButton />} />
      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button onClick={() => navigate(ROUTES.fx)} aria-label={t('tab.fx')} style={{ background: 'none', border: 'none', color: 'var(--cs-text)', fontSize: 26, lineHeight: 1, padding: 0, cursor: 'pointer' }}>‹</button>
          <div style={{ flex: 1, fontSize: 17, fontWeight: 600, color: 'var(--cs-text)' }}>{t('fx.trips.title')}</div>
          {tripsReady && (
            <button onClick={() => pick(null)} aria-pressed={noneOn} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 12px', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer', border: '1.5px solid var(--cs-rc-stamp)', background: noneOn ? 'var(--cs-rc-stamp)' : 'transparent', color: noneOn ? 'var(--cs-rc-stamp-text)' : 'var(--cs-text)' }}>
              {noneOn && <Check size={14} aria-hidden="true" />}{t('fx.trips.none')}
            </button>
          )}
        </div>
        {!tripsReady && <RowsSkeleton rows={4} height={ROW_H} gap={ROW_GAP} />}
        {tripsReady && list.length === 0 && (
          <div style={{ textAlign: 'center', padding: '24px 8px', color: 'var(--cs-text-sub)', fontSize: 14, lineHeight: 1.7 }}>{t('fx.trips.empty')}</div>
        )}
        {tripsReady && list.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, margin: '8px 2px -4px' }}>
            <span style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{t('fx.trips.listLabel', { n: list.length })}</span>
            <label style={{ fontSize: 12, color: 'var(--cs-text-sub)', display: 'flex', alignItems: 'center', gap: 6 }}>
              {t('fx.trips.sort')}
              <NativeSelect style={{ border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '4px 6px', fontSize: 12, color: 'var(--cs-text)', background: 'var(--cs-card)' }} value={sort} onChange={(e) => pickSort(e.target.value)} aria-label={t('fx.trips.sort')}>
                {TRIP_SORTS.map((k) => <option key={k} value={k}>{t(`fx.trips.sort.${k}`)}</option>)}
              </NativeSelect>
            </label>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: ROW_GAP, ...(tripsReady && list.length > 0 && { minHeight: TRIP_PAGE_SIZE * ROW_H + (TRIP_PAGE_SIZE - 1) * ROW_GAP }) }}>
        {pageSlice(list, shownPage).map((trip) => <TripRow key={trip.id} trip={trip} base={ledger.baseCurrency} current={trip.id === currentId} onPick={() => pick(trip.id)} onDetail={() => detail(trip.id)} onToggleEnded={() => toggleEnded(trip)} />)}
        </div>
        {tripsReady && pages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
            <button onClick={() => setPage(shownPage - 1)} disabled={shownPage === 0} aria-label={t('fx.trips.prevPage')} style={pagerBtn(shownPage === 0)}><ChevronLeft size={18} /></button>
            <span aria-live="polite" style={{ fontSize: 13, color: 'var(--cs-text-sub)', fontVariantNumeric: 'tabular-nums' }}>{shownPage + 1} / {pages}</span>
            <button onClick={() => setPage(shownPage + 1)} disabled={shownPage >= pages - 1} aria-label={t('fx.trips.nextPage')} style={pagerBtn(shownPage >= pages - 1)}><ChevronRight size={18} /></button>
          </div>
        )}
      </div>
      <FeatureTabBar start={{ Icon: ArrowLeftRight, label: 'tab.fx', onClick: () => navigate(ROUTES.fx) }} action={{ label: 'fx.tab.addTrip', onClick: () => setSheet(true) }} end={{ Icon: Trash2, label: 'fx.tab.trash', onClick: () => navigate(ROUTES.fxTrash) }} />
      {sheet && <TripSheet onClose={(id) => { setSheet(false); if (id) pick(id, true) }} />}
    </div>
  )
}

export default TripListPage
