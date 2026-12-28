// /fx/trips/:tripId — 旅程明細：總花費卡、依日期分組的帳目列表、底部「記帳」開啟記帳面板（帶入這趟旅程）。
// 帳目就是個人記帳的一般帳目（只是帶 tripId），點一筆開同一個面板編輯。
import { useMemo, useState } from 'react'
import type { Transaction } from '../../types/ledger'
import { useNavigate, useParams } from 'react-router-dom'
import { Pencil, ArrowLeftRight, Plane, Trash2 } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import FeatureTabBar from '../../components/FeatureTabBar'
import UserHeader from '../../components/UserHeader'
import { useLedger } from '../ledger/LedgerContext'
import TxBadge from '../ledger/TxBadge'
import { entryHeadline } from '../ledger/entryDraft'
import { groupTag } from '../ledger/source'
import { shortDate, todayStr, weekdayOf } from '../ledger/dates'
import { useTripTransactions, useFxRates } from './hooks'
import { pairRate } from './fxMath'
import { tripHome } from './trips'
import { tripTotals, groupByDate } from './tripSummary'
import HomeButton from '../../components/HomeButton'
import TripSheet from './TripSheet'
import { trashTrip } from './data'
import { TRASH_DAYS } from './trash'
import { ROUTES } from '../../routes'
import { confirmDialog } from '../../utils/dialogs'

