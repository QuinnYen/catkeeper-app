// /ledger — 帳本主頁：header（首頁鈕、月份、支出收入結餘）、月曆（有帳目的日期標點）、選取日期的明細。
import RowsSkeleton from '../../components/RowsSkeleton'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import MonthPicker from '../../components/MonthPicker'
import UserHeader from '../../components/UserHeader'
import HomeButton from '../../components/HomeButton'
import { useLedger } from './LedgerContext'
import { useMonthTransactions } from './hooks'
import { monthGrid, summarizeEntries, datesWithEntries, entriesOfDate, isPersonalTx } from './summary'
import { budgetStatus } from './budget'
import { useHolidays } from './useHolidays'
import { entryHeadline } from './entryDraft'
import { groupTag } from './source'
import TxBadge from './TxBadge'
import type { Transaction } from '../../types/ledger'
import { ROUTES } from '../../routes'
import { todayStr, monthKeyOf, weekdayOf, shiftMonthDate, dateForMonth, shortDate, periodSettings, periodBounds, periodLastDay } from './dates'

const LedgerBookPage = () => {
  const { uid, ledger, accounts, trips, hiddenTrips, excludedTrips, selectedDate, setSelectedDate, openEntry, catName } = useLedger()
  const { t, fmt } = useI18n()
  const [pickerOpen, setPickerOpen] = useState(false)
  const navigate = useNavigate()

  const { monthStartDay, weekStartDay } = periodSettings(ledger)
  const monthKey = monthKeyOf(selectedDate, monthStartDay)
  const txs = useMonthTransactions(uid, ledger.id, monthKey, monthStartDay, hiddenTrips)
  const list = useMemo(() => txs ?? [], [txs])
  const base = ledger.baseCurrency
  const today = todayStr()
  const [year, month] = monthKey.split('-').map(Number)

  // 列表與月曆看得到的帳目（list）比計入統計的多：「顯示，不計入統計」的旅程帳目只列出，不算進收支結餘與預算
  const counted = useMemo(() => (excludedTrips ? list.filter((tx) => isPersonalTx(tx, excludedTrips)) : list), [list, excludedTrips])
  const totals = useMemo(() => summarizeEntries(counted), [counted])
  // 帳目所屬的旅程：有 tripId 看 tripId，群組同步來的帳目看它的群組綁在哪一趟旅程
  const tripById = useMemo(() => new Map(trips.map((x) => [x.id, x])), [trips])
  const tripOfGroup = useMemo(() => new Map(trips.filter((x) => x.groupId && !x.deletedAt).map((x) => [x.groupId, x])), [trips])
  const tripOf = (tx: Transaction) => (tx.tripId ? tripById.get(tx.tripId) : tx.source?.groupId ? tripOfGroup.get(tx.source.groupId) : undefined)
  const monthBudget = budgetStatus(ledger.monthBudget, totals.expense)
  const marked = useMemo(() => datesWithEntries(list), [list])
  const grid = useMemo(() => monthGrid(monthKey, monthStartDay, weekStartDay), [monthKey, monthStartDay, weekStartDay])
  const { isHoliday, holidayName } = useHolidays([grid.dates[0].slice(0, 4), grid.dates.at(-1)!.slice(0, 4)])
  const day = useMemo(() => {
    const d = entriesOfDate(list, selectedDate)
    return { ...d, ...summarizeEntries(d.items.filter((tx) => !excludedTrips || isPersonalTx(tx, excludedTrips))) }
  }, [list, selectedDate, excludedTrips])
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts])
  const label = (tx: Transaction) => catName(tx.type, tx.category)

  const stat = (name: string, value: number) => (
    <div style={{ textAlign: 'center' }}>
      <span style={{ opacity: 0.75, marginRight: 4 }}>{name}</span>
      <b style={{ fontWeight: 600 }}>{fmt.num(value)}</b>
    </div>
  )

  const renderRow = (tx: Transaction) => {
    const account = accountById.get(tx.accountId)
    const accountCurrency = account?.currency ?? tx.currency
    let amountText
    let sub
    if (tx.type === 'transfer') {
      const to = accountById.get(tx.toAccountId as string)
      amountText = fmt.money(tx.amount, tx.currency) + (to && to.currency !== tx.currency ? ` → ${fmt.money(tx.toAmount, to.currency)}` : '')
      sub = [`${account?.name ?? ''} → ${to?.name ?? ''}`, tx.source?.type === 'recurring' ? t('ledger.recurring.badge') : null].filter(Boolean).join(' · ')
    } else {
      amountText = `${tx.type === 'income' ? '+' : '−'}${fmt.money(tx.amount, tx.currency)}`
      const charged = tx.accountAmount != null && tx.currency !== accountCurrency
      sub = [
        account?.name,
        tx.source?.type === 'recurring' ? t('ledger.recurring.badge') : null,
        // 沒有標題與備註時，分類已經當標題了，不重複顯示
        tx.title || tx.note ? label(tx) : null,
        tripOf(tx) ? t('ledger.row.tripTag', { name: tripOf(tx)!.name }) : null,
        groupTag(tx, t),
        tripOf(tx) && excludedTrips?.has(tripOf(tx)!.id) ? t('ledger.row.uncounted') : null,
        charged ? t('ledger.row.charged', { amount: fmt.money(tx.accountAmount, accountCurrency) }) : null,
        // 扣款帳戶幣別就是統計幣別時，扣款金額已經是統計金額，不再重複
        tx.currency !== base && !(charged && accountCurrency === base) ? `≈ ${fmt.money(tx.baseAmount, base)}` : null,
      ].filter(Boolean).join(' · ')
    }
    const headline = tx.type === 'transfer' ? (tx.note || t('ledger.kind.transfer')) : entryHeadline(tx, () => label(tx))
    const tone = tx.type === 'income' ? 'var(--cs-rc-get)' : tx.type === 'expense' ? 'var(--cs-rc-owe)' : 'var(--cs-text-sub)'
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
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--cs-bg)' }}>
      <UserHeader right={(
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <button onClick={() => navigate(ROUTES.ledgerSearch)} aria-label={t('ledger.search.open')} style={{ color: 'var(--cs-rc-head-text)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: 'pointer', flexShrink: 0, background: 'none', border: 'none', padding: 0, WebkitTapHighlightColor: 'transparent' }}>
            <span style={{ display: 'grid', placeItems: 'center', width: 36, height: 36, border: '1.5px solid currentColor', borderRadius: 9, boxSizing: 'border-box' }}><Search size={20} strokeWidth={2} /></span>
            <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 500 }}>{t('ledger.search.open')}</span>
          </button>
          <HomeButton />
        </div>
      )}>
        <div style={{ textAlign: 'center', fontSize: 11, opacity: 0.75, marginTop: 6 }}>{monthStartDay !== 1 && `${shortDate(periodBounds(monthKey, monthStartDay).start)}–${shortDate(periodLastDay(monthKey, monthStartDay))} · `}{ledger.name} · {t('ledger.baseCaption', { currency: base })}</div>
        {monthBudget && (
          <div data-budget-level={monthBudget.level} style={{ marginTop: 10 }}>
            <div style={{ height: 4, background: 'rgba(255,255,255,0.25)', borderRadius: 2 }}>
              <div style={{ width: `${Math.min(monthBudget.ratio, 1) * 100}%`, height: '100%', borderRadius: 2, background: { ok: 'var(--cs-on-brand)', warn: 'var(--cs-on-brand-warn)', over: 'var(--cs-on-brand-over)' }[monthBudget.level] }} />
            </div>
            <div style={{ textAlign: 'center', fontSize: 11, opacity: 0.85, marginTop: 4 }}>
              {monthBudget.level === 'over' ? t('ledger.book.budgetOver', { amount: fmt.money(-monthBudget.remaining, base) }) : t('ledger.book.budgetUsed', { pct: Math.floor(monthBudget.ratio * 100) })}
            </div>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', marginTop: 10, fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
          {stat(t('kind.expense'), totals.expense)}
          {stat(t('kind.income'), totals.income)}
          {stat(t('ledger.stat.balance'), totals.balance)}
        </div>
      </UserHeader>

      <div className="cs-body" style={{ padding: '8px 10px 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4px 0 8px' }}>
          <button onClick={() => setSelectedDate(shiftMonthDate(selectedDate, -1, todayStr(), monthStartDay))} aria-label={t('month.prev')} style={{ background: 'none', border: 'none', color: 'var(--cs-text)', fontSize: 22, lineHeight: 1, padding: '0 14px', cursor: 'pointer' }}>‹</button>
          <button onClick={() => setPickerOpen(true)} style={{ background: 'none', border: 'none', color: 'var(--cs-text)', fontSize: 16, fontWeight: 600, padding: '4px 6px', cursor: 'pointer' }}>
            {t('ledger.month.label', { year, month })} ▾
          </button>
          <button onClick={() => setSelectedDate(shiftMonthDate(selectedDate, 1, todayStr(), monthStartDay))} aria-label={t('month.next')} style={{ background: 'none', border: 'none', color: 'var(--cs-text)', fontSize: 22, lineHeight: 1, padding: '0 14px', cursor: 'pointer' }}>›</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => <span key={i} style={{ textAlign: 'center', fontSize: 11, color: 'var(--cs-text-mute)', padding: '2px 0 4px' }}>{t(`date.weekday.${(weekStartDay + i) % 7}`)}</span>)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
          {Array.from({ length: grid.leading }, (_, i) => <span key={`b${i}`} />)}
          {grid.dates.map((date) => {
            const selected = date === selectedDate
            return (
              <button
                key={date} onClick={() => setSelectedDate(date)} aria-pressed={selected}
                style={{ border: 'none', background: 'none', padding: '3px 0 4px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, minHeight: 40, cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
              >
                <span style={{ width: 26, height: 26, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 13, fontVariantNumeric: 'tabular-nums', background: selected ? 'var(--cs-rc-stamp)' : 'transparent', color: selected ? 'var(--cs-rc-stamp-text)' : isHoliday(date) ? 'var(--cs-danger)' : 'var(--cs-text)', fontWeight: selected ? 700 : 400, boxShadow: date === today && !selected ? 'inset 0 0 0 1.5px var(--cs-rc-stamp)' : 'none' }}>
                  {date.endsWith('-01') && date !== grid.dates[0] ? shortDate(date) : Number(date.slice(8))}
                </span>
                <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: '50%', marginTop: 1, background: marked.has(date) ? 'var(--cs-rc-stamp)' : 'transparent' }} />
              </button>
            )
          })}
        </div>
      </div>

      <div className="cs-body" style={{ marginTop: 8, flex: 1, display: 'flex', flexDirection: 'column' }}>
        {/* 當日明細卡片撐到畫面最底下；底部留出導覽列的高度，內容多時最後一筆不會被蓋住 */}
        <div style={{ background: 'var(--cs-rc-card)', borderTop: '1px solid var(--cs-rc-rule)', flex: 1, minHeight: 200, paddingBottom: 'calc(var(--tabbar-h) + 24px)' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', padding: '10px 16px 8px', borderBottom: '1.5px dashed var(--cs-rc-rule)' }}>
            <b style={{ fontSize: 14, color: isHoliday(selectedDate) ? 'var(--cs-danger)' : 'var(--cs-text)' }}>{t('ledger.day.header', { date: shortDate(selectedDate), weekday: t(`date.weekday.${weekdayOf(selectedDate)}`) })}{holidayName(selectedDate) && ` · ${holidayName(selectedDate)}`}</b>
            <span style={{ display: 'flex', gap: 10, fontSize: 12, color: 'var(--cs-text-sub)', fontVariantNumeric: 'tabular-nums' }}>
              <span>{t('kind.expense')} {fmt.num(day.expense)}</span>
              <span>{t('kind.income')} {fmt.num(day.income)}</span>
            </span>
          </div>
          {txs === null
            ? <div style={{ padding: '10px 16px' }}><RowsSkeleton rows={3} height={48} gap={10} /></div>
            : day.items.length === 0
              ? <div style={{ textAlign: 'center', padding: '28px 16px', color: 'var(--cs-text-mute)', fontSize: 13 }}>{t('ledger.day.empty')}</div>
              : day.items.map(renderRow)}
        </div>
      </div>

      {pickerOpen && (
        <MonthPicker
          value={monthKey}
          onPick={(key) => { setPickerOpen(false); setSelectedDate(dateForMonth(key, todayStr(), monthStartDay)) }}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  )
}

export default LedgerBookPage
