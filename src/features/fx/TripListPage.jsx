// /fx/trips — 管理旅程。點旅程列＝設成目前旅程並回計算機，列右側的箭頭進旅程明細。
// 底部列：匯率（回計算機）／新增旅程（中間凸起）／垃圾桶（右下角）；首頁在右上角。
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plane, Check, ChevronRight, Trash2, ArrowLeftRight } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import FeatureTabBar from '../../components/FeatureTabBar'
import UserHeader from '../../components/UserHeader'
import { useLedger } from '../ledger/LedgerContext'
import HomeButton from '../../components/HomeButton'
import TripSheet from './TripSheet'
import { liveTrips, tripHome, sortTrips, normalizeTripSort, TRIP_SORTS } from './trips'
import { tripMode } from '../ledger/summary'
import { useTripTransactions, useFxRates } from './hooks'
import { pairRate } from './fxMath'
import { tripCardStats } from './tripSummary'
import { shortDate } from '../ledger/dates'
import { readCurrentTripId, writeCurrentTripId, readTripSort, writeTripSort } from './fxLocalPrefs'
import { ROUTES } from '../../routes'

const card = { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', background: 'none', border: 'none', padding: 14, cursor: 'pointer' }
const rowBox = (on) => ({ display: 'flex', alignItems: 'stretch', background: 'var(--cs-card)', borderRadius: 6, border: `${on ? 1.5 : 0.5}px solid ${on ? 'var(--cs-rc-stamp)' : 'var(--cs-border)'}` })
const iconCircle = { width: 38, height: 38, borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'var(--cs-soft)', color: 'var(--cs-text-sub)', flexShrink: 0 }

// 一張旅程卡片：點卡片設成目前旅程，右上的「明細」進旅程明細。
// 總花費、期間、天數與預算進度從這趟旅程的帳目算（和明細頁同一個 hook）；算好後用 onStats 回報給清單（排序用）。載入前先顯示「…」
const TripCard = ({ trip, uid, base, current, onPick, onDetail, onStats }) => {
  const { t, fmt } = useI18n()
  const { ledger } = useLedger()
  const txs = useTripTransactions(uid, ledger.id, trip.id, trip.groupId)
  const stats = useMemo(() => (txs ? tripCardStats(txs, trip) : null), [txs, trip])
  useEffect(() => { if (stats) onStats(trip.id, stats) }, [stats, trip.id, onStats])
  const home = tripHome(trip, base)
  const { rates, loading } = useFxRates([base, home])
  const k = home === base ? 1 : (loading ? null : pairRate(rates, base, home))
  const shown = k != null ? home : base
  const total = stats ? fmt.money(stats.base * (k ?? 1), shown) : '…'
  const spent = stats && k != null ? stats.base * k : null
  const budget = trip.budget > 0 ? trip.budget : null
  const over = budget != null && spent != null && spent > budget
  const pct = budget != null && spent != null ? Math.min(100, Math.max(0, (spent / budget) * 100)) : 0
  const period = stats?.from ? `${shortDate(stats.from)}${stats.to !== stats.from ? `–${shortDate(stats.to)}` : ''} · ${t('fx.trips.days', { n: stats.days })} · ${t('fx.trip.count', { n: stats.count })}` : stats ? t('fx.trips.noEntries') : ' '
  return (
    <div style={rowBox(current)}>
      <button onClick={onPick} aria-pressed={current} style={{ ...card, flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span aria-hidden="true" style={iconCircle}><Plane size={18} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: 'var(--cs-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{trip.name}</span>
            <span style={{ display: 'block', fontSize: 12, color: 'var(--cs-text-sub)', marginTop: 2 }}>
              {[`${trip.currency} → ${home}`, tripMode(trip) === 'count' ? t('fx.trip.statsBadge') : null].filter(Boolean).join(' · ')}
            </span>
          </span>
          {current && <Check size={18} color="var(--cs-rc-stamp)" aria-label={t('fx.trips.current')} style={{ flexShrink: 0 }} />}
        </span>
        <span style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontFamily: 'var(--cs-rc-mono)', fontVariantNumeric: 'tabular-nums', fontSize: 22, fontWeight: 700, color: 'var(--cs-text)' }}>{total}</span>
          {stats && trip.currency !== shown && <span style={{ fontSize: 12.5, color: 'var(--cs-text-sub)', fontVariantNumeric: 'tabular-nums' }}>{fmt.money(stats.own, trip.currency)}</span>}
        </span>
        <span style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{period}</span>
        {budget != null && (
          <span style={{ display: 'block' }}>
            <span role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} style={{ display: 'block', height: 6, borderRadius: 3, background: 'var(--cs-soft-2)', overflow: 'hidden' }}>
              <span style={{ display: 'block', width: `${pct}%`, height: '100%', background: over ? 'var(--cs-danger)' : 'var(--cs-rc-stamp)' }} />
            </span>
            <span style={{ display: 'block', fontSize: 11.5, marginTop: 4, color: over ? 'var(--cs-danger)' : 'var(--cs-text-sub)', fontVariantNumeric: 'tabular-nums' }}>
              {spent == null ? '…' : over ? t('fx.trip.over', { amount: fmt.money(spent - budget, home) }) : t('fx.trip.remaining', { amount: fmt.money(budget - spent, home) })} · {t('fx.trip.budgetTitle')} {fmt.money(budget, home)}
            </span>
          </span>
        )}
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
  const [statsById, setStatsById] = useState({}) // 各旅程卡片回報的摘要（花費排序用）
  const onStats = useCallback((id, st) => setStatsById((m) => (m[id]?.base === st.base && m[id]?.count === st.count ? m : { ...m, [id]: st })), [])
  const list = sortTrips(liveTrips(trips), sort, statsById)
  const pickSort = (v) => { setSort(v); writeTripSort(localStorage, uid, v) }
  const currentId = readCurrentTripId(localStorage, uid, ledger.id)
  const detail = (id) => navigate(ROUTES.fxTrip(id))
  // 設成目前旅程（null＝不選旅程，只換算）後回計算機
  // replace：從新增旅程面板來的時候，用「取代」換頁，蓋掉面板為了手機返回鍵多推的那一筆記錄（見 hooks/useBackClose.js）
  const pick = (id, replace = false) => {
    writeCurrentTripId(localStorage, uid, ledger.id, id)
    navigate(ROUTES.fx, { replace })
  }
  const noneOn = !list.some((x) => x.id === currentId)

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 24px)' }}>
      <UserHeader right={<HomeButton />} />
      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button onClick={() => navigate(ROUTES.fx)} aria-label={t('tab.fx')} style={{ background: 'none', border: 'none', color: 'var(--cs-text)', fontSize: 26, lineHeight: 1, padding: 0, cursor: 'pointer' }}>‹</button>
          <div style={{ fontSize: 17, fontWeight: 600, color: 'var(--cs-text)' }}>{t('fx.trips.title')}</div>
        </div>
        {!tripsReady && <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--cs-text-sub)' }}>{t('common.loading')}</div>}
        {tripsReady && (
          <div style={{ ...rowBox(noneOn), borderStyle: 'dashed' }}>
            <button onClick={() => pick(null)} aria-pressed={noneOn} style={card}>
              <span aria-hidden="true" style={iconCircle}><Plane size={18} /></span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 500, color: 'var(--cs-text)' }}>{t('fx.calc.noTripOption')}</span>
              {noneOn && <Check size={18} color="var(--cs-rc-stamp)" aria-label={t('fx.trips.current')} style={{ flexShrink: 0 }} />}
            </button>
          </div>
        )}
        {tripsReady && list.length === 0 && (
          <div style={{ textAlign: 'center', padding: '24px 8px', color: 'var(--cs-text-sub)', fontSize: 14, lineHeight: 1.7 }}>{t('fx.trips.empty')}</div>
        )}
        {tripsReady && list.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, margin: '8px 2px -4px' }}>
            <span style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{t('fx.trips.listLabel', { n: list.length })}</span>
            <label style={{ fontSize: 12, color: 'var(--cs-text-sub)', display: 'flex', alignItems: 'center', gap: 6 }}>
              {t('fx.trips.sort')}
              <select value={sort} onChange={(e) => pickSort(e.target.value)} aria-label={t('fx.trips.sort')} style={{ border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '4px 6px', fontSize: 12, color: 'var(--cs-text)', background: 'var(--cs-card)' }}>
                {TRIP_SORTS.map((k) => <option key={k} value={k}>{t(`fx.trips.sort.${k}`)}</option>)}
              </select>
            </label>
          </div>
        )}
        {list.map((trip) => <TripCard key={trip.id} trip={trip} uid={uid} base={ledger.baseCurrency} onStats={onStats} current={trip.id === currentId} onPick={() => pick(trip.id)} onDetail={() => detail(trip.id)} />)}
      </div>
      <FeatureTabBar start={{ Icon: ArrowLeftRight, label: 'tab.fx', onClick: () => navigate(ROUTES.fx) }} action={{ label: 'fx.tab.addTrip', onClick: () => setSheet(true) }} end={{ Icon: Trash2, label: 'fx.tab.trash', onClick: () => navigate(ROUTES.fxTrash) }} />
      {sheet && <TripSheet onClose={(id) => { setSheet(false); if (id) pick(id, true) }} />}
    </div>
  )
}

export default TripListPage
