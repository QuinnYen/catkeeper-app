// /savings/new、/savings/:goalId/edit — 建立或編輯儲蓄目標；貨幣建立後不可改。
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { collection, doc, getDoc, addDoc, updateDoc, serverTimestamp } from 'firebase/firestore'
import { db } from '../config/firebase'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import { CURRENCIES, PINNED_CURRENCIES } from '../config/currencies'
import CurrencySelect from '../components/CurrencySelect'
import { deleteSavingsGoal } from '../utils/savingsData'
import { isValidAmount } from '../utils/savings'
import { ROUTES } from '../routes'

const input = { width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-card)', boxSizing: 'border-box' }
const label = { fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 6 }

const SavingsGoalFormPage = () => {
  const { user } = useApp()
  const { t } = useI18n()
  const navigate = useNavigate()
  const { goalId } = useParams()
  const editing = !!goalId
  const [loaded, setLoaded] = useState(!editing)
  const [title, setTitle] = useState('')
  const [target, setTarget] = useState('')
  const [currency, setCurrency] = useState(CURRENCIES[0].code)
  const [targetDate, setTargetDate] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!editing) return
    getDoc(doc(db, 'users', user.uid, 'savingsGoals', goalId)).then(snap => {
      if (!snap.exists()) return navigate(ROUTES.savings, { replace: true })
      const g = snap.data()
      setTitle(g.title); setTarget(String(g.targetAmount)); setCurrency(g.currency); setTargetDate(g.targetDate ?? '')
      setLoaded(true)
    }).catch(err => {
      console.error('Failed to load savings goal', err)
      navigate(ROUTES.savings, { replace: true })
    })
  }, [editing, goalId, user.uid, navigate])

  const handleSave = async () => {
    const trimmed = title.trim()
    if (!trimmed) return setError(t('savings.err.title'))
    const n = Number(target)
    if (!isValidAmount(n)) return setError(t('savings.err.amount'))
    const data = { title: trimmed, targetAmount: n, targetDate: targetDate || null }
    setSaving(true)
    try {
      if (editing) {
        await updateDoc(doc(db, 'users', user.uid, 'savingsGoals', goalId), data)
        navigate(ROUTES.savingsGoal(goalId), { replace: true })
      } else {
        const ref = await addDoc(collection(db, 'users', user.uid, 'savingsGoals'), { ...data, currency, createdAt: serverTimestamp() })
        navigate(ROUTES.savingsGoal(ref.id), { replace: true })
      }
    } catch (err) {
      console.error('Failed to save savings goal', err)
      alert(t('savings.saveFailed'))
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!confirm(t('savings.confirmDeleteGoal', { name: title }))) return
    setSaving(true)
    try {
      await deleteSavingsGoal(user.uid, goalId)
      navigate(ROUTES.savings, { replace: true })
    } catch (err) {
      console.error('Failed to delete savings goal', err)
      alert(t('savings.deleteFailed'))
      setSaving(false)
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 40 }}>
      <div className="cs-header" style={{ background: 'var(--cs-rc-head)', padding: '16px 16px 20px', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button onClick={() => navigate(-1)} aria-label={t('savings.back')} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.9)', fontSize: 26, cursor: 'pointer', lineHeight: 1, padding: 0 }}>‹</button>
          <div style={{ color: '#fff', fontSize: 16, fontWeight: 500 }}>{editing ? t('savings.form.editTitle') : t('savings.form.newTitle')}</div>
        </div>
      </div>

      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {!loaded ? <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--cs-text-sub)' }}>{t('common.loading')}</div> : (
          <>
            <div>
              <div style={label}>{t('savings.form.title')}</div>
              <input type="text" maxLength={50} value={title} onChange={e => { setTitle(e.target.value); setError('') }} style={input} />
            </div>
            <div>
              <div style={label}>{t('savings.form.target')}</div>
              <input type="number" inputMode="decimal" min="0" value={target} onChange={e => { setTarget(e.target.value); setError('') }} style={input} />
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
            {error && <div style={{ fontSize: 13, color: 'var(--cs-danger)' }}>{error}</div>}
            <button onClick={handleSave} disabled={saving} style={{ padding: '13px 0', borderRadius: 6, border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontSize: 15, fontWeight: 500, cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>{t('common.save')}</button>
            {editing && <button onClick={handleDelete} disabled={saving} style={{ padding: '13px 0', borderRadius: 6, border: '0.5px solid var(--cs-border)', background: 'var(--cs-card)', color: 'var(--cs-danger)', fontSize: 15, cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>{t('common.delete')}</button>}
          </>
        )}
      </div>
    </div>
  )
}

export default SavingsGoalFormPage
