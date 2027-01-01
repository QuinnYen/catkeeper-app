// 新增／編輯固定收支或固定轉帳規則的底部面板。編輯時起始日不可改；已產生的帳目不受影響，只影響之後。
// 幣別固定是帳戶幣別；帳戶幣別與統計幣別不同時，統計匯率存在規則上（建立時帶入當時匯率，可改）；固定轉帳兩個帳戶必須同幣別。
import { useEffect, useState, type CSSProperties } from 'react'
import { X } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import RequiredMark from '../../components/RequiredMark'
import { DateField } from '../../components/DateTimeField'
import { fetchExchangeRate, formatRate } from '../../config/currencies'
import { useLedger } from './LedgerContext'
import { createRecurring, updateRecurring, deleteRecurring } from './data'
import { FREQUENCIES, countBackfill, addDays, MAX_PER_RUN } from './recurring'
import { parseBudgetInput } from './budget'
import { todayStr, weekdayOf } from './dates'
import { NOTE_MAX } from './constants'
import Modal from '../../components/Modal'
import type { Account, LedgerRecurringRule } from '../../types/ledger'
import { confirmDialog } from '../../utils/dialogs'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { SegmentButton } from '@/components/ui/toggle-chip'
import { Switch } from '@/components/ui/switch'

const labelStyle: CSSProperties = { fontSize: 12, color: 'var(--cs-text-sub)' }
const pairStyle: CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 12 }
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00`).getTime())

const RecurringSheet = ({ transfer, rule, onClose }: { transfer?: boolean; rule?: LedgerRecurringRule; onClose: () => void }) => {
  const { uid, ledger, accounts, categories, catName, showToast, runRecurringNow } = useLedger()
  const { t } = useI18n()
  const editing = !!rule
  const today = todayStr()
  const usable = accounts.filter((a) => a.kind !== 'group' && (!a.archived || a.id === rule?.accountId || a.id === rule?.toAccountId))

  const [kind, setKind] = useState<LedgerRecurringRule['kind']>(rule?.kind ?? (transfer ? 'transfer' : 'expense'))
  const [name, setName] = useState(rule?.name ?? '')
  const [accountId, setAccountId] = useState(rule?.accountId ?? usable[0]?.id ?? '')
  const [toAccountId, setToAccountId] = useState(rule?.toAccountId ?? usable.find((a) => a.id !== (rule?.accountId ?? usable[0]?.id))?.id ?? '')
  const [amount, setAmount] = useState(rule ? String(rule.amount) : '')
  const [category, setCategory] = useState(rule?.category ?? '')
  const [note, setNote] = useState(rule?.note ?? '')
  const [frequency, setFrequency] = useState(rule?.frequency ?? 'monthly')
  const [startDate, setStartDate] = useState(rule?.startDate ?? today)
  const [endDate, setEndDate] = useState(rule?.endDate ?? '')
  const [dayOfMonth, setDayOfMonth] = useState(rule?.dayOfMonth ?? Math.min(Number(today.slice(8)), 28))
  const [rateText, setRateText] = useState(rule?.rate ? String(rule.rate) : '')
  const [enabled, setEnabled] = useState(rule?.enabled ?? true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const account = usable.find((a) => a.id === accountId)
  const toAccount = usable.find((a) => a.id === toAccountId)
  const needsRate = !transfer && !!account && account.currency !== ledger.baseCurrency
  const categoryKeys = (kind === 'income' ? categories.income : categories.expense).map((c) => c.key)
  const categoryValue = categoryKeys.includes(category) ? category : (categoryKeys[0] ?? '')

  // 帳戶幣別與統計幣別不同時自動帶入目前匯率（沒填過才帶；抓不到要手動輸入）
  const accountCurrency = account?.currency
  useEffect(() => {
    if (!needsRate || rateText) return
    let cancelled = false
    fetchExchangeRate(accountCurrency as string, ledger.baseCurrency).then((r) => { if (!cancelled) setRateText(String(formatRate(r))) }).catch(() => {})
    return () => { cancelled = true }
  }, [needsRate, accountCurrency, ledger.baseCurrency]) // eslint-disable-line react-hooks/exhaustive-deps

  const parsedAmount = parseBudgetInput(amount)
  const candidate = { frequency, startDate, endDate: endDate || undefined, dayOfMonth: frequency === 'monthly' ? Number(dayOfMonth) : undefined }
  const backfill = !editing && isDate(startDate) && startDate <= today ? countBackfill(candidate, today) : 0

  const run = async (fn: () => Promise<unknown>, doneKey: string) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      showToast(t(doneKey))
      onClose()
    } catch (e) {
      console.error('Failed to save recurring rule', e)
      setError(t('ledger.recurring.err.failed'))
      setBusy(false)
    }
  }

  const save = () => {
    const trimmed = name.trim()
    if (!trimmed) return setError(t('ledger.recurring.err.name'))
    if (!parsedAmount) return setError(t('ledger.recurring.err.amount'))
    if (!account) return setError(t('ledger.recurring.err.account'))
    if (!isDate(startDate)) return setError(t('ledger.recurring.err.date'))
    if (endDate && (!isDate(endDate) || endDate < startDate)) return setError(t('ledger.recurring.err.endDate'))
    if (transfer) {
      if (!toAccount || toAccount.id === account.id) return setError(t('ledger.recurring.err.sameAccount'))
      if (toAccount.currency !== account.currency) return setError(t('ledger.recurring.err.currency'))
    }
    const rate = needsRate ? parseBudgetInput(rateText) : null
    if (needsRate && !rate) return setError(t('ledger.entry.needRate'))

    const data = {
      kind, name: trimmed, accountId, amount: parsedAmount, frequency, startDate,
      ...(transfer ? { toAccountId } : { category: categoryValue }),
      ...(note.trim() && { note: note.trim().slice(0, NOTE_MAX) }),
      ...(endDate && { endDate }),
      ...(frequency === 'monthly' && { dayOfMonth: Number(dayOfMonth) }),
      ...(rate && { rate }),
    }
    if (!editing) return run(async () => { await createRecurring(uid, ledger.id, data); runRecurringNow() }, 'ledger.recurring.created')
    // 編輯：起始日不改；不再適用的選填欄位移除；停用後重新啟用時，略過停用期間，從昨天之後算起
    const { startDate: _start, ...rest } = data // eslint-disable-line no-unused-vars
    const patch: Record<string, unknown> = { ...rest, enabled, note: data.note ?? null, endDate: data.endDate ?? null, dayOfMonth: data.dayOfMonth ?? null, rate: data.rate ?? null }
    if (enabled && rule!.enabled === false) patch.generatedThrough = addDays(today, -1)
    run(async () => { await updateRecurring(uid, ledger.id, rule!.id, patch); runRecurringNow() }, 'ledger.recurring.saved')
  }

  const remove = async () => {
    if (await confirmDialog(t('ledger.recurring.deleteConfirm', { name: rule!.name as string }), { danger: true })) run(() => deleteRecurring(uid, ledger.id, rule!.id), 'ledger.recurring.deleted')
  }

  const accountOptions = (list: Account[]) => list.map((a) => <option key={a.id} value={a.id}>{`${a.name} (${a.currency})`}</option>)
  const amountField = (
    <label style={labelStyle}>{t('ledger.recurring.amount', { currency: account?.currency ?? '' })}<RequiredMark />
      <Input style={{ marginTop: 6 }} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" aria-required="true" />
    </label>
  )
  const title = t(editing ? 'ledger.recurring.editTitle' : transfer ? 'ledger.recurring.newTransfer' : 'ledger.recurring.newEntry')

  return (
    <Modal onClose={onClose} label={title} style={{ position: 'fixed', left: 0, right: 0, bottom: 0, margin: '0 auto', maxWidth: 480, zIndex: 201, maxHeight: '92vh', overflowY: 'auto', background: 'var(--cs-bg)', borderRadius: '16px 16px 0 0', padding: '14px 16px calc(env(safe-area-inset-bottom, 0px) + 16px)', boxShadow: '0 -6px 24px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)' }}>{title}</div>
          <IconButton onClick={onClose} aria-label={t('ledger.entry.close')}><X size={20} /></IconButton>
        </div>

        {!transfer && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', background: 'var(--cs-soft)', borderRadius: 8, padding: 3 }}>
            {(['expense', 'income'] as const).map((k) => (
              <SegmentButton active={kind === k} tone={k} key={k} onClick={() => setKind(k)}>{t(`kind.${k}`)}</SegmentButton>
            ))}
          </div>
        )}

        <label style={labelStyle}>{t('ledger.recurring.name')}<RequiredMark />
          <Input style={{ marginTop: 6 }} value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder={t('ledger.recurring.namePlaceholder')} aria-required="true" />
        </label>

        {transfer ? (
          <>
            <div style={pairStyle}>
              <label style={labelStyle}>{t('ledger.entry.from')}
                <NativeSelect style={{ marginTop: 6 }} value={accountId} onChange={(e) => setAccountId(e.target.value)}>{accountOptions(usable)}</NativeSelect>
              </label>
              <label style={labelStyle}>{t('ledger.entry.to')}
                <NativeSelect style={{ marginTop: 6 }} value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>{accountOptions(usable.filter((a) => a.id !== accountId))}</NativeSelect>
              </label>
            </div>
            {amountField}
          </>
        ) : (
          <>
            <div style={pairStyle}>
              {amountField}
              <label style={labelStyle}>{t('ledger.entry.category')}
                <NativeSelect style={{ marginTop: 6 }} value={categoryValue} onChange={(e) => setCategory(e.target.value)}>
                  {categoryKeys.map((c) => <option key={c} value={c}>{catName(kind, c)}</option>)}
                </NativeSelect>
              </label>
            </div>
            <label style={labelStyle}>{t('ledger.entry.account')}
              <NativeSelect style={{ marginTop: 6 }} value={accountId} onChange={(e) => setAccountId(e.target.value)}>{accountOptions(usable)}</NativeSelect>
            </label>
          </>
        )}

        {needsRate && (
          <label style={labelStyle}>{t('ledger.recurring.rate', { from: account.currency, to: ledger.baseCurrency })}<RequiredMark />
            <Input style={{ marginTop: 6 }} value={rateText} onChange={(e) => setRateText(e.target.value)} inputMode="decimal" aria-required="true" />
          </label>
        )}

        <div style={pairStyle}>
          <label style={labelStyle}>{t('ledger.recurring.frequency')}
            <NativeSelect style={{ marginTop: 6 }} value={frequency} onChange={(e) => setFrequency(e.target.value)}>
              {FREQUENCIES.map((f) => <option key={f} value={f}>{t(`ledger.recurring.freq.${f}`)}</option>)}
            </NativeSelect>
          </label>
          {frequency === 'monthly' && (
            <label style={labelStyle}>{t('ledger.recurring.dayOfMonth')}
              <NativeSelect style={{ marginTop: 6 }} value={dayOfMonth} onChange={(e) => setDayOfMonth(Number(e.target.value))}>
                {[...Array.from({ length: 28 }, (_, i) => i + 1), 0].map((d) => <option key={d} value={d}>{d === 0 ? t('ledger.adv.monthEnd') : t('ledger.adv.day', { n: d })}</option>)}
              </NativeSelect>
            </label>
          )}
          {/* 每週、每年的執行日由開始日期決定，這裡只顯示 */}
          {(frequency === 'weekly' || frequency === 'yearly') && isDate(startDate) && (
            <div style={{ alignSelf: 'end', height: 36, display: 'flex', alignItems: 'center', fontSize: 14, color: 'var(--cs-text-sub)' }}>
              {frequency === 'weekly'
                ? t('ledger.recurring.weeklyOn', { weekday: t(`date.weekday.${weekdayOf(startDate)}`) })
                : t('ledger.recurring.yearlyOn', { date: `${Number(startDate.slice(5, 7))}/${Number(startDate.slice(8))}` })}
            </div>
          )}
        </div>

        <div style={pairStyle}>
          <div>
            <div style={labelStyle}>{t('ledger.recurring.startDate')}<RequiredMark /></div>
            <div style={{ marginTop: 6 }}><DateField label={t('ledger.recurring.startDate')} value={startDate} onChange={setStartDate} disabled={editing} /></div>
          </div>
          <div>
            <div style={labelStyle}>{t('ledger.recurring.endDate')}</div>
            <div style={{ marginTop: 6 }}><DateField label={t('ledger.recurring.endDate')} value={endDate} onChange={setEndDate} clearable /></div>
          </div>
        </div>
        {backfill > 0 && <div role="status" style={{ fontSize: 12, color: 'var(--cs-warn)', lineHeight: 1.6 }}>{t('ledger.recurring.backfill', { n: Math.min(backfill, MAX_PER_RUN), more: backfill > MAX_PER_RUN ? t('ledger.recurring.backfillMore') : '' })}</div>}

        <label style={labelStyle}>{t('ledger.entry.note')}
          <Input style={{ marginTop: 6 }} value={note} onChange={(e) => setNote(e.target.value)} maxLength={NOTE_MAX} />
        </label>

        {editing && (
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontSize: 14, color: 'var(--cs-text)', cursor: 'pointer' }}>
            {t('ledger.recurring.enabled')}
            <Switch checked={enabled} onCheckedChange={setEnabled} />
          </label>
        )}

        {error && <div role="alert" style={{ fontSize: 12, color: 'var(--cs-danger)' }}>{error}</div>}
        {/* 編輯時：刪除在左（20%）、儲存在右（80%）；新增只有儲存（整列） */}
        <div style={{ display: 'grid', gridTemplateColumns: editing ? 'minmax(0, 1fr) minmax(0, 4fr)' : '1fr', gap: 8 }}>
          {editing && <Button variant="outline" size="lg" className="w-full border-destructive px-1 text-destructive hover:text-destructive" onClick={remove} disabled={busy}>{t('ledger.recurring.delete')}</Button>}
          <Button size="lg" className="w-full" onClick={save} disabled={busy}>
            {busy ? t('common.processing') : t('common.save')}
          </Button>
        </div>
      </Modal>
  )
}

export default RecurringSheet
