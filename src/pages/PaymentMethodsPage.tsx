// /payment-methods — 我的收款方式：新增、編輯、刪除，可切換是否公開顯示，並預覽對方看到的樣子與測試開啟 App。
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { useGoRoot } from '../hooks/useGoRoot'
import { collection, doc, onSnapshot, addDoc, updateDoc, deleteDoc, serverTimestamp, writeBatch, deleteField } from 'firebase/firestore'
import { DndContext, MouseSensor, TouchSensor, useSensor, useSensors, closestCenter } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable'
import { Pencil, Trash2, Eye, ScanLine, Lock } from 'lucide-react'
import { db } from '../config/firebase'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import BankPicker from '../components/BankPicker'
import RequiredMark from '../components/RequiredMark'
import PaymentMethodModal from '../components/PaymentMethodModal'
import BackClose from '../components/BackClose'
import QrImage from '../components/QrImage'
import QrScanModal from '../components/QrScanModal'
import { REGIONS, PROVIDERS, getProvider, providerName, methodName, normalizeValue, describeMethod, validatePayment, sortMethods } from '../config/paymentProviders'
import { ROUTES } from '../routes'
import type { DragEndEvent } from '@dnd-kit/core'
import type { PaymentMethod } from '../types/payment'
import SplitTabBar from '../components/SplitTabBar'
import HomeButton from '../components/HomeButton'

const card: CSSProperties = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }
const input: CSSProperties = { width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)', boxSizing: 'border-box' }
const label: CSSProperties = { fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }
const iconBtn: CSSProperties = { background: 'none', border: 'none', padding: 6, cursor: 'pointer', display: 'flex' }

