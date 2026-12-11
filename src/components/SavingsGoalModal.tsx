// 建立或編輯儲蓄目標的彈出視窗（畫面中間）：標題、目標金額、貨幣（建立後不可改）、目標日期（選填）；編輯時有刪除。
// goal 是 null＝建立。取代從前的獨立頁面 /savings/new 與 /savings/:goalId/edit。手機返回鍵關閉視窗（BackClose）。
import { useState, type CSSProperties } from 'react'
import { collection, doc, addDoc, updateDoc, serverTimestamp } from 'firebase/firestore'
import { db } from '../config/firebase'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import RequiredMark from './RequiredMark'
import { CURRENCIES, PINNED_CURRENCIES } from '../config/currencies'
import CurrencySelect from './CurrencySelect'
import BackClose from './BackClose'
import { deleteSavingsGoal } from '../utils/savingsData'
import { isValidAmount } from '../utils/savings'
import type { SavingsGoal } from '../types/savings'

const input: CSSProperties = { width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)', boxSizing: 'border-box' }
const label: CSSProperties = { fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 6 }

const SavingsGoalModal = ({ goal, onClose }: { goal?: SavingsGoal | null; onClose: () => void }) => {
  const { user: sessionUser } = useApp()
  const user = sessionUser!
  const { t } = useI18n()
  const editing = !!goal
  const [title, setTitle] = useState(goal?.title ?? '')
  const [target, setTarget] = useState(goal ? String(goal.targetAmount) : '')
  const [currency, setCurrency] = useState(goal?.currency ?? CURRENCIES[0].code)
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSave = async () => {
    const trimmed = title.trim()
    if (!trimmed) return setError(t('savings.err.title'))
    const n = Number(target)
    if (!isValidAmount(n)) return setError(t('savings.err.amount'))
    const data = { title: trimmed, targetAmount: n, targetDate: targetDate || null }
    setSaving(true)
    try {
      if (editing) await updateDoc(doc(db, 'users', user.uid, 'savingsGoals', goal!.id), data)
      else await addDoc(collection(db, 'users', user.uid, 'savingsGoals'), { ...data, currency, createdAt: serverTimestamp() })
      onClose()
    } catch (err) {
      console.error('Failed to save savings goal', err)
      alert(t('savings.saveFailed'))
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!confirm(t('savings.confirmDeleteGoal', { name: goal!.title }))) return
    setSaving(true)
    try {
      await deleteSavingsGoal(user.uid, goal!.id)
      onClose()
    } catch (err) {
      console.error('Failed to delete savings goal', err)
      alert(t('savings.deleteFailed'))
      setSaving(false)
    }
  }

  return (
    <>
      <BackClose onClose={onClose} />
      <div onClick={saving ? undefined : onClose} style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'var(--cs-overlay)' }} />
      <div style={{ position: 'fixed', inset: 0, zIndex: 201, display: 'grid', placeItems: 'center', padding: 20, pointerEvents: 'none' }}>
        <div
          role="dialog" aria-modal="true" aria-labelledby="savings-goal-dialog-title"
          style={{ pointerEvents: 'auto', width: '100%', maxWidth: 380, maxHeight: '88vh', overflowY: 'auto', background: 'var(--cs-card)', border: '0.5px solid var(--cs-border)', borderRadius: 10, padding: 18, boxShadow: '0 8px 32px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div id="savings-goal-dialog-title" style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)', textAlign: 'center' }}>{editing ? t('savings.form.editTitle') : t('savings.form.newTitle')}</div>
          <div>
            <div style={label}>{t('savings.form.title')}<RequiredMark /></div>
            <input type="text" maxLength={50} value={title} onChange={e => { setTitle(e.target.value); setError('') }} autoFocus aria-required="true" style={input} />
          </div>
          <div>
            <div style={label}>{t('savings.form.target')}<RequiredMark /></div>
            <input type="number" inputMode="decimal" min="0" value={target} onChange={e => { setTarget(e.target.value); setError('') }} aria-required="true" style={input} />
          </div>
          <div>
            <div style={label}>{t('savings.form.currency')}</div>
            <CurrencySelect value={currency} onChange={setCurrency} disabled={editing} pinned={PINNED_CURRENCIES} />
            {editing && <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', marginTop: 4 }}>{t('savings.form.currencyLocked')}</div>}
          </div>
          <div>
            <div style={label}>{t('savings.form.targetDate')}</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="date" value={targetDate} onChange={e => setTargetDate(e.target.value)} style={input} />
              {targetDate && <button type="button" onClick={() => setTargetDate('')} style={{ flexShrink: 0, background: 'none', border: 'none', color: 'var(--cs-text-sub)', fontSize: 13, cursor: 'pointer' }}>{t('savings.form.clearDate')}</button>}
            </div>
          </div>
          {error && <div role="alert" style={{ fontSize: 13, color: 'var(--cs-danger)' }}>{error}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={onClose} disabled={saving} style={{ flex: 1, padding: '11px 0', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'transparent', color: 'var(--cs-text)', fontSize: 14, cursor: 'pointer' }}>{t('common.cancel')}</button>
            <button onClick={handleSave} disabled={saving} style={{ flex: 1, padding: '11px 0', borderRadius: 6, border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontSize: 14, fontWeight: 600, cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>{t('common.save')}</button>
          </div>
          {editing && <button onClick={handleDelete} disabled={saving} style={{ padding: '11px 0', borderRadius: 6, border: '1px solid var(--cs-danger)', background: 'transparent', color: 'var(--cs-danger)', fontSize: 14, cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>{t('common.delete')}</button>}
        </div>
      </div>
    </>
  )
}

export default SavingsGoalModal
