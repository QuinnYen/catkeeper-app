// /ledger — 帳本主頁：header（首頁鈕、月份、支出收入結餘）、月曆（單排／整月，有帳目的日期標點）、選取日期的明細。
import RowsSkeleton from '../../components/RowsSkeleton'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, Receipt } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import usePlan from '../../hooks/usePlan'
import { canUseInvoice } from '../../utils/invoiceApi'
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
import LedgerCalendar from './LedgerCalendar'
import type { Transaction } from '../../types/ledger'
import { ROUTES } from '../../routes'
import { todayStr, monthKeyOf, weekdayOf, addDays, dateForMonth, shortDate, periodSettings, periodBounds, periodLastDay } from './dates'

const LedgerBookPage = () => {
  const { uid, ledger, accounts, trips, hiddenTrips, excludedTrips, selectedDate, setSelectedDate, openEntry, catName } = useLedger()
  const { t, fmt } = useI18n()
  const [pickerOpen, setPickerOpen] = useState(false)
  const navigate = useNavigate()
  const { user } = useApp()
  const invoices = usePlan(user?.uid) === 'admin' && canUseInvoice()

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
  const { isHoliday, holidayName } = useHolidays([addDays(grid.dates[0], -7).slice(0, 4), addDays(grid.dates.at(-1)!, 7).slice(0, 4)])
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
          {invoices && (
            <button onClick={() => navigate(ROUTES.ledgerInvoices)} aria-label={t('invoice.page')} style={{ color: 'var(--cs-rc-head-text)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: 'pointer', flexShrink: 0, background: 'none', border: 'none', padding: 0, WebkitTapHighlightColor: 'transparent' }}>
              <span style={{ display: 'grid', placeItems: 'center', width: 36, height: 36, border: '1.5px solid currentColor', borderRadius: 9, boxSizing: 'border-box' }}><Receipt size={20} strokeWidth={2} /></span>
              <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 500 }}>{t('invoice.page')}</span>
            </button>
          )}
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
        <LedgerCalendar
          selectedDate={selectedDate} today={today} year={year} month={month}
          monthStartDay={monthStartDay} weekStartDay={weekStartDay} grid={grid}
          marked={marked} isHoliday={isHoliday} onSelect={setSelectedDate} onOpenPicker={() => setPickerOpen(true)}
        />
      </div>

      <div className="cs-body" style={{ marginTop: 8, flex: 1, display: 'flex', flexDirection: 'column' }}>
        {/* 當日明細卡片撐到畫面最底下；底部留出導覽列的高度，內容多時最後一筆不會被蓋住 */}
        <div style={{ background: 'var(--cs-rc-card)', borderTop: '1px solid var(--cs-rc-rule)', flex: 1, paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>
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
