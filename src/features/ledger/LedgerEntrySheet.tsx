// 記帳面板（spec 3.1）：從底部彈出；日期整行、類別與帳戶並排、備註占滿中間、金額列、常駐數字鍵盤。
// 面板只收集輸入並顯示換算；驗證與換算在 entryDraft.ts，寫入在 data.ts。
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Trash2, ChevronDown } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import useExchangeRate from '../../hooks/useExchangeRate'
import useOnlineStatus from '../../hooks/useOnlineStatus'
import CurrencySelect from '../../components/CurrencySelect'
import { PINNED_CURRENCIES, getCurrency, roundToCurrency, formatRate } from '../../config/currencies'
import { useLedger } from './LedgerContext'
import LedgerIcon from './LedgerIcon'
import { categoryIconKey, accountIconKey } from './iconKeys'
import Keypad from '../../components/calculator/Keypad'
import { applyKey, evaluateExpression, commitExpression, hasOperator } from '../../components/calculator/expression'
import { useCalcKeyboard } from '../../components/calculator/useCalcKeyboard'
import { buildTransactionData, draftFromTransaction } from './entryDraft'
import { saveTransaction, deleteTransaction } from './data'
import { readLastUsed, writeLastUsed, pickEntryDefaults } from './prefs'
import { NOTE_MAX } from './constants'
import { todayStr, weekdayOf } from './dates'
import Modal from '../../components/Modal'
import { selectableTrips } from '../fx/trips'
import { tripMode } from './summary'
import type { Account, Transaction, TxSource } from '../../types/ledger'
import type { EntryPreset } from './entryDraft'
import { confirmDialog } from '../../utils/dialogs'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { SegmentButton } from '@/components/ui/toggle-chip'
import { IconButton } from '@/components/ui/icon-button'
import { DateField } from '../../components/DateTimeField'

const selectStyle: CSSProperties = { flex: 1, minWidth: 0, border: 'none', background: 'transparent', color: 'var(--cs-text)', fontSize: 14, padding: '10px 0', outline: 'none' }
const accountLabel = (a: Account) => `${a.name} (${a.currency})`

const fieldBox: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, border: '0.5px solid var(--cs-border)', background: 'var(--cs-card)', borderRadius: 10, padding: '0 12px', minHeight: 44, minWidth: 0 }
const fieldLabel: CSSProperties = { fontSize: 11.5, color: 'var(--cs-text-sub)', flexShrink: 0 }
// 兩欄等寬的一行（類別／帳戶、旅程／預留）：用兩個相同的 minmax(0, 1fr) 欄，長度一定一致，不受選項文字長短影響
const halfRow: CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 8, flexShrink: 0 }
// 不能改的欄位（分帳匯入帳目的種類、日期、幣別、金額）：灰底灰字
const lockedBox: CSSProperties = { background: 'var(--cs-soft)', color: 'var(--cs-text-mute)', cursor: 'not-allowed' }
const iconInField = { flexShrink: 0, color: 'var(--cs-text-sub)' }

// preset（新增時預填，匯率頁與發票頁用）：{ id?（指定帳目文件 id）, title?, note?, category?, tripId?, currency?, date?, sourceType?, expr?, baseRate?（1 currency = ? 統計幣別）, onSaved?（儲存成功後呼叫）}
interface Draft {
  kind: string; expr: string; currency: string | undefined; accountId: string; category: string; note: string; date: string
  toAccountId: string; accountAmount: string; toAmount: string; sourceType: string; currencyTouched: boolean
  keepSource?: TxSource; title?: string; tripId?: string
}