const TripDetailPage = () => {
  const { tripId } = useParams()
  const { uid, ledger, accounts, trips, tripsReady, catName, openEntry, showToast } = useLedger()
  const { t, fmt } = useI18n()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const trip = trips.find((x) => x.id === tripId && !x.deletedAt)
  const txs = useTripTransactions(uid, ledger.id, trip ? tripId : null, trip?.groupId)
  const base = ledger.baseCurrency
  // 總花費與預算以母國貨幣顯示：帳目以統計幣別存（baseAmount），母國貨幣不同時用即時匯率換算（約略值）；匯率還沒到就先用統計幣別
  const home = trip ? tripHome(trip, base) : base
  const { rates, loading: ratesLoading } = useFxRates([base, home])
  const k = home === base ? 1 : (ratesLoading ? null : pairRate(rates, base, home))
  const shownCurrency = k != null ? home : base
  const money = (v: number) => fmt.money(v * (k ?? 1), shownCurrency)
  const totals = useMemo(() => (trip && txs ? tripTotals(txs, trip) : null), [trip, txs])
  const groups = useMemo(() => (txs ? groupByDate(txs) : []), [txs])
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts])

  // 刪除旅程＝移到垃圾桶（30 天內可還原）；底部列最右一格
  const deleteTrip = async () => {
    if (!await confirmDialog(t('fx.trip.deleteConfirm', { name: trip!.name, days: TRASH_DAYS }), { danger: true })) return
    try {
      await trashTrip(uid, ledger.id, trip!.id)
      navigate(ROUTES.fxTrips, { replace: true })
    } catch (e) {
      console.error('Failed to move trip to trash', e)
      showToast?.(t('fx.trip.failed'))
    }
  }

  if (!tripsReady || !trip) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>
        <UserHeader right={<HomeButton />}>
          <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', marginTop: 7, lineHeight: 1, padding: '0 36px' }}>
            <button onClick={() => navigate(ROUTES.fxTrips)} aria-label={t('fx.trip.back')} style={{ position: 'absolute', left: -6, top: -10, width: 40, height: 36, background: 'none', border: 'none', color: 'var(--cs-rc-head-text)', fontSize: 26, lineHeight: 1, padding: 0, cursor: 'pointer' }}>‹</button>
            <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-rc-head-text)' }}>{t('fx.trips.title')}</span>
          </div>
        </UserHeader>
        <div style={{ textAlign: 'center', padding: '48px 16px', color: 'var(--cs-text-sub)', fontSize: 14 }}>{t(tripsReady ? 'fx.trip.notFound' : 'common.loading')}</div>
        <FeatureTabBar start={{ Icon: ArrowLeftRight, label: 'tab.fx', onClick: () => navigate(ROUTES.fx) }} />
      </div>
    )
  }

  const renderRow = (tx: Transaction) => {
    const account = accountById.get(tx.accountId)
    const transfer = tx.type === 'transfer'
    const label = transfer ? t('ledger.kind.transfer') : catName(tx.type, tx.category)
    const headline = transfer ? (tx.note || label) : entryHeadline(tx, () => label)
    const sub = [
      account?.name,
      !transfer && (tx.title || tx.note) ? label : null,
      groupTag(tx, t),
      !transfer && tx.currency !== shownCurrency ? `≈ ${money(tx.baseAmount)}` : null,
    ].filter(Boolean).join(' · ')
    const tone = tx.type === 'income' ? 'var(--cs-rc-get)' : transfer ? 'var(--cs-text-sub)' : 'var(--cs-rc-owe)'
    const amountText = `${transfer ? '' : tx.type === 'income' ? '+' : '−'}${fmt.money(tx.amount, tx.currency)}`
    return (
      <button
        key={tx.id} onClick={() => openEntry(tx)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', background: 'none', border: 'none', borderBottom: '0.5px solid var(--cs-border)', textAlign: 'left', cursor: 'pointer' }}
      >
        <TxBadge tx={tx} tone={tone} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 500, color: 'var(--cs-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{headline}</span>
          <span style={{ display: 'block', fontSize: 11.5, color: 'var(--cs-text-sub)', marginTop: 2 }}>{sub}</span>
        </span>
        <span style={{ fontSize: 15, fontWeight: 600, color: tone, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{amountText}</span>
      </button>
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>
      <UserHeader right={<HomeButton />}>
        {/* 旅程名稱放在 header 裡（高度與計算機頁一樣 117px，兩頁互切不跳動）；幣別與筆數在下方內容區 */}
        <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', alignItems: 'baseline', marginTop: 7, lineHeight: 1, padding: '0 36px' }}>
          <button onClick={() => navigate(ROUTES.fxTrips)} aria-label={t('fx.trip.back')} style={{ position: 'absolute', left: -6, top: -10, width: 40, height: 36, background: 'none', border: 'none', color: 'var(--cs-rc-head-text)', fontSize: 26, lineHeight: 1, padding: 0, cursor: 'pointer' }}>‹</button>
          <span style={{ minWidth: 0, fontSize: 16, fontWeight: 600, color: 'var(--cs-rc-head-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{trip.name}</span>
        </div>
      </UserHeader>

      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', margin: '0 2px -4px' }}>
          {trip.currency} → {home}{totals ? ` · ${t('fx.trip.count', { n: totals.count })}` : ''}
        </div>
        <div style={{ background: 'var(--cs-card)', border: '0.5px solid var(--cs-border)', borderRadius: 6 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', padding: '12px 14px', borderBottom: '0.5px solid var(--cs-border)' }}>
            <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--cs-text)' }}>{t('fx.trip.total')}</span>
            {trip.currency !== shownCurrency && totals && <span style={{ fontSize: 13, color: 'var(--cs-text-sub)', fontVariantNumeric: 'tabular-nums' }}>{fmt.money(totals.own, trip.currency)}</span>}
          </div>
          <div style={{ padding: '14px 14px 16px', fontFamily: 'var(--cs-rc-mono)', fontVariantNumeric: 'tabular-nums', fontSize: 32, fontWeight: 700, color: 'var(--cs-text)', textAlign: 'right' }}>
            {totals ? `${k != null && home !== base ? '≈ ' : ''}${money(totals.base)}` : '…'}
          </div>
        </div>

        {/* 預算（選填，母國貨幣）：進度條與剩餘；超過預算用警示色 */}
        {(trip.budget ?? 0) > 0 && (() => {
          const budget = trip.budget as number
          const spent = totals && k != null ? totals.base * k : null
          const over = spent != null && spent > budget
          const pct = spent != null ? Math.min(100, Math.max(0, (spent / budget) * 100)) : 0
          return (
            <div style={{ background: 'var(--cs-card)', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '12px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--cs-text)' }}>{t('fx.trip.budgetTitle')}</span>
                <span style={{ fontSize: 13, color: 'var(--cs-text-sub)', fontVariantNumeric: 'tabular-nums' }}>{fmt.money(budget, home)}</span>
              </div>
              <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} style={{ height: 8, borderRadius: 4, background: 'var(--cs-soft-2)', margin: '10px 0 8px', overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: over ? 'var(--cs-danger)' : 'var(--cs-rc-stamp)' }} />
              </div>
              <div style={{ fontSize: 12, color: over ? 'var(--cs-danger)' : 'var(--cs-text-sub)', fontVariantNumeric: 'tabular-nums' }}>
                {spent == null ? '…' : over ? t('fx.trip.over', { amount: fmt.money(spent - budget, home) }) : t('fx.trip.remaining', { amount: fmt.money(budget - spent, home) })}
              </div>
            </div>
          )
        })()}

        {txs === null && <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--cs-text-mute)', fontSize: 13 }}>{t('common.loading')}</div>}
        {txs?.length === 0 && <div style={{ textAlign: 'center', padding: '24px 8px', color: 'var(--cs-text-sub)', fontSize: 14, lineHeight: 1.7 }}>{t('fx.trip.empty')}</div>}
        {groups.map((g) => (
          <div key={g.date} style={{ background: 'var(--cs-rc-card)', border: '0.5px solid var(--cs-border)', borderRadius: 6, overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', padding: '10px 16px 8px', borderBottom: '1.5px dashed var(--cs-rc-rule)' }}>
              <b style={{ fontSize: 14, color: 'var(--cs-text)' }}>{t('ledger.day.header', { date: shortDate(g.date), weekday: t(`date.weekday.${weekdayOf(g.date)}`) })}</b>
              <span style={{ fontSize: 12, color: 'var(--cs-text-sub)', fontVariantNumeric: 'tabular-nums' }}>{money(g.net)}</span>
            </div>
            {g.items.map(renderRow)}
          </div>
        ))}
      </div>

      <FeatureTabBar
        start={{ Icon: ArrowLeftRight, label: 'tab.fx', onClick: () => navigate(ROUTES.fx) }}
        second={{ Icon: Plane, label: 'fx.tab.tripList', onClick: () => navigate(ROUTES.fxTrips) }}
        action={{ label: 'fx.trip.addEntry', onClick: () => openEntry(undefined, { tripId: trip.id, currency: trip.currency, date: todayStr() }) }}
        fourth={{ Icon: Pencil, label: 'fx.tab.edit', onClick: () => setEditing(true) }}
        end={{ Icon: Trash2, label: 'fx.tab.deleteTrip', danger: true, onClick: deleteTrip }}
      />
      {editing && <TripSheet trip={trip} onClose={() => setEditing(false)} />}
    </div>
  )
}

export default TripDetailPage
