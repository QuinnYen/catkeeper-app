// 首頁（/home）的四張入口票券，票券裡直接放摘要（P29）。純呈現：資料由 PortalPage 用 useHomeSummary 的 hook 讀好傳進來。
// 入口永遠是按鈕、位置與大小不變；摘要有五種狀態：locked（訪客用不到，顯示原本的說明）、loading（骨架）、ready、empty（一句下一步）、error（灰色破折號）。
import { BookOpen, Users, PiggyBank, ArrowLeftRight } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { useApp } from '../../context/AppContext'
import { prefetchFeature } from './prefetch.js'
import { getCurrency } from '../../config/currencies.js'
import { ROUTES } from '../../routes'

const ENTRIES = [
  { id: 'ledger', path: ROUTES.ledger, Icon: BookOpen, label: 'tab.ledger', desc: 'portal.ledger', needsAccount: true },
  { id: 'split', path: ROUTES.split, Icon: Users, label: 'tab.split', desc: 'portal.split' },
  { id: 'goals', path: ROUTES.savings, Icon: PiggyBank, label: 'tab.goals', desc: 'portal.goals', needsAccount: true },
  { id: 'fx', path: ROUTES.fx, Icon: ArrowLeftRight, label: 'tab.fx', desc: 'portal.fx' },
]

const Skeleton = () => (
  <span className="cs-sum" aria-hidden="true"><span className="cs-sk cs-sk-lg" /><span className="cs-sk" /></span>
)

// 標題旁的小字（狀態是 ready 才有）
const subtitle = (id, s, t) => {
  if (s.status !== 'ready') return null
  const d = s.data
  if (id === 'ledger') return t('portal.ledger.today')
  if (id === 'split') return t('portal.split.groupsTotal', { n: d.total })
  if (id === 'goals') return t('portal.goals.total', { n: d.total })
  if (id === 'fx') return d.name ?? t('portal.fx.calc')
  return null
}

const rateText = (rate) => (rate >= 100 ? rate.toFixed(2) : Number(rate.toPrecision(4)).toString())

const Ready = ({ id, data: d, t, fmt }) => {
  if (id === 'ledger') {
    return (
      <span className="cs-sum">
        <span className="cs-sum-big">{fmt.money(d.expense, d.currency)}</span>
        <span className="cs-sum-sub">{t('portal.ledger.income')} <span className="cs-sum-get">{fmt.money(d.income, d.currency)}</span></span>
      </span>
    )
  }
  if (id === 'split') {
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
    const symbol = getCurrency(d.currency).symbol
    return (
      <span className="cs-sum">
        <span className="cs-sum-goal"><span>{d.name}</span><span>{d.achieved ? t('savings.achieved') : `${d.percent}%`}</span></span>
        <span className={`cs-sum-bar${d.achieved ? ' done' : ''}`}><i style={{ width: `${Math.round(d.ratio * 100)}%` }} /></span>
        <span className="cs-sum-sub">{symbol} {fmt.num(d.saved)} / {fmt.num(d.target)}</span>
      </span>
    )
  }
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

const Summary = ({ entry, s, t, fmt }) => {
  if (s.status === 'locked') return <span className="cs-sum"><span className="cs-sum-sub">{t(entry.desc)}</span></span>
  if (s.status === 'loading') return <Skeleton />
  if (s.status === 'error') return <span className="cs-sum cs-sum-fail"><b>—</b>{t('portal.error.short')}</span>
  if (s.status === 'empty') return <span className="cs-sum"><span className="cs-sum-empty">{t(`portal.empty.${entry.id}`)}</span></span>
  return <Ready id={entry.id} data={s.data} t={t} fmt={fmt} />
}

// sums：{ ledger, split, goals, fx }，每個是 { status, data }。guest：訪客（記帳與目標灰色，點了呼叫 onLocked）
const HomeEntries = ({ sums, guest, onOpen, onLocked }) => {
  const { t, fmt } = useI18n()
  const { user } = useApp()
  return (
    <div className="cs-tickets">
      {ENTRIES.map((entry) => {
        const { id, path, Icon, label, needsAccount } = entry
        const locked = !!guest && !!needsAccount
        const s = locked ? { status: 'locked' } : sums[id]
        const sub = subtitle(id, s, t)
        return (
          <button key={id} className="cs-ticket" onPointerEnter={() => !locked && prefetchFeature(id, user)} onPointerDown={() => !locked && prefetchFeature(id, user)} onClick={() => (locked ? onLocked() : onOpen(path))} aria-disabled={locked || undefined} data-empty={s.status === 'empty' || undefined}>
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
