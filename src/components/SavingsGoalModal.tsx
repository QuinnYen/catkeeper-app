// 建立或編輯儲蓄目標的彈出視窗（畫面中間）：標題、目標金額、貨幣（建立後不可改）、目標日期（選填）；編輯時有刪除。
// goal 是 null＝建立。取代從前的獨立頁面 /savings/new 與 /savings/:goalId/edit。手機返回鍵關閉視窗（Modal）。
import { useState, type CSSProperties } from 'react'
import { collection, doc, addDoc, updateDoc, serverTimestamp } from 'firebase/firestore'
import { db } from '../config/firebase'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import RequiredMark from './RequiredMark'
import { CURRENCIES, PINNED_CURRENCIES } from '../config/currencies'
import CurrencySelect from './CurrencySelect'
import Modal, { centerStyle } from './Modal'
import { deleteSavingsGoal } from '../utils/savingsData'
import { isValidAmount } from '../utils/savings'
import type { SavingsGoal } from '../types/savings'
import { confirmDialog, alertDialog } from '../utils/dialogs'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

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
      void alertDialog(t('savings.saveFailed'))
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!await confirmDialog(t('savings.confirmDeleteGoal', { name: goal!.title }), { danger: true })) return
    setSaving(true)
    try {
      await deleteSavingsGoal(user.uid, goal!.id)
      onClose()
    } catch (err) {
      console.error('Failed to delete savings goal', err)
      void alertDialog(t('savings.deleteFailed'))
      setSaving(false)
    }
  }

  return (
    <Modal onClose={onClose} label={editing ? t('savings.form.editTitle') : t('savings.form.newTitle')} busy={saving} style={{ ...centerStyle(380), pointerEvents: 'auto', maxHeight: '88vh', overflowY: 'auto', background: 'var(--cs-card)', border: '0.5px solid var(--cs-border)', borderRadius: 10, padding: 18, boxShadow: '0 8px 32px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)', textAlign: 'center' }}>{editing ? t('savings.form.editTitle') : t('savings.form.newTitle')}</div>
          <div>
            <div style={label}>{t('savings.form.title')}<RequiredMark /></div>
            <Input type="text" maxLength={50} value={title} onChange={e => { setTitle(e.target.value); setError('') }} autoFocus aria-required="true" />
          </div>
          <div>
            <div style={label}>{t('savings.form.target')}<RequiredMark /></div>
            <Input type="number" inputMode="decimal" min="0" value={target} onChange={e => { setTarget(e.target.value); setError('') }} aria-required="true" />
          </div>
          <div>
            <div style={label}>{t('savings.form.currency')}</div>
            <CurrencySelect value={currency} onChange={setCurrency} disabled={editing} pinned={PINNED_CURRENCIES} />
            {editing && <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', marginTop: 4 }}>{t('savings.form.currencyLocked')}</div>}
          </div>
          <div>
            <div style={label}>{t('savings.form.targetDate')}</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <Input type="date" value={targetDate} onChange={e => setTargetDate(e.target.value)} />
              {targetDate && <button type="button" onClick={() => setTargetDate('')} style={{ flexShrink: 0, background: 'none', border: 'none', color: 'var(--cs-text-sub)', fontSize: 13, cursor: 'pointer' }}>{t('savings.form.clearDate')}</button>}
            </div>
          </div>
          {error && <div role="alert" style={{ fontSize: 13, color: 'var(--cs-danger)' }}>{error}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <Button variant="outline" size="lg" style={{ flex: 1 }} onClick={onClose} disabled={saving}>{t('common.cancel')}</Button>
            <Button size="lg" style={{ flex: 1 }} onClick={handleSave} disabled={saving}>{t('common.save')}</Button>
          </div>
          {editing && <Button variant="outline" size="lg" className="border-destructive text-destructive hover:text-destructive" onClick={handleDelete} disabled={saving}>{t('common.delete')}</Button>}
        </Modal>
  )
}

export default SavingsGoalModal
