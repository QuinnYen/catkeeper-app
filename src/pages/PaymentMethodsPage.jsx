// /payment-methods — 我的收款方式：新增、編輯、刪除，可切換是否公開顯示，並預覽對方看到的樣子與測試開啟 App。
import { useEffect, useState } from 'react'
import { useGoRoot } from '../hooks/useGoRoot'
import { collection, doc, onSnapshot, addDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore'
import { Pencil, Trash2, Eye } from 'lucide-react'
import { db } from '../config/firebase'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import BankPicker from '../components/BankPicker'
import PaymentMethodModal from '../components/PaymentMethodModal'
import { REGIONS, PROVIDERS, getProvider, providerName, methodName, normalizeValue, describeMethod, validatePayment } from '../config/paymentProviders'
import { ROUTES } from '../routes'
import SplitTabBar from '../components/SplitTabBar'
import HomeButton from '../components/HomeButton'

const card = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }
const input = { width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)', boxSizing: 'border-box' }
const label = { fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }
const iconBtn = { background: 'none', border: 'none', padding: 6, cursor: 'pointer', display: 'flex' }

const Switch = ({ checked, onChange }) => (
  <button
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    style={{ width: 40, height: 24, borderRadius: 12, border: 'none', padding: 2, cursor: 'pointer', flexShrink: 0, background: checked ? 'var(--cs-rc-stamp)' : 'var(--cs-line-soft)', display: 'flex', justifyContent: checked ? 'flex-end' : 'flex-start' }}
  >
    <span style={{ width: 20, height: 20, borderRadius: '50%', background: 'var(--cs-card)' }} />
  </button>
)

const REGION_IDS = REGIONS.map(r => r.id)
const emptyForm = { regionId: 'tw', providerId: '', value: '', bankCode: '', customName: '', label: '', isPublic: true }

