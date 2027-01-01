// /ledger/invoices — 發票（目前只有管理員）：依月份列出發票存摺的發票，分「未歸戶」「已歸戶」。
// 點未歸戶的發票開記帳面板（金額、日期、店名、品項先帶好）；同一天有手動記的同金額支出時，先問要合併覆蓋還是另外新增。
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useI18n } from '../../i18n/I18nProvider'
import { usePlanState } from '../../hooks/usePlan'
import HomeButton from '../../components/HomeButton'
import Modal from '../../components/Modal'
import RowsSkeleton from '../../components/RowsSkeleton'
import { useLedger } from '../ledger/LedgerContext'
import { replaceTransaction, subscribeInvoiceIds, fetchCategoryByTitle } from '../ledger/data'
import { todayStr, shortDate, addDays } from '../ledger/dates'
import { useMonthTransactions } from '../ledger/hooks'
import { listInvoices, canUseInvoice, type InvoiceList } from '../../utils/invoiceApi'
import { isOfflineError } from '../../utils/apiFetch'
import { duplicatesOf, invoiceCategory, mergedData, invoiceTitle, invoiceNote, type Invoice } from './match'
import { ROUTES } from '../../routes'
import type { Transaction } from '../../types/ledger'
import { Button } from '@/components/ui/button'
import { BackButton, IconButton } from '@/components/ui/icon-button'
import { TabButton } from '@/components/ui/tab-button'

const shiftMonth = (month: string, delta: number) => {
  const first = `${month}-01`
  return addDays(first, delta > 0 ? 31 : -1).slice(0, 7)
}

const NO_HIDDEN = new Set<string>() // 比對重複要看全部帳目，包含「不顯示」的旅程
const hint: CSSProperties = { textAlign: 'center', padding: '28px 16px', color: 'var(--cs-text-mute)', fontSize: 13 }
const ellipsis: CSSProperties = { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }

