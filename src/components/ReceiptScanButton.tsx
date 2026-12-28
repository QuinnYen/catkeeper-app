// 收據辨識入口（逐項分帳卡片最上方）：左邊按鈕、右邊說明；選好照片後交給雲端辨識，結果填進品項與上方欄位。
// 不加 capture：由系統選單決定拍照或選相簿。成功後呼叫 onImported(notes)，由外層打開品項編輯頁並顯示提示。
// 只有已登入（非訪客）且有設定雲端函式網址時才顯示。
import { useRef, useState, type ChangeEvent, type CSSProperties } from 'react'
import { Camera, Loader2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import useOnlineStatus from '../hooks/useOnlineStatus'
import { useI18n } from '../i18n/I18nProvider'
import { canScanReceipt, scanReceipt } from '../utils/receiptApi'
import { receiptToForm } from '../utils/receiptImport'
import { ITEMS_MAX, makeItem, type FormItem } from '../utils/expenseHelpers'
import type { Uid } from '../types/group'
import { confirmDialog } from '../utils/dialogs'

interface ReceiptScanButtonProps {
  items: FormItem[]
  setItems: (items: FormItem[]) => void
  feeAmount: string
  setFeeAmount: (v: string) => void
  setFeeMode: (mode: 'proportional' | 'equal') => void
  memberUids: Uid[]
  currency: string
  /** 先填上方欄位（店名、日期、幣別），回傳實際填了哪些欄位 */
  onScanFields?: (fields: { merchant: string | null; date: string | null; currency: string | null; category: string | null }) => string[]
  onImported?: (notes: string[]) => void
  wrapStyle?: CSSProperties
}

const ReceiptScanButton = ({ items, setItems, feeAmount, setFeeAmount, setFeeMode, memberUids, currency, onScanFields, onImported, wrapStyle = { marginBottom: 12 } }: ReceiptScanButtonProps) => {
  const { t, lang, fmt } = useI18n()
  const { user } = useApp()
  const fileRef = useRef<HTMLInputElement>(null)
  const online = useOnlineStatus() // 收據辨識要連雲端，離線時灰掉並說明原因
  const [scanning, setScanning] = useState(false)
  const [scanError, setScanError] = useState('')
  if (!canScanReceipt() || !user || user.guest) return null

  // 已有內容時先確認，避免誤蓋掉手動輸入
  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || scanning) return
    setScanError('')
    setScanning(true)
    try {
      const { receipt, remaining } = await scanReceipt(file, lang)
      const form = receiptToForm(receipt)
      if (form.items.length === 0) { setScanError('unreadable'); return }
      const hasContent = items.some(it => it.name.trim() || it.amount) || !!feeAmount
      if (hasContent && !await confirmDialog(t('items.scan.confirmReplace'))) return
      setItems(form.items.map(it => makeItem({ ...it, uids: memberUids })))
      setFeeAmount(form.feeAmount)
      setFeeMode('proportional')
      // 先填上方欄位（店名、日期、幣別），回傳實際填了哪些
      const filled = onScanFields?.({ merchant: form.merchant, date: form.date, currency: form.currency, category: form.category }) ?? []
      const notes: string[] = []
      if (filled.length > 0) notes.push(t('items.scan.filled', { fields: filled.map(k => t(`items.scan.field.${k}`)).join(t('items.scan.sep')) }))
      if (form.currency && form.currency !== currency && !filled.includes('currency')) notes.push(t('items.scan.currencyDiff', { detected: form.currency, current: currency }))
      if (form.mergedDiscounts > 0) notes.push(t('items.scan.discountMerged', { n: form.mergedDiscounts }))
      if (form.discount > 0) notes.push(t('items.scan.discountOrder', { amount: fmt.money(form.discount, form.currency || currency) }))
      if (form.truncated) notes.push(t('items.scan.truncated', { max: ITEMS_MAX }))
      if (form.adjusted !== 0) notes.push(t('items.scan.adjusted', { amount: fmt.money(Math.abs(form.adjusted), form.currency || currency) }))
      if (form.mismatch) notes.push(t('items.scan.mismatch'))
      notes.push(t('items.scan.checkHint'))
      if (remaining) notes.push(t('items.scan.remaining', { day: remaining.day, month: remaining.month }))
      onImported?.(notes)
    } catch (err) {
      setScanError((err as { kind?: string } | null)?.kind || 'busy')
    } finally {
      setScanning(false)
    }
  }

  return (
    <div style={wrapStyle}>
      <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} style={{ display: 'none' }} />
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={scanning || !online}
          style={{
            display: 'flex', alignItems: 'center', gap: 6, padding: '10px 14px', borderRadius: 6, flexShrink: 0,
            border: '1px solid var(--cs-rc-stamp)', background: 'var(--cs-card)', color: 'var(--cs-rc-stamp)', fontSize: 14, fontWeight: 500,
            cursor: scanning ? 'wait' : online ? 'pointer' : 'not-allowed', opacity: scanning || !online ? 0.6 : 1,
          }}
        >
          {scanning ? <Loader2 size={16} className="cs-spin" /> : <Camera size={16} />}
          {scanning ? t('items.scan.loading') : t('items.scan.button')}
        </button>
        <div style={{ flex: '1 1 150px', minWidth: 0, fontSize: 11, color: 'var(--cs-text-sub)' }}>{online ? t('items.scan.hint') : t('offline.needNetwork')}</div>
      </div>
      {scanError && <div role="alert" style={{ marginTop: 8, fontSize: 12, color: 'var(--cs-danger)' }}>{t(`items.scan.err.${scanError}`)}</div>}
    </div>
  )
}

export default ReceiptScanButton
