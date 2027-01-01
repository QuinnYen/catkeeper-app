// 「設定 → 帳號」的發票存摺區塊（預設收合，目前只有管理員看得到）：一把金鑰，顯示到期日，可測試與刪除。從發票頁按「前往設定」進來時預設展開。
// 金鑰只送到後端保存，畫面只顯示末 4 碼。測試結果用彈窗顯示期別、張數、最新開立時間、店家類別與欄位名稱。
import { useEffect, useState, type CSSProperties } from 'react'
import { useSearchParams } from 'react-router-dom'
import PaidSection from '../../components/PaidSection'
import Modal from '../../components/Modal'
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

const DAYS = [30, 90, 180]
const APPLY_URL = 'https://invos.com.tw/what-is-mcp/' // 發票存摺官方的 MCP 說明與金鑰申請
const hint: CSSProperties = { fontSize: 12, color: 'var(--cs-text-sub)', lineHeight: 1.6 }
const row: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8 }
const button: CSSProperties = { width: 68, flexShrink: 0 } // 儲存、測試、刪除一樣寬
const ERROR_KEYS: Record<string, string> = { key_format: 'invoice.errFormat', key_invalid: 'invoice.errKey', invoice_failed: 'invoice.errRead' }

const Panel = () => {
  const { t } = useI18n()
  const [saved, setSaved] = useState<InvoiceKey | null | undefined>(undefined) // undefined：載入中
  const [key, setKey] = useState('')
  const [days, setDays] = useState(DAYS[0])
  const [result, setResult] = useState<InvoiceTestResult | null>(null)
  const [busy, setBusy] = useState<string | null>(null) // 'save' | 'test' | 'delete'
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    invoiceStatus().then((r) => alive && setSaved(r.key)).catch(() => alive && setError(t('invoice.errStatus')))
    return () => { alive = false }
  }, [t])

  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name); setError('')
    try { await fn() } catch (e) { setError(isOfflineError(e) ? t('offline.needNetwork') : t(ERROR_KEYS[(e as Error).message] ?? 'invoice.errGeneric')) } finally { setBusy(null) }
  }
  const onSave = () => run('save', async () => { setSaved((await saveInvoiceKey(key, days)).key); setKey('') })
  const onTest = () => run('test', async () => { setResult(await testInvoice()) })
  const onDelete = async () => {
    if (!await confirmDialog(t('invoice.deleteConfirm'), { danger: true })) return
    run('delete', async () => { setSaved((await deleteInvoiceKey()).key) })
  }
  const idle = busy !== null
  const expired = !!saved && saved.expiresAt < Date.now()

  return (
    <>
      <div style={hint}>
        {t('invoice.desc')}{' '}
        <a href={APPLY_URL} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--cs-rc-stamp)', textDecoration: 'underline' }}>{t('invoice.applyLink')}</a>
      </div>
      {saved === undefined && !error && <div style={hint}>{t('invoice.loading')}</div>}
      {saved && (
        <div style={row}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, color: 'var(--cs-text)' }}>{t('invoice.keyTitle', { last4: saved.last4 })}</div>
            <div style={{ ...hint, color: expired ? 'var(--cs-danger)' : 'var(--cs-text-sub)' }}>
              {t(expired ? 'invoice.expired' : 'invoice.expires', { date: toDateStr(new Date(saved.expiresAt)).replaceAll('-', '/') })}
            </div>
          </div>
          <Button type="button" variant="outline" style={button} disabled={idle} onClick={onTest}>{busy === 'test' ? '…' : t('invoice.test')}</Button>
          <Button type="button" variant="outline" className="border-destructive text-destructive hover:text-destructive" style={button} disabled={idle} onClick={onDelete}>{t('invoice.delete')}</Button>
        </div>
      )}
      {saved === null && (
        <>
          <Input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="inv_" aria-label={t('invoice.keyLabel')} />
          <div style={row}>
            <div role="group" aria-label={t('invoice.duration')} style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', background: 'var(--cs-soft)', borderRadius: 8, padding: 3 }}>
              {DAYS.map((n) => <SegmentButton key={n} type="button" active={days === n} onClick={() => setDays(n)}>{t('invoice.days', { n })}</SegmentButton>)}
            </div>
            <Button type="button" style={button} disabled={idle || !key.trim()} onClick={onSave}>{t('invoice.save')}</Button>
          </div>
        </>
      )}
      {error && <div role="alert" style={{ ...hint, color: 'var(--cs-danger)' }}>{error}</div>}
      {result && (
        <Modal onClose={() => setResult(null)} label={t('invoice.resultTitle')} style={{ position: 'fixed', left: 16, right: 16, top: '15vh', margin: '0 auto', maxWidth: 400, zIndex: 201, background: 'var(--cs-card)', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '70vh' }}>
          <b style={{ fontSize: 15, color: 'var(--cs-text)' }}>{t('invoice.resultTitle')}</b>
          <div style={{ ...hint, color: 'var(--cs-text)', overflowY: 'auto', userSelect: 'text', wordBreak: 'break-all' }}>
            {result.periods.map((p) => <div key={p.period}>{t('invoice.periodLine', { period: p.period, count: p.count, latest: p.latest ?? '—' })}</div>)}
            <div style={{ marginTop: 8, fontWeight: 600 }}>{t('invoice.categories')}</div>
            <div>{result.categories.length ? result.categories.join(', ') : '—'}</div>
            <div style={{ marginTop: 8, fontWeight: 600 }}>{t('invoice.fields')}</div>
            <div>{result.fields.join(', ')}</div>
          </div>
          <Button type="button" variant="outline" onClick={() => setResult(null)}>{t('invoice.close')}</Button>
        </Modal>
      )}
    </>
  )
}

const InvoiceKeyCard = () => {
  const { t } = useI18n()
  const { user } = useApp()
  const role = usePlan(user?.uid, !!user && !user.guest)
  const [params] = useSearchParams()
  if (role !== 'admin' || !canUseInvoice()) return null
  return (
    <PaidSection title={t('invoice.title')} status="free" defaultOpen={params.get('open') === 'invoice'}>
      <Panel />
    </PaidSection>
  )
}

export default InvoiceKeyCard