const Invoices = () => {
  const { uid, ledger, openEntry, showToast, catName, categories, accounts } = useLedger()
  const { t, fmt } = useI18n()
  const thisMonth = todayStr().slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const [tab, setTab] = useState<'open' | 'done'>('open')
  const [loaded, setLoaded] = useState<(InvoiceList & { month: string }) | null>(null)
  const [error, setError] = useState('')
  const [noKey, setNoKey] = useState(false)
  const navigate = useNavigate()
  const [recorded, setRecorded] = useState<{ key: string; ids: Set<string> } | null>(null)
  const [asking, setAsking] = useState<{ invoice: Invoice; matches: Transaction[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const txs = useMonthTransactions(uid, ledger.id, month, 1, NO_HIDDEN)

  useEffect(() => {
    let alive = true
    setError('')
    setNoKey(false)
    listInvoices(month)
      .then((r) => alive && setLoaded({ ...r, month }))
      .catch((e) => {
        if (!alive) return
        if ((e as Error).message === 'no_key') setNoKey(true)
        else setError(isOfflineError(e) ? t('offline.needNetwork') : t((e as Error).message === 'key_invalid' ? 'invoice.errKey' : 'invoice.errRead'))
      })
    return () => { alive = false }
  }, [month, t])

  const recordedKey = `${ledger.id}/${month}`
  useEffect(() => subscribeInvoiceIds(uid, ledger.id, month, (ids) => setRecorded({ key: recordedKey, ids })), [uid, ledger.id, month, recordedKey])

  const ready = loaded?.month === month && recorded?.key === recordedKey && txs !== null
  const groups = useMemo(() => {
    const all = ready ? loaded.invoices : []
    return { open: all.filter((i) => !recorded!.ids.has(i.id)), done: all.filter((i) => recorded!.ids.has(i.id)) }
  }, [ready, loaded, recorded])

  // 另外新增：開記帳面板，類別依 invoiceCategory
  const add = useCallback(async (invoice: Invoice) => {
    setAsking(null)
    const title = invoiceTitle(invoice)
    const keys = categories.expense.map((c) => c.key)
    const last = title ? await fetchCategoryByTitle(uid, ledger.id, title).catch(() => undefined) : undefined
    const category = invoiceCategory(invoice, last, keys)
    openEntry(undefined, { id: invoice.id, title, note: invoiceNote(invoice), category, date: invoice.date, currency: invoice.currency, expr: String(invoice.amount) })
  }, [uid, ledger.id, categories, openEntry])

  const pick = (invoice: Invoice) => {
    const matches = duplicatesOf(invoice, txs ?? [])
    if (matches.length > 0) setAsking({ invoice, matches })
    else add(invoice)
  }

  const merge = async (tx: Transaction) => {
    if (!asking || busy) return
    setBusy(true)
    try {
      await replaceTransaction(uid, ledger.id, { oldTx: tx, id: asking.invoice.id, data: mergedData(asking.invoice, tx) })
      setAsking(null)
      showToast(t('ledger.entry.saved'))
    } catch (e) {
      console.error('Failed to merge invoice', e)
      showToast(t('ledger.entry.saveFailed'))
    } finally {
      setBusy(false)
    }
  }

  const list = groups[tab]
  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? ''

  return (
    <div className="cs-body" style={{ padding: '8px 10px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <IconButton type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label={t('invoice.prevMonth')}><ChevronLeft size={20} /></IconButton>
        <b style={{ fontSize: 15, color: 'var(--cs-text)', fontVariantNumeric: 'tabular-nums' }}>{month.replace('-', '/')}</b>
        <IconButton type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= thisMonth} aria-label={t('invoice.nextMonth')}><ChevronRight size={20} /></IconButton>
      </div>
      <div role="tablist" style={{ display: 'flex', borderBottom: '0.5px solid var(--cs-border)' }}>
        {(['open', 'done'] as const).map((k) => (
          <TabButton key={k} active={tab === k} onClick={() => setTab(k)}>{t(`invoice.tab.${k}`)}{ready ? ` ${groups[k].length}` : ''}</TabButton>
        ))}
      </div>
      {noKey ? (
        <div style={{ ...hint, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          {t('invoice.noKey')}
          <Button type="button" onClick={() => navigate(`${ROUTES.settings}?tab=account&open=invoice`)}>{t('invoice.goSettings')}</Button>
        </div>
      ) : error ? <div role="alert" style={hint}>{error}</div>
        : !ready ? <div style={{ padding: '10px 6px' }}><RowsSkeleton rows={4} height={48} gap={10} /></div>
          : list.length === 0 ? <div style={hint}>{t('invoice.empty')}</div>
            : list.map((i) => {
              const maybe = tab === 'open' && duplicatesOf(i, txs).length > 0
              return (
                <button
                  key={i.id} type="button" disabled={tab === 'done'} onClick={() => pick(i)}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 6px', background: 'none', border: 'none', borderBottom: '0.5px solid var(--cs-border)', textAlign: 'left', cursor: tab === 'open' ? 'pointer' : 'default' }}
                >
                  <span style={{ fontSize: 12.5, color: 'var(--cs-text-sub)', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{shortDate(i.date)}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ ...ellipsis, fontSize: 14, fontWeight: 500, color: 'var(--cs-text)' }}>{i.seller || t('invoice.noSeller')}</span>
                    <span style={{ ...ellipsis, fontSize: 11.5, color: 'var(--cs-text-sub)', marginTop: 2 }}>{i.items.join(', ')}</span>
                    {maybe && <span style={{ fontSize: 11, color: 'var(--cs-rc-stamp)', fontWeight: 600 }}>{t('invoice.maybeRecorded')}</span>}
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--cs-rc-owe)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{fmt.money(i.amount, i.currency)}</span>
                </button>
              )
            })}
      {asking && (
        <Modal onClose={() => setAsking(null)} label={t('invoice.dupTitle')} style={{ position: 'fixed', left: 16, right: 16, top: '25vh', margin: '0 auto', maxWidth: 400, zIndex: 201, background: 'var(--cs-card)', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '60vh', overflowY: 'auto' }}>
          <b style={{ fontSize: 15, color: 'var(--cs-text)' }}>{t('invoice.dupTitle')}</b>
          <div style={{ fontSize: 12.5, color: 'var(--cs-text-sub)', lineHeight: 1.6 }}>{t('invoice.dupDesc')}</div>
          {asking.matches.map((tx) => (
            <Button key={tx.id} type="button" disabled={busy} onClick={() => merge(tx)} style={{ height: 'auto', whiteSpace: 'normal', padding: '8px 12px' }}>
              {t('invoice.merge', { label: [tx.title || tx.note || catName('expense', tx.category), accountName(tx.accountId), fmt.money(tx.amount, tx.currency)].filter(Boolean).join(' · ') })}
            </Button>
          ))}
          <Button type="button" variant="outline" disabled={busy} onClick={() => add(asking.invoice)}>{t('invoice.addNew')}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setAsking(null)}>{t('invoice.cancel')}</Button>
        </Modal>
      )}
    </div>
  )
}

const LedgerInvoicePage = () => {
  const { user } = useApp()
  const { t } = useI18n()
  const navigate = useNavigate()
  const { role, ready } = usePlanState(user?.uid, !!user && !user.guest)
  if (ready && (role !== 'admin' || !canUseInvoice())) return <Navigate to={ROUTES.ledger} replace />
  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>
      <div className="cs-header" style={{ background: 'var(--cs-rc-head)', color: 'var(--cs-rc-head-text)' }}>
        <div className="cs-header-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <BackButton onClick={() => navigate(ROUTES.ledger)} aria-label={t('invoice.back')} style={{ flexShrink: 0 }}>‹</BackButton>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8 }}>
            <span style={{ fontSize: 16, fontWeight: 500 }}>{t('invoice.page')}</span>
            <span style={{ fontSize: 11, opacity: 0.75 }}>{t('invoice.notice')}</span>
          </div>
          <HomeButton />
        </div>
      </div>
      {ready && <Invoices />}
    </div>
  )
}

export default LedgerInvoicePage
