// 首頁（/home）的四張入口票券，票券裡直接放摘要（P29）。純呈現：資料由 PortalPage 用 useHomeSummary 的 hook 讀好傳進來。
// 入口永遠是按鈕、位置與大小不變；摘要有五種狀態：locked（訪客用不到，顯示原本的說明）、loading（骨架）、ready、empty（一句下一步）、error（灰色破折號）。
import { NAV_ITEMS } from '../../components/navItems.ts'
import { useI18n } from '../../i18n/I18nProvider'
import { useApp } from '../../context/AppContext'
import { prefetchHandlers } from './prefetch.ts'
import { getCurrency } from '../../config/currencies.ts'
import type { TFn } from '../../types/i18n.ts'
import type { useI18n as UseI18n } from '../../i18n/I18nProvider'
import type { SummaryStatus, useLedgerSummary, useGoalSummary, useFxSummary } from './useHomeSummary.ts'
import type { splitCounts } from './summary.ts'

type Fmt = ReturnType<typeof UseI18n>['fmt']
type LedgerData = NonNullable<ReturnType<typeof useLedgerSummary>['data']>
type SplitData = ReturnType<typeof splitCounts>
type GoalData = NonNullable<ReturnType<typeof useGoalSummary>['data']>
type FxData = NonNullable<ReturnType<typeof useFxSummary>['data']>

/** 一張票券的摘要狀態；data 的型別依入口而不同，用到時再轉型 */
export interface Summ { status: SummaryStatus; data?: unknown; retry?: () => void }

// 四個入口的清單來自 components/navItems.js（與側欄、功能切換面板同一份）；這裡只加上票券說明文字的文字鍵（portal.<id>）
const ENTRIES = NAV_ITEMS.filter((n) => n.id !== 'home').map((n) => ({ ...n, desc: `portal.${n.id}` }))

const Skeleton = () => (
  <span className="cs-sum" aria-hidden="true"><span className="cs-sk cs-sk-lg" /><span className="cs-sk" /></span>
)

// 標題旁的小字（狀態是 ready 才有）
const subtitle = (id: string, s: Summ, t: TFn) => {
  if (s.status !== 'ready') return null
  if (id === 'ledger') return t('portal.ledger.today')
  if (id === 'split') return t('portal.split.groupsTotal', { n: (s.data as SplitData).total })
  if (id === 'goals') return t('portal.goals.total', { n: (s.data as GoalData).total })
  if (id === 'fx') return (s.data as FxData).name ?? t('portal.fx.calc')
  return null
}

const rateText = (rate: number) => (rate >= 100 ? rate.toFixed(2) : Number(rate.toPrecision(4)).toString())

const Ready = ({ id, data, t, fmt }: { id: string; data: unknown; t: TFn; fmt: Fmt }) => {
  if (id === 'ledger') {
    const d = data as LedgerData
    return (
      <span className="cs-sum">
        <span className="cs-sum-big">{fmt.money(d.expense, d.currency)}</span>
        <span className="cs-sum-sub">{t('portal.ledger.income')} <span className="cs-sum-get">{fmt.money(d.income, d.currency)}</span></span>
      </span>
    )
  }
  if (id === 'split') {
    const d = data as SplitData
    if (d.receive === 0 && d.pay === 0) return <span className="cs-sum"><span className="cs-sum-sub" style={{ marginTop: 8 }}>{t('portal.split.allSettled')}</span></span>
    return (
      <span className="cs-sum">
        <span className="cs-sum-pair">
          <span className="cs-sum-get"><span>{t('portal.split.receive')}</span><b>{d.receive}<small> {t('portal.split.unit')}</small></b></span>
          <span className="cs-sum-owe"><span>{t('portal.split.pay')}</span><b>{d.pay}<small> {t('portal.split.unit')}</small></b></span>
        </span>
      </span>
    )
  }
  if (id === 'goals') {
    const d = data as GoalData
    const symbol = getCurrency(d.currency).symbol
    return (
      <span className="cs-sum">
        <span className="cs-sum-goal"><span>{d.name}</span><span>{d.achieved ? t('savings.achieved') : `${d.percent}%`}</span></span>
        <span className={`cs-sum-bar${d.achieved ? ' done' : ''}`}><i style={{ width: `${Math.round(d.ratio * 100)}%` }} /></span>
        <span className="cs-sum-sub">{symbol} {fmt.num(d.saved)} / {fmt.num(d.target)}</span>
      </span>
    )
  }
  const d = data as FxData
  // fx：有匯率顯示「1 JPY ≈ 0.2134 TWD」，匯率還沒到只顯示幣別對
  return (
    <span className="cs-sum">
      {d.rate != null
        ? <span className="cs-sum-fx">1 {d.from} ≈ {rateText(d.rate)} {d.to}</span>
        : <span className="cs-sum-fx">{d.from} → {d.to}</span>}
      <span className="cs-sum-sub">{d.name ? t('portal.fx.trip') : t('portal.fx.calc')}</span>
    </span>
  )
}

const Summary = ({ entry, s, t, fmt }: { entry: (typeof ENTRIES)[number]; s: Summ; t: TFn; fmt: Fmt }) => {
  if (s.status === 'locked') return <span className="cs-sum"><span className="cs-sum-sub">{t(entry.desc)}</span></span>
  if (s.status === 'loading') return <Skeleton />
  if (s.status === 'error') return <span className="cs-sum cs-sum-fail"><b>—</b>{t('portal.error.short')}</span>
  if (s.status === 'empty') return <span className="cs-sum"><span className="cs-sum-empty">{t(`portal.empty.${entry.id}`)}</span></span>
  return <Ready id={entry.id} data={s.data} t={t} fmt={fmt} />
}

// sums：{ ledger, split, goals, fx }，每個是 { status, data }。guest：訪客（記帳與目標灰色，點了呼叫 onLocked）
interface HomeEntriesProps {
  sums: Record<string, Summ>
  guest: boolean
  onOpen: (path: string) => void
  onLocked: () => void
}

const HomeEntries = ({ sums, guest, onOpen, onLocked }: HomeEntriesProps) => {
  const { t, fmt } = useI18n()
  const { user } = useApp()
  return (
    <div className="cs-tickets">
      {ENTRIES.map((entry) => {
        const { id, path, Icon, label, needsAccount } = entry
        const locked = !!guest && !!needsAccount
        const s: Summ = locked ? { status: 'locked' } : sums[id]
        const sub = subtitle(id, s, t)
        return (
          <button key={id} className="cs-ticket" {...prefetchHandlers(id, locked, user)} onClick={() => (locked ? onLocked() : onOpen(path))} aria-disabled={locked || undefined} data-empty={s.status === 'empty' || undefined}>
            <span className="cs-ticket-text">
              <span className="cs-sum-title">{t(label)}{sub && <small>{sub}</small>}</span>
              <Summary entry={entry} s={s} t={t} fmt={fmt} />
            </span>
            <span className="cs-ticket-stamp"><Icon size={26} strokeWidth={1.8} /></span>
          </button>
        )
      })}
    </div>
  )
}

export default HomeEntries