const Switch = ({ checked, onChange }: { checked: boolean; onChange: (next: boolean) => void }) => (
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
interface MethodForm { regionId: string; providerId: string; value: string; bankCode: string; customName: string; qr: string; label: string; isPublic: boolean }
type MethodDoc = PaymentMethod & { id: string }
const emptyForm: MethodForm = { regionId: 'tw', providerId: '', value: '', bankCode: '', customName: '', qr: '', label: '', isPublic: true }

// 可長按拖曳排序的卡片：滑鼠要移動一小段才開始拖，觸控要長按 250ms（短按與捲動不受影響）
const SortableCard = ({ id, children }: { id: string; children: ReactNode }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      style={{
        ...card,
        transform: transform ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined, // 只允許上下移動
        transition,
        opacity: isDragging ? 0.85 : 1,
        boxShadow: isDragging ? '0 6px 18px rgba(0,0,0,0.18)' : undefined,
        position: 'relative',
        zIndex: isDragging ? 10 : 'auto',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
    >
      {children}
    </div>
  )
}

const PaymentMethodsPage = () => {
  const { user } = useApp()
  const { t } = useI18n()
  const goRoot = useGoRoot()
  const [methods, setMethods] = useState<MethodDoc[] | null>(null)
  const [form, setForm] = useState<MethodForm | null>(null) // null 表示表單收起
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<MethodDoc | null>(null)
  const [scanning, setScanning] = useState(false)

  const colRef = collection(db, 'users', user!.uid, 'paymentMethods')

  useEffect(() => {
    return onSnapshot(collection(db, 'users', user!.uid, 'paymentMethods'), snap => {
      setMethods(sortMethods(snap.docs.map(d => ({ id: d.id, ...(d.data() as PaymentMethod) }))) as MethodDoc[])
    }, err => {
      console.error('Failed to load payment methods', err)
      setMethods([])
    })
  }, [user!.uid])

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  )

  // 放開後依新順序把 order 寫回（全部重寫，舊資料沒有 order 也一併補上）
  const handleDragEnd = async ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = methods!.findIndex(m => m.id === active.id)
    const to = methods!.findIndex(m => m.id === over.id)
    if (from < 0 || to < 0) return
    const next = arrayMove(methods!, from, to)
    setMethods(next)
    try {
      const batch = writeBatch(db)
      next.forEach((m, i) => batch.update(doc(colRef, m.id), { order: i }))
      await batch.commit()
    } catch (err) {
      console.error('Failed to reorder payment methods', err)
      alert(t('pay.reorderFailed'))
    }
  }

  const providers = form ? PROVIDERS.filter(p => p.region === form.regionId || p.region === '*') : []
  const provider = form ? getProvider(form.providerId) : null
  const patch = (p: Partial<MethodForm>) => { setForm(f => ({ ...f!, ...p })); setError('') }

  const startAdd = () => { setEditingId(null); setForm(emptyForm); setError('') }
  const startEdit = (m: MethodDoc) => {
    setEditingId(m.id)
    setForm({ regionId: REGION_IDS.includes(getProvider(m.providerId)?.region as string) ? getProvider(m.providerId)!.region : 'tw', providerId: m.providerId, value: m.value as string, bankCode: m.bankCode ?? '', customName: m.customName ?? '', qr: m.qr ?? '', label: m.label ?? '', isPublic: m.isPublic as boolean })
    setError('')
  }

  const handleSave = async () => {
    if (!provider) return setError(t('pay.selectMethod'))
    const value = normalizeValue(provider, form!.value)
    const bankCode = form!.bankCode.trim()
    const customName = form!.customName.trim()
    const qr = provider.kind === 'custom' ? form!.qr : ''
    const msg = validatePayment(provider, { value, bankCode, customName, qr }, t)
    if (msg) return setError(msg)
    const data = { providerId: provider.id, value, label: form!.label.trim(), isPublic: form!.isPublic, ...(provider.kind === 'bank' ? { bankCode } : {}), ...(provider.kind === 'custom' ? { customName } : {}) }
    setSaving(true)
    try {
      if (editingId) await updateDoc(doc(colRef, editingId), { ...data, ...(provider.kind === 'custom' ? { qr: qr || deleteField() } : {}) })
      else {
        // 新的排在最後；舊資料可能還沒有 order，就以目前的位置數量接在後面
        const order = methods!.reduce((max, m) => Math.max(max, typeof m.order === 'number' ? m.order : -1), methods!.length - 1) + 1
        await addDoc(colRef, { ...data, ...(qr ? { qr } : {}), order, createdAt: serverTimestamp() })
      }
      setForm(null)
    } catch (err) {
      console.error('Failed to save payment method', err)
      setError(t('pay.saveFailed'))
    }
    setSaving(false)
  }

  const handleDelete = async (m: MethodDoc) => {
    if (!confirm(t('pay.confirmDelete', { name: methodName(m, t) as string }))) return
    try {
      await deleteDoc(doc(colRef, m.id))
    } catch (err) {
      console.error('Failed to delete', err)
      alert(t('pay.deleteFailed'))
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>
      <div className="cs-header" style={{ background: 'var(--cs-rc-head)' }}>
        <div className="cs-header-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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

        {(methods?.length ?? 0) > 1 && <div style={{ fontSize: 11, color: 'var(--cs-text-mute)' }}>{t('pay.dragHint')}</div>}

        {methods && (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={methods.map(m => m.id)} strategy={verticalListSortingStrategy}>
              {methods.map(m => (
                <SortableCard key={m.id} id={m.id}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--cs-text)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        {m.qr && <ScanLine size={15} color="var(--cs-text-sub)" aria-label={t('pay.qr.badge')} style={{ flexShrink: 0 }} />}
                        <span>{methodName(m, t)}{m.label ? `・${m.label}` : ''}</span>
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--cs-text-sub)', display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                        {!m.isPublic && <Lock size={12} color="var(--cs-text-sub)" aria-label={t('pay.private')} style={{ flexShrink: 0 }} />}
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{describeMethod(m, t)}</span>
                      </div>
                    </div>
                    <button onClick={() => setPreview(m)} aria-label={t('pay.preview')} style={iconBtn}><Eye size={18} color="var(--cs-text-sub)" /></button>
                    <button onClick={() => startEdit(m)} aria-label={t('common.edit')} style={iconBtn}><Pencil size={18} color="var(--cs-text-sub)" /></button>
                    <button onClick={() => handleDelete(m)} aria-label={t('common.delete')} style={iconBtn}><Trash2 size={18} color="var(--cs-danger)" /></button>
                  </div>
                </SortableCard>
              ))}
            </SortableContext>
          </DndContext>
        )}

        {form && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <BackClose onClose={() => setForm(null)} />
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
              <div style={label}>{t('pay.method')}<RequiredMark /></div>
              {providers.length === 0
                ? <div style={{ fontSize: 13, color: 'var(--cs-text-mute)' }}>{t('pay.noProviders')}</div>
                : <select value={form.providerId} disabled={!!editingId} aria-required="true" onChange={e => patch({ providerId: e.target.value, value: '', bankCode: '', customName: '' })} style={input}>
                    <option value="">{t('pay.choose')}</option>
                    {providers.map(p => <option key={p.id} value={p.id}>{providerName(p, t)}</option>)}
                  </select>}
            </div>

            {provider?.kind === 'bank' && (
              <div>
                <div style={label}>{t('pay.bank')}<RequiredMark /></div>
                <BankPicker value={form.bankCode} onChange={bankCode => patch({ bankCode })} />
              </div>
            )}
            {provider?.kind === 'custom' && (
              <div>
                <div style={label}>{t('pay.method')}<RequiredMark /></div>
                <input type="text" maxLength={20} aria-required="true" value={form.customName} onChange={e => patch({ customName: e.target.value })} placeholder={t('pay.customNamePlaceholder')} style={input} />
              </div>
            )}
            {provider?.kind === 'custom' && (
              <div>
                <div style={label}>{t('pay.qr.label')}</div>
                {form.qr
                  ? <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <QrImage text={form.qr} size={160} alt={t('pay.qr.alt', { name: form.customName || t('provider.custom') })} />
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button onClick={() => setScanning(true)} style={{ flex: 1, padding: '9px 0', borderRadius: 6, border: '0.5px solid var(--cs-border)', background: 'var(--cs-card)', color: 'var(--cs-text)', fontSize: 13, cursor: 'pointer' }}>{t('pay.qr.rescan')}</button>
                        <button onClick={() => patch({ qr: '' })} style={{ flex: 1, padding: '9px 0', borderRadius: 6, border: '0.5px solid var(--cs-border)', background: 'var(--cs-card)', color: 'var(--cs-danger)', fontSize: 13, cursor: 'pointer' }}>{t('pay.qr.remove')}</button>
                      </div>
                    </div>
                  : <button onClick={() => setScanning(true)} style={{ width: '100%', padding: '10px 0', borderRadius: 6, border: '0.5px dashed var(--cs-border)', background: 'var(--cs-bg)', color: 'var(--cs-text)', fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><ScanLine size={16} />{t('pay.qr.scan')}</button>}
              </div>
            )}
            {provider && (
              <div>
                <div style={label}>{provider.kind === 'bank' ? t('pay.accountLabel') : provider.kind === 'custom' ? t('pay.detailsLabel') : t(provider.valueLabelKey as string)}{provider.kind !== 'custom' && <RequiredMark />}</div>
                {/* App 類 maxLength=1000 是貼上整段分享文字的上限，儲存前會 parse 成短值；custom 的 200 與 firestore.rules 的 value 上限一致 */}
                <input type="text" inputMode={provider.kind === 'bank' ? 'numeric' : 'text'} maxLength={provider.kind === 'bank' ? 20 : provider.kind === 'custom' ? 200 : 1000} value={form.value} aria-required={provider.kind !== 'custom' ? 'true' : undefined} onChange={e => patch({ value: e.target.value })} placeholder={provider.kind === 'custom' ? t('pay.detailsPlaceholder') : provider.placeholderKey ? t(provider.placeholderKey) : provider.placeholder} style={input} />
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

      {scanning && <QrScanModal onClose={() => setScanning(false)} onResult={text => { patch({ qr: text }); setScanning(false) }} />}
      {preview && <PaymentMethodModal method={preview} heading={t('pay.heading')} onClose={() => setPreview(null)} />}
      <SplitTabBar active="receive" createLabel="tab.createReceive" onCreate={startAdd} />
    </div>
  )
}

export default PaymentMethodsPage