const PaymentMethodsPage = () => {
  const { user } = useApp()
  const { t } = useI18n()
  const goRoot = useGoRoot()
  const [methods, setMethods] = useState(null)
  const [form, setForm] = useState(null) // null 表示表單收起
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(null)

  const colRef = collection(db, 'users', user.uid, 'paymentMethods')

  useEffect(() => {
    return onSnapshot(collection(db, 'users', user.uid, 'paymentMethods'), snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      data.sort((a, b) => (a.createdAt?.toMillis?.() ?? Infinity) - (b.createdAt?.toMillis?.() ?? Infinity))
      setMethods(data)
    }, err => {
      console.error('Failed to load payment methods', err)
      setMethods([])
    })
  }, [user.uid])

  const providers = form ? PROVIDERS.filter(p => p.region === form.regionId || p.region === '*') : []
  const provider = form ? getProvider(form.providerId) : null
  const patch = (p) => { setForm(f => ({ ...f, ...p })); setError('') }

  const startAdd = () => { setEditingId(null); setForm(emptyForm); setError('') }
  const startEdit = (m) => {
    setEditingId(m.id)
    setForm({ regionId: REGION_IDS.includes(getProvider(m.providerId)?.region) ? getProvider(m.providerId).region : 'tw', providerId: m.providerId, value: m.value, bankCode: m.bankCode ?? '', customName: m.customName ?? '', label: m.label ?? '', isPublic: m.isPublic })
    setError('')
  }

  const handleSave = async () => {
    if (!provider) return setError(t('pay.selectMethod'))
    const value = normalizeValue(provider, form.value)
    const bankCode = form.bankCode.trim()
    const customName = form.customName.trim()
    const msg = validatePayment(provider, { value, bankCode, customName }, t)
    if (msg) return setError(msg)
    const data = { providerId: provider.id, value, label: form.label.trim(), isPublic: form.isPublic, ...(provider.kind === 'bank' ? { bankCode } : {}), ...(provider.kind === 'custom' ? { customName } : {}) }
    setSaving(true)
    try {
      if (editingId) await updateDoc(doc(colRef, editingId), data)
      else await addDoc(colRef, { ...data, createdAt: serverTimestamp() })
      setForm(null)
    } catch (err) {
      console.error('Failed to save payment method', err)
      setError(t('pay.saveFailed'))
    }
    setSaving(false)
  }

  const handleDelete = async (m) => {
    if (!confirm(t('pay.confirmDelete', { name: methodName(m, t) }))) return
    try {
      await deleteDoc(doc(colRef, m.id))
    } catch (err) {
      console.error('Failed to delete', err)
      alert(t('pay.deleteFailed'))
    }
  }

  const togglePublic = (m, isPublic) =>
    updateDoc(doc(colRef, m.id), { isPublic }).catch(err => {
      console.error('Failed to update', err)
      alert(t('pay.updateFailed'))
    })

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 24px)' }}>
      <div className="cs-header" style={{ background: 'var(--cs-rc-head)', padding: '16px 16px 20px', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button onClick={() => goRoot(ROUTES.split)} aria-label={t('pay.back')} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.9)', fontSize: 26, cursor: 'pointer', lineHeight: 1, padding: 0 }}>‹</button>
          <div style={{ color: '#fff', fontSize: 16, fontWeight: 500, flex: 1, minWidth: 0 }}>{t('pay.title')}</div>
          <HomeButton />
        </div>
      </div>

      <div className="cs-body" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--cs-text)' }}>{t('pay.mine')}</div>
        </div>

        {methods === null && <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--cs-text-sub)' }}>{t('common.loading')}</div>}

        {methods?.length === 0 && (
          <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--cs-text-sub)', fontSize: 14 }}>{t('pay.empty')}</div>
        )}

        {methods?.map(m => {
          return (
            <div key={m.id} style={card}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--cs-text)' }}>{methodName(m, t)}{m.label ? `・${m.label}` : ''}</div>
                  <div style={{ fontSize: 13, color: 'var(--cs-text-sub)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{describeMethod(m, t)}</div>
                </div>
                <button onClick={() => setPreview(m)} aria-label={t('pay.preview')} style={iconBtn}><Eye size={18} color="var(--cs-text-sub)" /></button>
                <button onClick={() => startEdit(m)} aria-label={t('common.edit')} style={iconBtn}><Pencil size={18} color="var(--cs-text-sub)" /></button>
                <button onClick={() => handleDelete(m)} aria-label={t('common.delete')} style={iconBtn}><Trash2 size={18} color="var(--cs-danger)" /></button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, paddingTop: 10, borderTop: '0.5px solid var(--cs-border)' }}>
                <span style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{m.isPublic ? t('pay.visible') : t('pay.private')}</span>
                <Switch checked={m.isPublic} onChange={v => togglePublic(m, v)} />
              </div>
            </div>
          )
        })}

        {form && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ ...card, width: '100%', maxWidth: 360, maxHeight: '90vh', overflowY: 'auto', padding: 20, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--cs-text)' }}>{editingId ? t('pay.editTitle') : t('pay.addTitle')}</div>

            {REGIONS.length > 1 && <div>
              <div style={label}>{t('pay.region')}</div>
              <div style={{ display: 'flex', gap: 8 }}>
                {REGIONS.map(r => (
                  <button key={r.id} disabled={!!editingId} onClick={() => patch({ regionId: r.id, providerId: '' })}
                    style={{ flex: 1, padding: '9px 0', borderRadius: 6, fontSize: 14, cursor: editingId ? 'default' : 'pointer', border: form.regionId === r.id ? '1.5px solid var(--cs-rc-stamp)' : '0.5px solid var(--cs-border)', background: form.regionId === r.id ? 'var(--cs-soft)' : 'var(--cs-card)', color: form.regionId === r.id ? 'var(--cs-rc-owe)' : 'var(--cs-text-sub)' }}>
                    {t(r.labelKey)}
                  </button>
                ))}
              </div>
            </div>}

            <div>
              <div style={label}>{t('pay.method')}</div>
              {providers.length === 0
                ? <div style={{ fontSize: 13, color: 'var(--cs-text-mute)' }}>{t('pay.noProviders')}</div>
                : <select value={form.providerId} disabled={!!editingId} onChange={e => patch({ providerId: e.target.value, value: '', bankCode: '', customName: '' })} style={input}>
                    <option value="">{t('pay.choose')}</option>
                    {providers.map(p => <option key={p.id} value={p.id}>{providerName(p, t)}</option>)}
                  </select>}
            </div>

            {provider?.kind === 'bank' && (
              <div>
                <div style={label}>{t('pay.bank')}</div>
                <BankPicker value={form.bankCode} onChange={bankCode => patch({ bankCode })} />
              </div>
            )}
            {provider?.kind === 'custom' && (
              <div>
                <div style={label}>{t('pay.method')}</div>
                <input type="text" maxLength={20} value={form.customName} onChange={e => patch({ customName: e.target.value })} placeholder={t('pay.customNamePlaceholder')} style={input} />
              </div>
            )}
            {provider && (
              <div>
                <div style={label}>{provider.kind === 'bank' ? t('pay.accountLabel') : provider.kind === 'custom' ? t('pay.detailsLabel') : t(provider.valueLabelKey)}</div>
                {/* App 類 maxLength=1000 是貼上整段分享文字的上限，儲存前會 parse 成短值；custom 的 200 與 firestore.rules 的 value 上限一致 */}
                <input type="text" inputMode={provider.kind === 'bank' ? 'numeric' : 'text'} maxLength={provider.kind === 'bank' ? 20 : provider.kind === 'custom' ? 200 : 1000} value={form.value} onChange={e => patch({ value: e.target.value })} placeholder={provider.kind === 'custom' ? t('pay.detailsPlaceholder') : provider.placeholderKey ? t(provider.placeholderKey) : provider.placeholder} style={input} />
                {provider.hintKey && <div style={{ fontSize: 11, color: 'var(--cs-text-mute)', marginTop: 6 }}>{t(provider.hintKey)}</div>}
              </div>
            )}
            {provider && (
              <div>
                <div style={label}>{t('pay.note')}</div>
                <input type="text" maxLength={20} value={form.label} onChange={e => patch({ label: e.target.value })} placeholder={t('pay.notePlaceholder')} style={input} />
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, color: 'var(--cs-text)' }}>{t('pay.public')}</span>
              <Switch checked={form.isPublic} onChange={v => patch({ isPublic: v })} />
            </div>

            {error && <div style={{ fontSize: 12, color: 'var(--cs-danger)' }}>{error}</div>}

            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setForm(null)} style={{ flex: 1, padding: '11px 0', borderRadius: 6, border: '0.5px solid var(--cs-border)', background: 'var(--cs-card)', color: 'var(--cs-text-sub)', fontSize: 14, cursor: 'pointer' }}>{t('common.cancel')}</button>
              <button onClick={handleSave} disabled={saving} style={{ flex: 1, padding: '11px 0', borderRadius: 6, border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontSize: 14, fontWeight: 500, cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>{saving ? t('common.saving') : t('common.save')}</button>
            </div>
          </div>
          </div>
        )}
      </div>

      {preview && <PaymentMethodModal method={preview} heading={t('pay.heading')} onClose={() => setPreview(null)} />}
      <SplitTabBar active="receive" createLabel="tab.createReceive" onCreate={startAdd} />
    </div>
  )
}

export default PaymentMethodsPage
