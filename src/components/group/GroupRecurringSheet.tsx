// 新增／編輯群組固定項目規則的底部面板（P9）。付款人與分帳方式用記帳頁共用的 PayerSplitFields；
// 編輯時起始日不可改，修改只影響之後；停用後重新啟用時略過停用期間（generatedThrough 設成昨天）。
// 補入由 GroupPage 開啟時執行（hooks/useGroupRecurringRun），這裡只存規則。
import { useState, type CSSProperties } from 'react'
import { collection, doc, setDoc, updateDoc, deleteDoc, deleteField, serverTimestamp } from 'firebase/firestore'
import { X } from 'lucide-react'
import { db } from '../../config/firebase'
import { useI18n } from '../../i18n/I18nProvider'
import { categoryLabel } from '../../i18n/codes'
import { PINNED_CURRENCIES } from '../../config/currencies'
import { NOTE_MAX_LENGTH } from '../../config/expenseForm'
import { todayStr } from '../../utils/expenseHelpers'
import { RUN_CAP, ruleDegraded } from '../../utils/groupRecurring'
import { addDays, MAX_END_COUNT } from '../../utils/recurrenceDates'
import { initialForm, validateForm, formToRule, effectiveUidsOf, backfillCount, categoriesOf, END_COUNT_MAX, TITLE_MAX } from '../../utils/groupRecurringForm'
import type { Group } from '../../types/group'
import type { SessionUser } from '../../types/session'
import type { GroupRecurringForm, GroupRecurringRule, Frequency, EndMode } from '../../types/recurring'
import BackClose from '../BackClose'
import CurrencySelect from '../CurrencySelect'
import RequiredMark from '../RequiredMark'
import PayerSplitFields, { type MemberEntry } from '../PayerSplitFields'
import { inputStyle, chipActiveStyle, chipIdleStyle } from '../formStyles'

const labelStyle: CSSProperties = { fontSize: 12, color: 'var(--cs-text-sub)' }
const hintStyle: CSSProperties = { display: 'block', fontSize: 11.5, color: 'var(--cs-text-mute)', marginTop: 4, lineHeight: 1.5 }
const fieldInput: CSSProperties = { ...inputStyle, display: 'block', marginTop: 6 }

interface GroupRecurringSheetProps {
  group: Group & { id: string }
  user: SessionUser
  rule?: GroupRecurringRule
  onClose: () => void
  onDone: (message: string) => void
}

