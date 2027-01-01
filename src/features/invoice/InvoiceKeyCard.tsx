// 「設定 → 帳號」的發票存摺區塊（預設收合，目前只有管理員看得到）：貼上金鑰、刪除、測試讀取。
// 金鑰只送到後端保存，畫面只顯示末 4 碼。測試讀取只顯示期別、張數、最新開立時間與欄位名稱。
import { useEffect, useState, type CSSProperties } from 'react'
import PaidSection from '../../components/PaidSection'
import { useApp } from '../../context/AppContext'
import { useI18n } from '../../i18n/I18nProvider'
import usePlan from '../../hooks/usePlan'
import { canUseInvoice, invoiceStatus, saveInvoiceKey, deleteInvoiceKey, testInvoice, type InvoiceStatus, type InvoiceTestResult } from '../../utils/invoiceApi'
import { isOfflineError } from '../../utils/apiFetch'
import { confirmDialog } from '../../utils/dialogs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const hint: CSSProperties = { fontSize: 12, color: 'var(--cs-text-sub)', lineHeight: 1.6 }
const ERROR_KEYS: Record<string, string> = { key_format: 'invoice.errFormat', key_invalid: 'invoice.errKey', invoice_failed: 'invoice.errRead' }

const Panel = () => {
  const { t } = useI18n()
  const [status, setStatus] = useState<InvoiceStatus | null>(null) // null：載入中
  const [key, setKey] = useState('')
  const [result, setResult] = useState<InvoiceTestResult | null>(null)
  const [busy, setBusy] = useState<string | null>(null) // 'save' | 'test' | 'delete'
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    invoiceStatus().then((r) => alive && setStatus(r)).catch(() => alive && setError(t('invoice.errStatus')))
    return () => { alive = false }
  }, [t])

  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name); setError('')
    try { await fn() } catch (e) { setError(isOfflineError(e) ? t('offline.needNetwork') : t(ERROR_KEYS[(e as Error).message] ?? 'invoice.errGeneric')) } finally { setBusy(null) }
  }
  const onSave = () => run('save', async () => { setStatus(await saveInvoiceKey(key)); setKey(''); setResult(null) })
  const onTest = () => run('test', async () => { setResult(null); setResult(await testInvoice()) })
  const onDelete = async () => {
    if (!await confirmDialog(t('invoice.deleteConfirm'), { danger: true })) return
    run('delete', async () => { setStatus(await deleteInvoiceKey()); setResult(null) })
  }
  const idle = busy !== null

  return (
    <>
      <div style={hint}>{t('invoice.desc')}</div>
      <div style={hint}>{status === null ? t('invoice.loading') : status.saved ? t('invoice.saved', { last4: status.last4 ?? '' }) : t('invoice.notSaved')}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <Input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="inv_" aria-label={t('invoice.keyLabel')} />
        <Button type="button" disabled={idle || !key.trim()} onClick={onSave}>{t('invoice.save')}</Button>
      </div>
      {status?.saved && (
        <div style={{ display: 'flex', gap: 8 }}>
          <Button type="button" variant="outline" style={{ flex: 1 }} disabled={idle} onClick={onTest}>{t(busy === 'test' ? 'invoice.testing' : 'invoice.test')}</Button>
          <Button type="button" variant="outline" className="border-destructive text-destructive hover:text-destructive" disabled={idle} onClick={onDelete}>{t('invoice.delete')}</Button>
        </div>
      )}
      {error && <div role="alert" style={{ ...hint, color: 'var(--cs-danger)' }}>{error}</div>}
      {result && (
        <div style={{ ...hint, color: 'var(--cs-text)', userSelect: 'text', wordBreak: 'break-all' }}>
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