const initialDraft = ({ editing, preset, uid, ledgerId, selectable, selectedDate, expenseKeys }: { editing?: Transaction; preset?: EntryPreset; uid: string; ledgerId: string; selectable: Account[]; selectedDate: string; expenseKeys: string[] }): Draft => {
  if (editing) return { ...draftFromTransaction(editing), currencyTouched: true }
  const last = readLastUsed(localStorage, uid, ledgerId)
  const defaults = pickEntryDefaults({ accounts: selectable, last, kind: 'expense', categories: expenseKeys })
  const { category } = defaults
  const accountId = selectable.some((a) => a.id === preset?.accountId) ? preset!.accountId! : defaults.accountId
  const account = selectable.find((a) => a.id === accountId)
  const draft: Draft = {
    kind: 'expense', expr: '', currency: account?.currency ?? '', accountId, category, note: '', date: selectedDate,
    toAccountId: selectable.find((a) => a.id !== accountId)?.id ?? '', accountAmount: '', toAmount: '', sourceType: 'manual', currencyTouched: false,
  }
  if (!preset) return draft
  return {
    ...draft,
    ...(preset.tripId && { tripId: preset.tripId }),
    ...(preset.currency && { currency: preset.currency, currencyTouched: true }),
    ...(preset.date && { date: preset.date }),
    ...(preset.sourceType && { sourceType: preset.sourceType }),
    ...(preset.expr && { expr: String(preset.expr) }),
    ...(preset.title && { title: preset.title }),
    ...(preset.note && { note: preset.note }),
    ...(preset.category && { category: preset.category }),
  }
}

// 匯率輸入列：沿用分帳記帳表單的行為（自動帶入、可修改、抓取失敗要手動輸入）
const RateRow = ({ from, to, state }: { from: string; to: string; state: ReturnType<typeof useExchangeRate> }) => {
  const { t } = useI18n()
  const { exchangeRate, setManualRate, rateLoading, rateError, rateManual, rateStale, rateFetchedAt, rateExpired } = state
  const { fmt } = useI18n()
  const online = useOnlineStatus()
  return (
    <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--cs-bg)', border: '0.5px solid var(--cs-border)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{t('form.rate', { currency: from })}</span>
        {rateLoading ? (
          <span style={{ fontSize: 12, color: 'var(--cs-text-mute)' }}>{t('form.rateLoading')}</span>
        ) : (
          <Input style={{ borderColor: (rateError ? 'var(--cs-danger)' : 'var(--cs-rc-stamp)'), textAlign: 'left', width: 100 }}
            type="number" step="any" min="0" value={exchangeRate ?? ''} onChange={(e) => setManualRate(parseFloat(e.target.value) || null)}
            placeholder={t('form.rateEnter')} aria-label={t('form.rate', { currency: from })}
          />
        )}
        <span style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{to}</span>
      </div>
      {!rateLoading && (
        <div style={{ marginTop: 4, fontSize: 11, color: rateError || rateExpired ? 'var(--cs-danger)' : 'var(--cs-text-mute)' }}>
          {rateError ? t(online ? 'form.rateError' : 'form.rateOffline') : rateManual ? t('form.rateManual') : rateStale && rateFetchedAt ? t(rateExpired ? 'form.rateExpired' : 'form.rateStale', { time: fmt.dateTime(rateFetchedAt) }) : t('form.rateAuto')}
        </div>
      )}
    </div>
  )
}

