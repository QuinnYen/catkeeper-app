// 「設定 → 帳號」的發票存摺區塊（預設收合，目前只有管理員看得到）：最多兩把金鑰，各有名稱、到期日、測試與刪除。
// 金鑰只送到後端保存，畫面只顯示末 4 碼。測試只顯示期別、張數、最新開立時間與欄位名稱。
import { useEffect, useState, type CSSProperties } from 'react'
import PaidSection from '../../components/PaidSection'
import { useApp } from '../../context/AppContext'
import { useI18n } from '../../i18n/I18nProvider'
import usePlan from '../../hooks/usePlan'
import { canUseInvoice, invoiceStatus, saveInvoiceKey, deleteInvoiceKey, testInvoice, type InvoiceKey, type InvoiceTestResult } from '../../utils/invoiceApi'
import { isOfflineError } from '../../utils/apiFetch'
import { confirmDialog } from '../../utils/dialogs'
import { toDateStr } from '../ledger/dates'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SegmentButton } from '@/components/ui/toggle-chip'

const MAX_KEYS = 2 // 與 functions/invoice.ts 一致
const DAYS = [30, 90, 180]
const hint: CSSProperties = { fontSize: 12, color: 'var(--cs-text-sub)', lineHeight: 1.6 }
const row: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8 }
const button: CSSProperties = { width: 68, flexShrink: 0 } // 儲存、測試、刪除一樣寬
const ERROR_KEYS: Record<string, string> = { key_format: 'invoice.errFormat', key_invalid: 'invoice.errKey', invoice_failed: 'invoice.errRead' }

const Panel = () => {
  const { t } = useI18n()
  const [keys, setKeys] = useState<InvoiceKey[] | null>(null) // null：載入中
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [days, setDays] = useState(DAYS[0])
  const [result, setResult] = useState<(InvoiceTestResult & { name: string }) | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    invoiceStatus().then((r) => alive && setKeys(r.keys)).catch(() => alive && setError(t('invoice.errStatus')))
    return () => { alive = false }
  }, [t])

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id); setError('')
    try { await fn() } catch (e) { setError(isOfflineError(e) ? t('offline.needNetwork') : t(ERROR_KEYS[(e as Error).message] ?? 'invoice.errGeneric')) } finally { setBusy(null) }
  }
  const onSave = () => run('save', async () => { setKeys((await saveInvoiceKey(name, key, days)).keys); setName(''); setKey(''); setResult(null) })
  const onTest = (k: InvoiceKey) => run(k.id, async () => { setResult(null); setResult({ ...await testInvoice(k.id), name: k.name }) })
  const onDelete = async (k: InvoiceKey) => {
    if (!await confirmDialog(t('invoice.deleteConfirm', { name: k.name }), { danger: true })) return
    run(k.id, async () => { setKeys((await deleteInvoiceKey(k.id)).keys); setResult(null) })
  }
  const idle = busy !== null
  const now = Date.now()

  return (
    <>
      <div style={hint}>{t('invoice.desc')}</div>
      {keys === null && !error && <div style={hint}>{t('invoice.loading')}</div>}
      {keys?.map((k) => (
        <div key={k.id} style={{ ...row, borderBottom: '0.5px solid var(--cs-border)', paddingBottom: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, color: 'var(--cs-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('invoice.keyTitle', { name: k.name, last4: k.last4 })}</div>
            <div style={{ ...hint, color: k.expiresAt < now ? 'var(--cs-danger)' : 'var(--cs-text-sub)' }}>
              {t(k.expiresAt < now ? 'invoice.expired' : 'invoice.expires', { date: toDateStr(new Date(k.expiresAt)).replaceAll('-', '/') })}
            </div>
          </div>
          <Button type="button" variant="outline" style={button} disabled={idle} onClick={() => onTest(k)}>{busy === k.id ? '…' : t('invoice.test')}</Button>
          <Button type="button" variant="outline" className="border-destructive text-destructive hover:text-destructive" style={button} disabled={idle} onClick={() => onDelete(k)}>{t('invoice.delete')}</Button>
        </div>
      ))}
      {keys !== null && keys.length < MAX_KEYS && (
        <>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={10} placeholder={t('invoice.nameLabel')} aria-label={t('invoice.nameLabel')} />
          <Input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="inv_" aria-label={t('invoice.keyLabel')} />
          <div style={row}>
            <div role="group" aria-label={t('invoice.duration')} style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', background: 'var(--cs-soft)', borderRadius: 8, padding: 3 }}>
              {DAYS.map((n) => <SegmentButton key={n} type="button" active={days === n} onClick={() => setDays(n)}>{t('invoice.days', { n })}</SegmentButton>)}
            </div>
            <Button type="button" style={button} disabled={idle || !name.trim() || !key.trim()} onClick={onSave}>{t('invoice.save')}</Button>
          </div>
        </>
      )}
      {error && <div role="alert" style={{ ...hint, color: 'var(--cs-danger)' }}>{error}</div>}
      {result && (
        <div style={{ ...hint, color: 'var(--cs-text)', userSelect: 'text', wordBreak: 'break-all' }}>
          <div>{result.name}</div>
          {result.periods.map((p) => <div key={p.period}>{t('invoice.periodLine', { period: p.period, count: p.count, latest: p.latest ?? '—' })}</div>)}
          <div style={{ marginTop: 6 }}>{t('invoice.fields')}</div>
          <div>{result.fields.join(', ')}</div>
        </div>
      )}
    </>
  )
}

const InvoiceKeyCard = () => {
  const { t } = useI18n()
  const { user } = useApp()
  const role = usePlan(user?.uid, !!user && !user.guest)
  if (role !== 'admin' || !canUseInvoice()) return null
  return (
    <PaidSection title={t('invoice.title')} status="free">
      <Panel />
    </PaidSection>
  )
}

export default InvoiceKeyCard
