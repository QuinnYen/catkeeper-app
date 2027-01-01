// /ledger/search — 搜尋帳目：關鍵字（標題、備註、類別名稱）、類型、類別、帳戶、金額區間、日期範圍。
// 先依日期範圍讀回帳目（預設今年），再在前端比對；沒有任何條件時不列出（只提示），有條件才列出，最多先顯示 100 筆。
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../../i18n/I18nProvider'
import RowsSkeleton from '../../components/RowsSkeleton'
import { useLedger } from './LedgerContext'
import { useRangeTransactions } from './hooks'
import { isPersonalTx, summarizeEntries } from './summary'
import { matchTx, hasCriteria, rangeOf, EMPTY_CRITERIA, type RangePreset, type SearchCriteria, type SearchKind } from './search'
import { groupByDate } from '../fx/tripSummary'
import { periodSettings, todayStr, weekdayOf, shortDate } from './dates'
import TxRow from './TxRow'
import { ROUTES } from '../../routes'
import { Input } from '@/components/ui/input'
import { BackButton } from '@/components/ui/icon-button'
import { ToggleChip } from '@/components/ui/toggle-chip'
import { Button } from '@/components/ui/button'
import { DateField } from '../../components/DateTimeField'

const PAGE_SIZE = 100
const KINDS: [SearchKind, string][] = [['all', 'group.filterAll'], ['expense', 'kind.expense'], ['income', 'kind.income'], ['transfer', 'ledger.kind.transfer']]
const RANGES: [RangePreset, string][] = [['year', 'ledger.search.range.year'], ['lastYear', 'ledger.search.range.lastYear'], ['days90', 'ledger.search.range.days90'], ['all', 'ledger.search.range.all'], ['custom', 'ledger.search.range.custom']]

const label: CSSProperties = { fontSize: 12, fontWeight: 600, color: 'var(--cs-text-sub)', margin: '12px 0 6px' }

const Chip = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) => (
  <ToggleChip active={active} className="shrink-0"
    onClick={onClick} style={{ flexShrink: 0 }}
  >
    {children}
  </ToggleChip>
)