const LedgerEntrySheet = ({ editing, preset, onClose }: { editing?: Transaction; preset?: EntryPreset; onClose: () => void }) => {
  const { uid, ledger, accounts, trips, selectedDate, setSelectedDate, showToast, categories: ledgerCategories, catName, sync } = useLedger()
  // 從分帳匯入的帳目：金額、幣別、日期、收支種類跟著群組走，這裡只能改帳戶、分類、備註、旅程與實際扣款金額
  const fromGroup = editing?.source?.type === 'group'
  // 群組綁定了旅程：這筆就屬於那趟旅程（看綁定，不另存 tripId），旅程欄位鎖住，才不會同時出現在兩趟旅程
  const boundTrip = fromGroup ? trips.find((x) => !x.deletedAt && x.groupId === editing.source!.groupId) : undefined
  const categoriesOf = (kind: string) => (kind === 'income' ? ledgerCategories.income : ledgerCategories.expense).map((c) => c.key)
  const { t, fmt } = useI18n()
  const base = ledger.baseCurrency

  // 快照帳戶（群組同步用）不能手動記帳；封存的帳戶只有編輯舊帳時才保留
  const selectable = useMemo(
    () => accounts.filter((a) => a.kind !== 'group' && (!a.archived || a.id === editing?.accountId || a.id === editing?.toAccountId)),
    [accounts, editing],
  )
  const [d, setD] = useState<Draft>(() => initialDraft({ editing, preset, uid, ledgerId: ledger.id, selectable, selectedDate, expenseKeys: categoriesOf('expense') }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // 換算與扣款明細（匯率、扣款金額、轉入金額）：null＝自動（匯率出問題或使用者手動改過匯率才展開），true／false＝使用者點過
  const [convOpen, setConvOpen] = useState<boolean | null>(null)
  const set = (patch: Partial<Draft>) => setD((prev) => ({ ...prev, ...patch }))

  // 面板開著時鎖住背景捲動
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  const transfer = d.kind === 'transfer'
  const account = selectable.find((a) => a.id === d.accountId)
  const toAccount = selectable.find((a) => a.id === d.toAccountId)
  const currency = transfer ? (account?.currency ?? '') : (d.currency || account?.currency || '')
  const amount = evaluateExpression(d.expr)
  const op = hasOperator(d.expr)

  // 畫面鍵盤與實體鍵盤共用同一個入口；Esc 留給關閉面板，只有 Delete 代表清除。焦點在日期、備註等輸入框時實體鍵盤不攔截
  const sheetRef = useRef<HTMLDivElement>(null)
  const pressCalc = (k: string) => !fromGroup && setD((prev) => ({ ...prev, expr: applyKey(prev.expr, k, getCurrency(currency || base).decimals) }))
  useCalcKeyboard(pressCalc, { owner: sheetRef, clearKeys: ['Delete'] })

  // 匯率：統計幣別、扣款帳戶幣別（跨幣別帳目）、轉入帳戶幣別（跨幣別轉帳）。編輯舊帳時先沿用當時存的匯率
  // 匯率頁帶進來的匯率（preset.baseRate）：幣別沒改就沿用，和計算機上看到的一致；改了幣別就重抓
  const presetBase = !editing && preset?.baseRate && preset.currency === currency ? { currency, rate: preset.baseRate as number } : undefined
  const savedBase = editing && !transfer && editing.currency === currency ? { currency, rate: editing.exchangeRate as number } : presetBase
  const savedAccount = editing?.accountRate && editing.currency === currency ? { currency, rate: editing.accountRate } : undefined
  const baseRate = useExchangeRate(currency, transfer ? currency : base, savedBase)
  // 帳戶幣別等於統計幣別時，扣款匯率就是統計匯率（同一組幣別），不另外抓、也不用輸入第二次
  const accountIsBase = !transfer && account?.currency === base
  const accountRate = useExchangeRate(currency, transfer || accountIsBase ? currency : (account?.currency ?? currency), savedAccount)
  const accountRateValue = accountIsBase ? baseRate.exchangeRate : accountRate.exchangeRate
  const transferRate = useExchangeRate(transfer ? currency : 'x', transfer ? (toAccount?.currency ?? currency) : 'x')

  const built = buildTransactionData({
    draft: {
      kind: d.kind, amount: op ? null : amount, date: d.date, note: d.note, accountId: d.accountId, currency, category: d.category,
      baseRate: baseRate.exchangeRate, accountRate: accountRateValue, accountAmount: d.accountAmount,
      toAccountId: d.toAccountId, toAmount: d.toAmount, transferRate: transferRate.exchangeRate, sourceType: d.sourceType, keepSource: d.keepSource, title: d.title, tripId: boundTrip ? undefined : d.tripId,
    },
    accounts: selectable,
    ledgerBaseCurrency: base,
  })
  const canSave = built.ok && !busy
  const rateMissing = !built.ok && ['baseRate', 'accountRate', 'transferRate'].includes(built.reason)

  const categories = categoriesOf(d.kind)
  // 欄位左邊的小圖示（原生下拉選單的選項裡放不了圖，所以顯示目前選到的）
  const accountIcon = (id: string) => <LedgerIcon name={accountIconKey(selectable.find((a) => a.id === id))} size={16} style={iconInField} />
  const categoryOptions = !d.category || categories.includes(d.category) ? categories : [d.category, ...categories]

  const switchKind = (kind: string) => setD((prev) => {
    const next = { ...prev, kind, accountAmount: '', toAmount: '' }
    if (kind !== 'transfer') {
      next.category = pickEntryDefaults({ accounts: selectable, last: readLastUsed(localStorage, uid, ledger.id), kind, categories: categoriesOf(kind) }).category
    } else if (!prev.toAccountId || prev.toAccountId === prev.accountId) {
      next.toAccountId = selectable.find((a) => a.id !== prev.accountId)?.id ?? ''
    }
    return next
  })

  const pickAccount = (id: string) => setD((prev) => {
    const acct = selectable.find((a) => a.id === id)
    const next = { ...prev, accountId: id, accountAmount: '', toAmount: '' }
    if (!prev.currencyTouched && acct) next.currency = acct.currency
    if (prev.toAccountId === id) next.toAccountId = selectable.find((a) => a.id !== id)?.id ?? ''
    return next
  })

  const pickToAccount = (id: string) => setD((prev) => ({
    ...prev, toAccountId: id, toAmount: '',
    ...(prev.accountId === id && { accountId: selectable.find((a) => a.id !== id)?.id ?? '' }),
  }))

  const swapAccounts = () => set({ accountId: d.toAccountId, toAccountId: d.accountId, toAmount: '' })

  const submit = async (again?: boolean) => {
    if (op) { // 有算式時，主按鈕是「＝」：先算出結果，再按一次才儲存
      set({ expr: commitExpression(d.expr, getCurrency(currency || base).decimals) })
      return
    }
    if (!built.ok || busy) return
    setBusy(true)
    setError('')
    try {
      await saveTransaction(uid, ledger.id, { id: editing?.id ?? preset?.id, data: built.data, oldTx: editing ?? undefined })
      if (!editing) preset?.onSaved?.() // 匯率頁：記完清空計算機
      if (!transfer) writeLastUsed(localStorage, uid, ledger.id, { accountId: d.accountId, [d.kind === 'income' ? 'incomeCategory' : 'expenseCategory']: d.category })
      else writeLastUsed(localStorage, uid, ledger.id, { accountId: d.accountId })
      setSelectedDate(d.date)
      showToast(t('ledger.entry.saved'))
      if (again && !editing) {
        setD((prev) => ({ ...prev, expr: '', note: '', accountAmount: '', toAmount: '' }))
        setBusy(false)
      } else onClose()
    } catch (e) {
      console.error('Failed to save transaction', e)
      setError(t('ledger.entry.saveFailed'))
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!editing || busy || !await confirmDialog(t('ledger.entry.confirmDelete'), { danger: true })) return
    setBusy(true)
    try {
      await deleteTransaction(uid, ledger.id, editing)
      if (fromGroup) sync.refresh() // 刪掉後回到「未入帳」的分帳帳目
      showToast(t('ledger.entry.deleted'))
      onClose()
    } catch (e) {
      console.error('Failed to delete transaction', e)
      setError(t('ledger.entry.saveFailed'))
      setBusy(false)
    }
  }

  // 換算資訊（只有需要時才出現）
  const baseEstimate = !transfer && currency !== base && amount! > 0 && baseRate.exchangeRate ? roundToCurrency(amount! * baseRate.exchangeRate, base) : null
  const accountEstimate = !transfer && account && currency !== account.currency && amount! > 0 && accountRateValue ? roundToCurrency(amount! * accountRateValue, account.currency) : ''
  const toEstimate = transfer && account && toAccount && toAccount.currency !== account.currency && amount! > 0 && transferRate.exchangeRate ? roundToCurrency(amount! * transferRate.exchangeRate, toAccount.currency) : ''
  const amountColor = fromGroup ? 'var(--cs-text-mute)' : d.kind === 'income' ? 'var(--cs-rc-get)' : d.kind === 'expense' ? 'var(--cs-rc-owe)' : 'var(--cs-text)'
  const shownAmount = op ? `= ${fmt.num(amount ?? 0)}` : (d.expr || '0')
  const weekday = d.date ? t(`date.weekday.${weekdayOf(d.date)}`) : ''
  // 換算與扣款明細預設折成一行摘要，避免把上方的日期、類別、備註擠掉：
  // 匯率抓不到或缺匯率、使用者手動改過匯率或金額時自動展開，才不會把需要處理的東西藏起來
  const accountDiff = !transfer && !!account && currency !== account.currency
  const toDiff = transfer && !!account && !!toAccount && toAccount.currency !== account.currency
  const hasConv = (!transfer && currency !== base) || accountDiff || toDiff
  const accountValue = d.accountAmount !== '' ? Number(d.accountAmount) : (accountEstimate === '' ? null : accountEstimate)
  const toValue = d.toAmount !== '' ? Number(d.toAmount) : (toEstimate === '' ? null : toEstimate)
  const rateLoadingAny = baseRate.rateLoading || accountRate.rateLoading || transferRate.rateLoading
  // 自動展開只留「需要處理」的情況：匯率抓不到或缺匯率、使用者手動改了匯率。編輯舊帳時帶進來的扣款金額、轉入金額不算（舊帳幾乎都有），一律折疊，摘要那行仍看得到金額
  const convAttention = baseRate.rateError || accountRate.rateError || transferRate.rateError || (rateMissing && !rateLoadingAny && amount! > 0 && !op)
    || baseRate.rateManual
  const convExpanded = convOpen ?? convAttention
  const convSummary = [
    !transfer && currency !== base && (baseRate.exchangeRate ? t('ledger.entry.convRate', { from: currency, rate: formatRate(baseRate.exchangeRate), to: base }) : t(baseRate.rateLoading ? 'form.rateLoading' : 'form.rateEnter')),
    baseEstimate != null && !(accountDiff && account.currency === base) && t('ledger.entry.baseAmount', { amount: fmt.money(baseEstimate, base) }),
    accountDiff && accountValue != null && t('ledger.entry.convDeduct', { amount: fmt.money(accountValue, account.currency) }),
    toDiff && toValue != null && t('ledger.entry.convTo', { amount: fmt.money(toValue, toAccount.currency) }),
  ].filter(Boolean)
  // 旅程欄位：只在支出與收入顯示（轉帳原有的旅程保留不動）；沒有任何旅程、這筆也沒歸旅程時整個不顯示
  const tripChoices = selectableTrips(trips, d.tripId)
  const showTrip = !transfer && (!!boundTrip || tripChoices.list.length > 0 || !!d.tripId)
  const pickedTrip = boundTrip ?? (d.tripId ? trips.find((x) => x.id === d.tripId && !x.deletedAt) : null)
  // 還沒手動改過幣別時，歸到旅程就用旅行地貨幣，拿掉旅程就回到帳戶幣別（和匯率頁一致）
  const pickTrip = (id: string) => setD((prev) => {
    const trip = id ? trips.find((x) => x.id === id) : null
    const next = { ...prev }
    delete next.tripId // 拿掉旅程要真的移除欄位，儲存時才不會留下 tripId
    if (id) next.tripId = id
    if (!prev.currencyTouched) next.currency = trip?.currency ?? selectable.find((a) => a.id === prev.accountId)?.currency ?? prev.currency
    return next
  })

  return (
    <Modal onClose={onClose} contentRef={sheetRef} label={t(editing ? 'ledger.entry.editTitle' : 'ledger.entry.title')} style={{ position: 'fixed', left: 0, right: 0, bottom: 0, margin: '0 auto', maxWidth: 480, zIndex: 201, ...(fromGroup ? { maxHeight: 'min(94vh, 740px)' } : { height: 'min(94vh, 740px)' }), background: 'var(--cs-bg)', borderRadius: '16px 16px 0 0', display: 'flex', flexDirection: 'column', boxShadow: '0 -6px 24px rgba(0,0,0,0.3)' }}>
        {/* 種類切換與關閉 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px 8px', flexShrink: 0 }}>
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', background: 'var(--cs-soft)', borderRadius: 8, padding: 3, ...(fromGroup && { filter: 'grayscale(1)', opacity: 0.5 }) }}>
            {[['expense', t('kind.expense')], ['income', t('kind.income')], ['transfer', t('ledger.kind.transfer')]].map(([k, label]) => (
              <SegmentButton active={d.kind === k} tone={k}
                key={k} type="button" onClick={() => switchKind(k)} disabled={fromGroup ? k !== d.kind : k === 'transfer' && selectable.length < 2}
              >{label}</SegmentButton>
            ))}
          </div>
          <IconButton className="rounded-full bg-secondary" type="button" onClick={onClose} aria-label={t('ledger.entry.close')} style={{ width: 32, height: 32, flexShrink: 0 }}>✕</IconButton>
        </div>

        {/* 第一行日期、第二行類別與帳戶、其餘留給備註 */}
        <div style={{ flex: fromGroup ? '0 1 auto' : 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, padding: '0 14px 8px' }}>
          <DateField disabled={fromGroup} label={t('ledger.entry.date')} value={d.date} onChange={(date) => set({ date })} style={{ ...fieldBox, minHeight: 52, gap: 10, flexShrink: 0, width: '100%', ...(fromGroup && lockedBox) }}>
            <span style={fieldLabel}>{t('ledger.entry.date')}</span>
            <span style={{ flex: 1, minWidth: 0, color: fromGroup ? 'inherit' : 'var(--cs-text)', fontSize: 18, fontWeight: 600 }}>{d.date.replaceAll('-', '/')}</span>
            <span style={{ fontSize: 13, fontWeight: 600, color: fromGroup ? 'inherit' : 'var(--cs-rc-stamp)' }}>
              {d.date === todayStr() ? t('ledger.entry.today') : weekday}
            </span>
          </DateField>

          {/* 發票帶進來的店名：面板沒有標題欄位，顯示出來讓使用者知道記的是哪一張 */}
          {!editing && d.title && <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--cs-text)', flexShrink: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.title}</div>}

          {transfer ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0 }}>
              <label style={fieldBox}>
                <span style={fieldLabel}>{t('ledger.entry.from')}</span>
                {accountIcon(d.accountId)}
                <select style={selectStyle} value={d.accountId} onChange={(e) => pickAccount(e.target.value)}>
                  {selectable.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
                </select>
              </label>
              <Button variant="outline" size="icon-sm" className="self-center rounded-full" type="button" onClick={swapAccounts} aria-label={t('ledger.entry.swap')} style={{ alignSelf: 'center', width: 34, height: 34 }}>⇄</Button>
              <label style={fieldBox}>
                <span style={fieldLabel}>{t('ledger.entry.to')}</span>
                {accountIcon(d.toAccountId)}
                <select style={selectStyle} value={d.toAccountId} onChange={(e) => pickToAccount(e.target.value)}>
                  {selectable.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
                </select>
              </label>
            </div>
          ) : (
            <div style={halfRow}>
              <label style={fieldBox}>
                <span style={fieldLabel}>{t('ledger.entry.category')}</span>
                <LedgerIcon name={categoryIconKey(ledgerCategories, d.kind, d.category)} size={16} style={iconInField} />
                <select style={selectStyle} value={d.category} onChange={(e) => set({ category: e.target.value })}>
                  {categoryOptions.map((c) => <option key={c} value={c}>{catName(d.kind, c)}</option>)}
                </select>
              </label>
              <label style={fieldBox}>
                <span style={fieldLabel}>{t('ledger.entry.account')}</span>
                {accountIcon(d.accountId)}
                <select style={selectStyle} value={d.accountId} onChange={(e) => pickAccount(e.target.value)}>
                  {selectable.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}
                </select>
              </label>
            </div>
          )}

          {/* 第三行：旅程在類別底下，右邊（帳戶底下）留空給之後要加的欄位，備註才不會每加一個就被擠短 */}
          {showTrip && (
            <>
              <div style={halfRow}>
                <label style={{ ...fieldBox, ...(boundTrip && lockedBox) }}>
                  <span style={fieldLabel}>{t('ledger.entry.trip')}</span>
                  <select style={{ ...selectStyle, ...(boundTrip && { color: 'inherit', cursor: 'not-allowed' }) }} value={boundTrip?.id ?? d.tripId ?? ''} disabled={!!boundTrip} onChange={(e) => pickTrip(e.target.value)}>
                    <option value="">{t('ledger.entry.tripNone')}</option>
                    {tripChoices.missingCurrent && <option value={d.tripId}>{t('ledger.entry.tripGone')}</option>}
                    {tripChoices.list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    {boundTrip && !tripChoices.list.some((x) => x.id === boundTrip.id) && <option value={boundTrip.id}>{boundTrip.name}</option>}
                  </select>
                </label>
                <div aria-hidden="true" />
              </div>
              {pickedTrip && tripMode(pickedTrip) === 'hidden' && <div role="note" style={{ fontSize: 11.5, color: 'var(--cs-text-sub)', flexShrink: 0 }}>{t('ledger.entry.tripHidden')}</div>}
            </>
          )}

          <Textarea style={{ flex: fromGroup ? '0 0 76px' : 1, minHeight: 56, resize: 'none', border: '0.5px solid var(--cs-border)', background: 'var(--cs-card)', color: 'var(--cs-text)', borderRadius: 10, padding: '10px 12px', fontSize: 14, outline: 'none' }}
            value={d.note} onChange={(e) => set({ note: e.target.value })} maxLength={NOTE_MAX} placeholder={t('ledger.entry.note')} aria-label={t('ledger.entry.note')}
          />
        </div>

        {/* 金額列與換算 */}
        <div style={{ background: 'var(--cs-card)', borderTop: '1px solid var(--cs-border)', padding: '8px 14px 6px', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 116, flexShrink: 0 }}>
              {transfer || !account || fromGroup ? (
                <div style={{ ...fieldBox, minHeight: 38, justifyContent: 'center', fontSize: 13, fontWeight: 600, color: 'var(--cs-text)', ...(fromGroup && lockedBox) }}>{currency}</div>
              ) : (
                <CurrencySelect value={currency} onChange={(c) => set({ currency: c, currencyTouched: true, accountAmount: '' })} compact pinned={[base, account.currency, ...PINNED_CURRENCIES]} ariaLabel={t('ledger.entry.currency')} style={{ padding: '8px 8px 8px 10px', fontWeight: 600 }} />
              )}
            </div>
            <div style={{ flex: 1, minWidth: 0, textAlign: 'right' }} aria-live="polite">
              <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', minHeight: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{op ? d.expr : ''}</div>
              <div style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.1, color: amountColor, fontVariantNumeric: 'tabular-nums', overflow: 'hidden', textOverflow: 'ellipsis' }}>{shownAmount}</div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
            {hasConv && (
              <button
                type="button" onClick={() => setConvOpen(!convExpanded)} aria-expanded={convExpanded} aria-label={t('ledger.entry.convToggle')}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, width: '100%', background: 'none', border: 'none', padding: '2px 0', cursor: 'pointer', fontSize: 12, color: 'var(--cs-text-sub)', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
              >
                <span style={{ minWidth: 0 }}>{convSummary.length ? convSummary.join(' · ') : t('ledger.entry.convTitle')}</span>
                <ChevronDown size={14} style={{ flexShrink: 0, transform: convExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
              </button>
            )}
            {convExpanded && (
              <>
                {!transfer && currency !== base && !fromGroup && (
                  <>
                    <RateRow from={currency} to={base} state={baseRate} />
                    {baseEstimate != null && <div style={{ textAlign: 'right', fontSize: 12, color: 'var(--cs-text-sub)' }}>{t('ledger.entry.baseAmount', { amount: fmt.money(baseEstimate, base) })}</div>}
                  </>
                )}
                {accountDiff && (
                  <>
                    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 12.5, color: 'var(--cs-text-sub)' }}>
                      <span>{t('ledger.entry.accountAmount', { currency: account.currency })}</span>
                      <Input style={{ textAlign: 'right', width: 120 }} type="number" inputMode="decimal" step="any" min="0" value={d.accountAmount} onChange={(e) => set({ accountAmount: e.target.value })} placeholder={accountEstimate === '' ? '' : String(accountEstimate)} />
                    </label>
                    <div style={{ textAlign: 'right', fontSize: 11, color: 'var(--cs-text-mute)' }}>{t('ledger.entry.accountHint')}</div>
                  </>
                )}
                {toDiff && (
                  <>
                    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 12.5, color: 'var(--cs-text-sub)' }}>
                      <span>{t('ledger.entry.toAmount', { currency: toAccount.currency })}</span>
                      <Input style={{ textAlign: 'right', width: 120 }} type="number" inputMode="decimal" step="any" min="0" value={d.toAmount} onChange={(e) => set({ toAmount: e.target.value })} placeholder={toEstimate === '' ? '' : String(toEstimate)} />
                    </label>
                    <div style={{ textAlign: 'right', fontSize: 11, color: 'var(--cs-text-mute)' }}>{t('ledger.entry.toAmountHint')}</div>
                  </>
                )}
              </>
            )}
            {rateMissing && amount! > 0 && !op && <div role="alert" style={{ textAlign: 'right', fontSize: 12, color: 'var(--cs-danger)' }}>{t('ledger.entry.needRate')}</div>}
            {selectable.length === 0 && <div role="alert" style={{ fontSize: 12, color: 'var(--cs-danger)' }}>{t('ledger.entry.noAccount')}</div>}
            {error && <div role="alert" style={{ textAlign: 'right', fontSize: 12, color: 'var(--cs-danger)' }}>{error}</div>}
          </div>
        </div>

        {/* 常駐鍵盤：和匯率計算機同一個共用元件（entry 排列沒有 C 與＝，下方主按鈕兼當＝）；上下留白壓小，避免擠短備註 */}
        {fromGroup ? (
          <div role="note" style={{ padding: '10px 14px', background: 'var(--cs-soft)', borderTop: '1px solid var(--cs-border)', flexShrink: 0, fontSize: 12.5, color: 'var(--cs-text-sub)', lineHeight: 1.6 }}>{t('ledger.entry.fromGroup')}</div>
        ) : (
          <div style={{ padding: '6px 10px 6px', background: 'var(--cs-soft)', borderTop: '1px solid var(--cs-border)', flexShrink: 0 }}>
            <Keypad layout="entry" onKey={pressCalc} />
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, padding: '8px 14px calc(8px + env(safe-area-inset-bottom, 0px))', background: 'var(--cs-card)', flexShrink: 0 }}>
          {editing ? (
            <Button variant="outline" size="lg" style={{ flex: '0 0 38%' }} type="button" onClick={remove} disabled={busy} aria-label={t('ledger.entry.delete')}>
              <Trash2 size={16} />{t('ledger.entry.delete')}
            </Button>
          ) : !preset?.id && (
            // 指定了文件 id（發票）時只能存一筆，再記一筆會覆蓋掉上一筆
            <Button variant="outline" size="lg" style={{ flex: '0 0 38%' }} type="button" onClick={() => submit(true)} disabled={!canSave || op}>
              {t('ledger.entry.saveNext')}
            </Button>
          )}
          <Button size="lg"
            type="button" onClick={() => submit(false)} disabled={op ? false : !canSave} style={{ flex: 1 }}
          >
            {op ? t('ledger.entry.equals') : busy ? t('common.saving') : t('ledger.entry.save')}
          </Button>
        </div>
      </Modal>
  )
}

export default LedgerEntrySheet