const GroupRecurringSheet = ({ group, user, rule, onClose, onDone }: GroupRecurringSheetProps) => {
  const { t, fmt } = useI18n()
  const editing = !!rule
  const today = todayStr()
  const baseCurrency = group.baseCurrency || 'TWD'
  const members = Object.entries(group.memberProfiles || {}) as MemberEntry[]
  const memberUids = members.map(([uid]) => uid)
  const [form, setForm] = useState(() => initialForm({ memberUids, uid: user.uid, baseCurrency, today, rule }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = <K extends keyof GroupRecurringForm>(key: K) => (value: GroupRecurringForm[K] | ((prev: GroupRecurringForm[K]) => GroupRecurringForm[K])) =>
    setForm((f) => ({ ...f, [key]: typeof value === 'function' ? (value as (prev: GroupRecurringForm[K]) => GroupRecurringForm[K])(f[key]) : value }))
  const setKind = (kind: 'expense' | 'income') => setForm((f) => ({ ...f, kind, category: categoriesOf(kind).includes(f.category) ? f.category : categoriesOf(kind)[0] }))

  const amountNum = parseFloat(form.amount) || 0
  const sum = (obj: Record<string, string>) => memberUids.reduce((s, u) => s + (parseFloat(obj[u]) || 0), 0)
  const backfill = editing ? 0 : backfillCount(form, today)
  const title = t(editing ? 'groupRecurring.editTitle' : 'groupRecurring.newTitle')

  const run = async (fn: () => Promise<unknown>, doneKey: string) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      onDone(t(doneKey))
      onClose()
    } catch (e) {
      console.error('Failed to save group recurring rule', e)
      setError(t('groupRecurring.err.failed'))
      setBusy(false)
    }
  }

  const save = () => {
    const err = validateForm(form, memberUids)
    if (err) return setError(t(`groupRecurring.err.${err}`))
    const data = formToRule(form, memberUids)
    if (!editing) {
      const ref = doc(collection(db, 'groups', group.id, 'recurring'))
      const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined))
      return run(() => setDoc(ref, { ...clean, enabled: true, createdBy: user.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }), 'groupRecurring.created')
    }
    // 編輯：起始日與進度（generatedThrough）不動，免得和開啟群組時的補入互相覆蓋而重複入帳；不再適用的選填欄位刪除
    const { startDate: _start, ...rest } = data // eslint-disable-line no-unused-vars
    const patch: Record<string, unknown> = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, v === undefined ? deleteField() : v]))
    patch.enabled = form.enabled
    patch.updatedAt = serverTimestamp()
    const yesterday = addDays(today, -1)
    if (form.enabled && rule!.enabled === false && (rule!.generatedThrough ?? '') < yesterday) patch.generatedThrough = yesterday
    run(() => updateDoc(doc(db, 'groups', group.id, 'recurring', rule!.id), patch), 'groupRecurring.saved')
  }

  const remove = () => {
    if (window.confirm(t('groupRecurring.deleteConfirm', { name: rule!.title }))) run(() => deleteDoc(doc(db, 'groups', group.id, 'recurring', rule!.id)), 'groupRecurring.deleted')
  }

  const weekday = form.startDate ? new Date(`${form.startDate}T00:00:00`).getDay() : 0

  return (
    <>
      <BackClose onClose={onClose} />
      {/* z-index 要低於 CurrencySelect 的彈出清單（70） */}
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'var(--cs-overlay)' }} />
      <div
        className="cs-sheet" role="dialog" aria-modal="true" aria-label={title}
        style={{ position: 'fixed', left: 0, right: 0, bottom: 0, margin: '0 auto', maxWidth: 480, zIndex: 61, maxHeight: '92vh', overflowY: 'auto', overscrollBehavior: 'contain', background: 'var(--cs-bg)', borderRadius: '16px 16px 0 0', padding: '16px 16px calc(24px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)' }}>{title}</div>
          <button onClick={onClose} aria-label={t('ledger.entry.close')} style={{ background: 'none', border: 'none', color: 'var(--cs-text-sub)', cursor: 'pointer', padding: 4, display: 'flex' }}><X size={20} /></button>
        </div>

        {editing && ruleDegraded(rule, memberUids) && (
          <div role="status" style={{ fontSize: 12, color: 'var(--cs-warn)', lineHeight: 1.6 }}>{t('groupRecurring.degraded')}</div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', background: 'var(--cs-soft)', borderRadius: 8, padding: 3 }}>
          {(['expense', 'income'] as const).map((k) => (
            <button key={k} onClick={() => setKind(k)} aria-pressed={form.kind === k} style={{ padding: '7px 0', border: 'none', borderRadius: 6, fontSize: 13.5, cursor: 'pointer', ...(form.kind === k ? chipActiveStyle : chipIdleStyle), background: form.kind === k ? 'var(--cs-card)' : 'transparent', color: 'var(--cs-text)' }}>
              {t(`groupRecurring.kind.${k}`)}
            </button>
          ))}
        </div>

        <label style={labelStyle}>{t('groupRecurring.name')}<RequiredMark />
          <input value={form.title} onChange={(e) => set('title')(e.target.value)} maxLength={TITLE_MAX} placeholder={t('groupRecurring.namePlaceholder')} aria-required="true" style={fieldInput} />
        </label>

        <div style={{ display: 'flex', gap: 10 }}>
          <label style={{ ...labelStyle, flex: 1, minWidth: 0 }}>{t('form.category')}
            <select value={form.category} onChange={(e) => set('category')(e.target.value)} style={fieldInput}>
              {categoriesOf(form.kind).map((c) => <option key={c} value={c}>{categoryLabel(c, t)}</option>)}
            </select>
          </label>
          <div style={{ ...labelStyle, width: 132, flexShrink: 0 }}>{t('groupRecurring.currency')}
            <div style={{ marginTop: 6 }}>
              <CurrencySelect value={form.currency} onChange={set('currency')} compact pinned={[baseCurrency, ...PINNED_CURRENCIES]} style={{ ...inputStyle, padding: '10px 8px', gap: 4 }} />
            </div>
          </div>
        </div>

        <label style={labelStyle}>{t('form.amount')}<RequiredMark />
          <input value={form.amount} onChange={(e) => set('amount')(e.target.value)} inputMode="decimal" aria-required="true" placeholder="0" style={fieldInput} />
        </label>
        {form.currency !== baseCurrency && <div style={{ ...hintStyle, marginTop: -6 }}>{t('groupRecurring.fxHint', { from: form.currency, to: baseCurrency })}</div>}

        <PayerSplitFields
          kind={form.kind}
          members={members}
          currency={form.currency}
          amount={form.amount}
          paidBy={form.paidBy} setPaidBy={set('paidBy')}
          multiPayer={form.multiPayer} setMultiPayer={set('multiPayer')}
          payerAmounts={form.payerAmounts} setPayerAmounts={set('payerAmounts')}
          payerTotal={sum(form.payerAmounts)}
          payerExcluded={false} setPayerExcluded={() => {}}
          allowExclude={false}
          splitType={form.splitType} setSplitType={set('splitType')}
          subsetMembers={form.subsetMembers} setSubsetMembers={set('subsetMembers')}
          shares={form.shares} setShares={set('shares')}
          percentages={form.percentages} setPercentages={set('percentages')}
          customAmounts={form.customAmounts} setCustomAmounts={set('customAmounts')}
          sharesTotal={sum(form.shares)} percentageTotal={sum(form.percentages)} customTotal={sum(form.customAmounts)}
          effectiveUids={effectiveUidsOf(form, memberUids)}
        />
        <div style={{ ...hintStyle, marginTop: -4 }}>{t('groupRecurring.splitHint', { amount: fmt.money(amountNum, form.currency) })}</div>

        <label style={labelStyle}>{t('ledger.recurring.frequency')}
          <select value={form.frequency} onChange={(e) => set('frequency')(e.target.value as Frequency)} style={fieldInput}>
            {['daily', 'weekly', 'monthly', 'yearly'].map((f) => <option key={f} value={f}>{t(`ledger.recurring.freq.${f}`)}</option>)}
          </select>
        </label>
        {form.frequency === 'monthly' && (
          <label style={labelStyle}>{t('ledger.recurring.dayOfMonth')}
            <select value={form.monthDay} onChange={(e) => set('monthDay')(Number(e.target.value))} style={fieldInput}>
              {[...Array.from({ length: 28 }, (_, i) => i + 1), 0].map((d) => <option key={d} value={d}>{d === 0 ? t('ledger.adv.monthEnd') : t('ledger.adv.day', { n: d })}</option>)}
            </select>
          </label>
        )}

        <label style={labelStyle}>{t('ledger.recurring.startDate')}<RequiredMark />
          <input type="date" value={form.startDate} onChange={(e) => { const d = e.target.value; setForm((f) => ({ ...f, startDate: d, ...(!editing && /^\d{4}-\d{2}-\d{2}$/.test(d) && { monthDay: Math.min(Number(d.slice(8)), 28) }) })) }} disabled={editing} aria-required="true" style={{ ...fieldInput, opacity: editing ? 0.6 : 1 }} />
          {form.frequency === 'weekly' && <span style={hintStyle}>{t('ledger.recurring.weeklyOn', { weekday: t(`date.weekday.${weekday}`) })}</span>}
          {form.frequency === 'yearly' && form.startDate && <span style={hintStyle}>{t('ledger.recurring.yearlyOn', { date: `${Number(form.startDate.slice(5, 7))}/${Number(form.startDate.slice(8, 10))}` })}</span>}
        </label>
        {backfill > 0 && (
          <div role="status" style={{ fontSize: 12, color: 'var(--cs-warn)', lineHeight: 1.6 }}>
            {t('groupRecurring.backfill', { n: Math.min(backfill, RUN_CAP), more: backfill > RUN_CAP ? t('groupRecurring.backfillMore') : '' })}
          </div>
        )}

        <label style={labelStyle}>{t('groupRecurring.endMode')}
          <select value={form.endMode} onChange={(e) => set('endMode')(e.target.value as EndMode)} style={fieldInput}>
            {['never', 'date', 'count'].map((m) => <option key={m} value={m}>{t(`groupRecurring.end.${m}`)}</option>)}
          </select>
        </label>
        {form.endMode === 'date' && (
          <label style={labelStyle}>{t('groupRecurring.end.dateLabel')}<RequiredMark />
            <input type="date" value={form.endDate} onChange={(e) => set('endDate')(e.target.value)} aria-required="true" style={fieldInput} />
          </label>
        )}
        {form.endMode === 'count' && (
          <label style={labelStyle}>{t('groupRecurring.end.countLabel')}<RequiredMark />
            <input type="number" min="1" max={Math.min(END_COUNT_MAX, MAX_END_COUNT)} step="1" inputMode="numeric" value={form.endCount} onChange={(e) => set('endCount')(e.target.value)} aria-required="true" style={fieldInput} />
          </label>
        )}

        <label style={labelStyle}>{t('ledger.entry.note')}
          <input value={form.note} onChange={(e) => set('note')(e.target.value)} maxLength={NOTE_MAX_LENGTH} style={fieldInput} />
        </label>

        {editing && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: 'var(--cs-text)' }}>
            <input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled')(e.target.checked)} />
            {t('groupRecurring.enabled')}
          </label>
        )}

        {error && <div role="alert" style={{ fontSize: 12, color: 'var(--cs-danger)' }}>{error}</div>}
        <button onClick={save} disabled={busy} style={{ width: '100%', padding: '11px 0', borderRadius: 6, border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontSize: 14, fontWeight: 600, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
          {busy ? t('common.processing') : t('common.save')}
        </button>
        {editing && <div style={{ fontSize: 11.5, color: 'var(--cs-text-mute)', lineHeight: 1.5 }}>{t('groupRecurring.editHint')}</div>}
        {editing && (
          <button onClick={remove} disabled={busy} style={{ width: '100%', padding: '10px 0', borderRadius: 6, border: '1px solid var(--cs-danger)', background: 'transparent', color: 'var(--cs-danger)', fontSize: 14, cursor: busy ? 'default' : 'pointer' }}>
            {t('groupRecurring.delete')}
          </button>
        )}
      </div>
    </>
  )
}

export default GroupRecurringSheet