const LedgerSearchPage = () => {
  const navigate = useNavigate()
  const { uid, ledger, accounts, categories, catName, hiddenTrips, excludedTrips } = useLedger()
  const { t, fmt } = useI18n()
  const { monthStartDay, yearStartMonth } = periodSettings(ledger)
  const today = todayStr()

  const [c, setC] = useState<SearchCriteria>(EMPTY_CRITERIA)
  const patch = (p: Partial<SearchCriteria>) => setC((prev) => ({ ...prev, ...p }))
  const [preset, setPreset] = useState<RangePreset>('year')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [more, setMore] = useState(false)
  const [shown, setShown] = useState(PAGE_SIZE)

  const range = preset === 'custom' ? custom : rangeOf(preset, today, monthStartDay, yearStartMonth)
  const rangeReady = range.from !== '' && range.to !== '' && range.from <= range.to
  // 自訂範圍還沒填完整時用一個不會有帳目的範圍，避免多讀一次
  const loaded = useRangeTransactions(uid, ledger.id, rangeReady ? range.from : '9999-12-31', rangeReady ? range.to : '9999-12-31', hiddenTrips)

  const active = hasCriteria(c)
  const matches = useMemo(() => (loaded && active ? loaded.filter((tx) => matchTx(tx, c, catName)) : []), [loaded, active, c, catName])
  const totals = useMemo(() => summarizeEntries(excludedTrips ? matches.filter((tx) => isPersonalTx(tx, excludedTrips)) : matches), [matches, excludedTrips])
  const groups = useMemo(() => groupByDate(matches.slice(0, shown)), [matches, shown])

  const categoryChoices = c.kind === 'expense' ? categories.expense : c.kind === 'income' ? categories.income : []
  const pickKind = (kind: SearchKind) => { patch({ kind, category: null }); setShown(PAGE_SIZE) }
  const set = (p: Partial<SearchCriteria>) => { patch(p); setShown(PAGE_SIZE) }
  const back = () => navigate(ROUTES.ledger)

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>
      <div className="cs-header" style={{ background: 'var(--cs-rc-head)', color: 'var(--cs-rc-head-text)' }}>
        <div className="cs-header-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <BackButton onClick={back} aria-label={t('ledger.search.back')} tone="inherit">‹</BackButton>
          <div style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 500 }}>{t('ledger.search.title')} · {ledger.name}</div>
        </div>
      </div>

      <div className="cs-body" style={{ padding: '4px 16px 0' }}>
        <div style={label}>{t('ledger.search.text')}</div>
        <Input
          type="search" value={c.text} onChange={(e) => set({ text: e.target.value })} placeholder={t('ledger.search.placeholder')} aria-label={t('ledger.search.text')} autoFocus
        />

        <div style={label}>{t('search.type')}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {KINDS.map(([k, l]) => <Chip key={k} active={c.kind === k} onClick={() => pickKind(k)}>{t(l)}</Chip>)}
        </div>

        <div style={label}>{t('search.date')}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {RANGES.map(([k, l]) => <Chip key={k} active={preset === k} onClick={() => { setPreset(k); setShown(PAGE_SIZE) }}>{t(l)}</Chip>)}
        </div>
        {preset === 'custom' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
            <DateField label={t('search.from')} value={custom.from} onChange={(v) => setCustom((p) => ({ ...p, from: v }))} clearable />
            <span style={{ color: 'var(--cs-text-sub)' }}>–</span>
            <DateField label={t('search.to')} value={custom.to} onChange={(v) => setCustom((p) => ({ ...p, to: v }))} clearable />
          </div>
        )}
        {preset === 'all' && <div style={{ fontSize: 11.5, color: 'var(--cs-text-mute)', marginTop: 6 }}>{t('ledger.search.allHint')}</div>}

        <Button variant="link" className="h-auto p-0" onClick={() => setMore((v) => !v)} aria-expanded={more} style={{ color: 'var(--cs-rc-owe)', fontSize: 13 }}>
          {t('ledger.search.more')} {more ? '▴' : '▾'}
        </Button>
        {more && (
          <>
            {categoryChoices.length > 0 && (
              <>
                <div style={label}>{t('search.category')}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <Chip active={c.category === null} onClick={() => set({ category: null })}>{t('group.filterAll')}</Chip>
                  {categoryChoices.map((x) => <Chip key={x.key} active={c.category === x.key} onClick={() => set({ category: x.key })}>{catName(c.kind, x.key)}</Chip>)}
                </div>
              </>
            )}
            <div style={label}>{t('ledger.search.account')}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Chip active={c.accountId === null} onClick={() => set({ accountId: null })}>{t('group.filterAll')}</Chip>
              {accounts.map((a) => <Chip key={a.id} active={c.accountId === a.id} onClick={() => set({ accountId: a.id })}>{a.name}</Chip>)}
            </div>
            <div style={label}>{t('ledger.search.amount', { currency: ledger.baseCurrency })}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Input type="number" inputMode="decimal" min={0} value={c.min} onChange={(e) => set({ min: e.target.value })} placeholder={t('ledger.search.min')} aria-label={t('ledger.search.min')} />
              <span style={{ color: 'var(--cs-text-sub)' }}>–</span>
              <Input type="number" inputMode="decimal" min={0} value={c.max} onChange={(e) => set({ max: e.target.value })} placeholder={t('ledger.search.max')} aria-label={t('ledger.search.max')} />
            </div>
          </>
        )}
      </div>

      <div className="cs-body" style={{ marginTop: 16 }}>
        <div style={{ background: 'var(--cs-rc-card)', borderTop: '1px solid var(--cs-rc-rule)' }}>
          {!active ? (
            <div style={{ textAlign: 'center', padding: '28px 16px', color: 'var(--cs-text-mute)', fontSize: 13 }}>{t('ledger.search.hint')}</div>
          ) : preset === 'custom' && !rangeReady ? (
            <div style={{ textAlign: 'center', padding: '28px 16px', color: 'var(--cs-text-mute)', fontSize: 13 }}>{t('ledger.search.pickRange')}</div>
          ) : loaded === null ? (
            <div style={{ padding: '10px 16px' }}><RowsSkeleton rows={4} height={48} gap={10} /></div>
          ) : matches.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '28px 16px', color: 'var(--cs-text-mute)', fontSize: 13 }}>{t('ledger.search.empty')}</div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, padding: '10px 16px 8px', borderBottom: '1.5px dashed var(--cs-rc-rule)', fontSize: 12, color: 'var(--cs-text-sub)', fontVariantNumeric: 'tabular-nums' }}>
                <b style={{ fontSize: 14, color: 'var(--cs-text)' }}>{t('ledger.search.count', { n: matches.length })}</b>
                <span style={{ display: 'flex', gap: 10 }}>
                  <span>{t('kind.expense')} {fmt.num(totals.expense)}</span>
                  <span>{t('kind.income')} {fmt.num(totals.income)}</span>
                </span>
              </div>
              {groups.map((g) => (
                <div key={g.date}>
                  <div style={{ padding: '8px 16px 2px', fontSize: 12, color: 'var(--cs-text-sub)' }}>{g.date.slice(0, 4)}/{shortDate(g.date)} {t(`date.weekday.${weekdayOf(g.date)}`)}</div>
                  {g.items.map((tx) => <TxRow key={tx.id} tx={tx} />)}
                </div>
              ))}
              {matches.length > shown && (
                <Button variant="link" className="h-auto p-0" onClick={() => setShown((n) => n + PAGE_SIZE)} style={{ width: '100%', color: 'var(--cs-rc-owe)', fontSize: 14 }}>{t('ledger.search.showMore')}</Button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default LedgerSearchPage
