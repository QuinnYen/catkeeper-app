// 逐項分帳的全螢幕品項編輯頁：一項一張卡（名稱、金額、點頭像切換誰分攤），底部顯示合計與每人應付。
// 狀態由父層（新增／編輯支出頁）持有，這裡直接改動；返回鍵只關這一頁（BackClose）。
import { useEffect, useRef, useState } from 'react'
import { X, Trash2, Plus, Camera, Image as ImageIcon, Loader2 } from 'lucide-react'
import Avatar from './Avatar'
import BackClose from './BackClose'
import RequiredMark from './RequiredMark'
import { getCurrency } from '../config/currencies'
import { useI18n } from '../i18n/I18nProvider'
import { useApp } from '../context/AppContext'
import { canScanReceipt, scanReceipt } from '../utils/receiptApi'
import { receiptToForm } from '../utils/receiptImport'
import { ITEMS_MAX, ITEM_NAME_MAX, makeItem, computeItemSplits, validateItems, excludeFromItems } from '../utils/expenseHelpers'

const inputStyle = {
  width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6,
  padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)',
}
const fieldLabel = { fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 6 }
const cardStyle = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }
const labelStyle = { fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }

const ItemsEditorSheet = ({
  items, setItems, feeAmount, setFeeAmount, feeMode, setFeeMode,
  members, excludedUid, currency, onClose,
}) => {
  const { t, fmt } = useI18n()
  const { user } = useApp()
  const cameraRef = useRef(null)
  const galleryRef = useRef(null)
  const [scanSource, setScanSource] = useState('camera')
  const [scanning, setScanning] = useState(false)
  const [scanError, setScanError] = useState('')
  const [scanNotes, setScanNotes] = useState([])
  const canScan = canScanReceipt() && !!user && !user.guest
  const symbol = getCurrency(currency).symbol
  // 貨幣符號寬度不一（¥、NT$、CHF…），輸入欄左側留的空間隨符號長度增加，數字才不會貼住符號
  const symbolPad = 28 + symbol.length * 9
  const memberOrder = members.map(([uid]) => uid)
  const selectable = memberOrder.filter(uid => uid !== excludedUid)

  // 開著時鎖住背景捲動，關閉後還原
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  const patchItem = (id, patch) => setItems(prev => prev.map(it => (it.id === id ? { ...it, ...patch } : it)))
  const toggleUid = (id, uid) => setItems(prev => prev.map(it => {
    if (it.id !== id) return it
    return { ...it, uids: it.uids.includes(uid) ? it.uids.filter(u => u !== uid) : [...it.uids, uid] }
  }))

  // 拍收據帶入：照片交給雲端辨識，結果直接填進品項。已有內容時先確認，避免誤蓋掉手動輸入
  const handleScanFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || scanning) return
    setScanError('')
    setScanNotes([])
    setScanning(true)
    try {
      const { receipt, remaining } = await scanReceipt(file)
      const form = receiptToForm(receipt)
      const hasContent = items.some(it => it.name.trim() || it.amount) || !!feeAmount
      if (form.items.length === 0 || (hasContent && !window.confirm(t('items.scan.confirmReplace')))) {
        if (form.items.length === 0) setScanError('unreadable')
        return
      }
      setItems(form.items.map(it => makeItem({ ...it, uids: selectable })))
      setFeeAmount(form.feeAmount)
      setFeeMode('proportional')
      const notes = []
      if (form.currency && form.currency !== currency) notes.push(t('items.scan.currencyDiff', { detected: form.currency, current: currency }))
      if (form.droppedNegative > 0) notes.push(t('items.scan.droppedNegative', { n: form.droppedNegative }))
      if (form.truncated) notes.push(t('items.scan.truncated', { max: ITEMS_MAX }))
      if (form.mismatch) notes.push(t('items.scan.mismatch'))
      notes.push(t('items.scan.checkHint'))
      if (remaining) notes.push(t('items.scan.remaining', { day: remaining.day, month: remaining.month }))
      setScanNotes(notes)
    } catch (err) {
      setScanError(err?.kind || 'busy')
    } finally {
      setScanning(false)
    }
  }

  // 不分攤的付款人當作沒被選，畫面、計算、驗證都用同一份
  const effective = excludeFromItems(items, excludedUid)
  const fee = { amount: feeAmount, mode: feeMode }
  const error = validateItems(effective, fee)
  const { splits, itemsTotal, feeTotal, total } = computeItemSplits({ items: effective, fee, memberOrder })
  const errorText = items.length > 0 && error ? t(`items.err.${error}`, { max: error === 'tooMany' ? ITEMS_MAX : ITEM_NAME_MAX }) : ''

  return (
    <>
      <BackClose onClose={onClose} />
      <div style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'var(--cs-bg)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ width: '100%', maxWidth: 720, margin: '0 auto', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <div className="cs-header" style={{ background: 'var(--cs-rc-head)', padding: '16px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ color: '#fff', fontSize: 16, fontWeight: 500 }}>{t('items.title')} · {t('items.count', { n: items.length })}</div>
            <button onClick={onClose} aria-label={t('items.done')} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.9)', cursor: 'pointer', display: 'flex', padding: 4 }}>
              <X size={22} />
            </button>
          </div>

          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {canScan && (
              <div style={cardStyle}>
                {/* 兩個隱藏的檔案輸入：相簿（系統相簿選擇）與拍照（直接開後置相機）。拍照吃記憶體，手機可能把網頁回收，所以兩個入口都留 */}
                <input ref={galleryRef} type="file" accept="image/*" onChange={handleScanFile} style={{ display: 'none' }} />
                <input ref={cameraRef} type="file" accept="image/*" capture="environment" onChange={handleScanFile} style={{ display: 'none' }} />
                <div style={{ display: 'flex', gap: 10 }}>
                  {[
                    { key: 'camera', ref: cameraRef, Icon: Camera, label: t('items.scan.camera') },
                    { key: 'gallery', ref: galleryRef, Icon: ImageIcon, label: t('items.scan.gallery') },
                  ].map(({ key, ref, Icon, label }) => (
                    <button
                      key={key}
                      onClick={() => { setScanSource(key); ref.current?.click() }}
                      disabled={scanning}
                      style={{
                        flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '12px 0', borderRadius: 6,
                        border: '1px solid var(--cs-rc-stamp)', background: 'var(--cs-card)', color: 'var(--cs-rc-stamp)', fontSize: 14, fontWeight: 500,
                        cursor: scanning ? 'wait' : 'pointer', opacity: scanning ? 0.7 : 1,
                      }}
                    >
                      {scanning && scanSource === key ? <Loader2 size={16} className="cs-spin" /> : <Icon size={16} />}
                      {scanning && scanSource === key ? t('items.scan.loading') : label}
                    </button>
                  ))}
                </div>
                <div style={{ marginTop: 8, fontSize: 11, color: 'var(--cs-text-sub)' }}>{t('items.scan.hint')}</div>
                {scanError && <div role="alert" style={{ marginTop: 8, fontSize: 12, color: 'var(--cs-danger)' }}>{t(`items.scan.err.${scanError}`)}</div>}
                {scanNotes.map((n, i) => (
                  <div key={i} style={{ marginTop: 6, fontSize: 12, color: 'var(--cs-text-2)' }}>{n}</div>
                ))}
              </div>
            )}
            {items.map((it, index) => (
              <div key={it.id} style={cardStyle}>
                {/* 名稱與金額：寬度夠就並排，窄螢幕自動換行（金額掉到名稱下面），各自帶標題 */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ flex: '2 1 170px', minWidth: 0 }}>
                    <div style={fieldLabel}>{t('items.nameLabel')}<RequiredMark /></div>
                    <input
                      type="text"
                      value={it.name}
                      onChange={e => patchItem(it.id, { name: e.target.value })}
                      placeholder={t('items.namePlaceholder')}
                      maxLength={ITEM_NAME_MAX}
                      aria-required="true"
                      autoFocus={index === items.length - 1 && !it.name && !it.amount}
                      style={inputStyle}
                    />
                  </div>
                  <div style={{ flex: '1 1 130px', minWidth: 0 }}>
                    <div style={fieldLabel}>{t('items.amountPlaceholder')}<RequiredMark /></div>
                    <div style={{ position: 'relative' }}>
                      <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--cs-text-sub)', fontSize: 12 }}>{symbol}</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        value={it.amount}
                        onChange={e => patchItem(it.id, { amount: e.target.value })}
                        aria-label={t('items.amountPlaceholder')}
                        aria-required="true"
                        style={{ ...inputStyle, padding: `10px 8px 10px ${symbolPad}px`, fontWeight: 500, color: 'var(--cs-rc-owe)' }}
                      />
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '12px 0 8px' }}>
                  <span style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{t('items.who')}<RequiredMark /></span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <button
                      onClick={() => patchItem(it.id, { uids: selectable })}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--cs-rc-stamp)', fontWeight: 500, padding: 0 }}
                    >
                      {t('items.selectAll')}
                    </button>
                    <button
                      onClick={() => setItems(prev => prev.filter(x => x.id !== it.id))}
                      aria-label={t('items.remove')}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--cs-text-sub)', padding: 4, display: 'flex' }}
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {members.map(([uid, profile]) => {
                    const disabled = uid === excludedUid
                    const on = !disabled && it.uids.includes(uid)
                    return (
                      <button
                        key={uid}
                        disabled={disabled}
                        onClick={() => toggleUid(it.id, uid)}
                        aria-pressed={on}
                        aria-label={profile.name}
                        title={disabled ? t('items.payerExcluded') : profile.name}
                        style={{
                          border: 'none', background: 'none', padding: 0, cursor: disabled ? 'not-allowed' : 'pointer', borderRadius: '50%',
                          opacity: on ? 1 : disabled ? 0.25 : 0.4, filter: on ? 'none' : 'grayscale(1)',
                          outline: on ? '2px solid var(--cs-rc-stamp)' : '1px solid var(--cs-border)', outlineOffset: 2,
                        }}
                      >
                        <Avatar src={profile.avatar} name={profile.name} size={36} />
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}

            <button
              onClick={() => items.length < ITEMS_MAX && setItems(prev => [...prev, makeItem({ uids: selectable })])}
              disabled={items.length >= ITEMS_MAX}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '12px 0', borderRadius: 6, cursor: 'pointer',
                border: '1px dashed var(--cs-rc-stamp)', background: 'var(--cs-card)', color: 'var(--cs-rc-stamp)', fontSize: 14, fontWeight: 500,
              }}
            >
              <Plus size={16} /> {t('items.add')}
            </button>

            {/* 稅金與服務費 */}
            <div style={cardStyle}>
              <div style={labelStyle}>{t('items.fee')}</div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                  <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--cs-text-sub)', fontSize: 12 }}>{symbol}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={feeAmount}
                    onChange={e => setFeeAmount(e.target.value)}
                    placeholder="0"
                    aria-label={t('items.feeAmount')}
                    style={{ ...inputStyle, padding: `10px 8px 10px ${symbolPad}px` }}
                  />
                </div>
                <div style={{ display: 'flex', border: '1px solid var(--cs-border)', borderRadius: 6, overflow: 'hidden', flexShrink: 0 }}>
                  {[['proportional', 'items.feeProportional'], ['equal', 'items.feeEqual']].map(([key, labelKey], i) => (
                    <button
                      key={key}
                      onClick={() => setFeeMode(key)}
                      style={{
                        padding: '10px 12px', fontSize: 12, border: 'none', cursor: 'pointer',
                        borderLeft: i === 0 ? 'none' : '1px solid var(--cs-border)',
                        background: feeMode === key ? 'var(--cs-soft)' : 'var(--cs-card)',
                        color: feeMode === key ? 'var(--cs-rc-owe)' : 'var(--cs-text-2)', fontWeight: feeMode === key ? 600 : 400,
                      }}
                    >
                      {t(labelKey)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 每人應付 */}
            <div style={cardStyle}>
              <div style={labelStyle}>{t('items.perPerson')}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {members.filter(([uid]) => uid in splits).map(([uid, profile]) => (
                  <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Avatar src={profile.avatar} name={profile.name} size={24} />
                    <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)' }}>{profile.name}</span>
                    <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-rc-owe)' }}>{fmt.money(splits[uid], currency)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 固定在底部的合計與完成 */}
          <div style={{ padding: '12px 16px calc(12px + env(safe-area-inset-bottom))', background: 'var(--cs-card)', borderTop: '0.5px solid var(--cs-border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--cs-text-sub)' }}>
              <span>{t('items.subtotal')}</span><span>{fmt.money(itemsTotal, currency)}</span>
            </div>
            {feeTotal > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--cs-text-sub)', marginTop: 2 }}>
                <span>{t('items.fee')}</span><span>{fmt.money(feeTotal, currency)}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-text)' }}>{t('items.total')}</span>
              <span style={{ fontSize: 20, fontWeight: 600, color: 'var(--cs-rc-owe)' }}>{fmt.money(total, currency)}</span>
            </div>
            {errorText && <div role="alert" style={{ marginTop: 6, fontSize: 12, color: 'var(--cs-danger)' }}>{errorText}</div>}
            <button
              onClick={onClose}
              style={{ width: '100%', marginTop: 10, padding: '14px 0', borderRadius: 6, border: 'none', fontSize: 15, fontWeight: 500, cursor: 'pointer', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)' }}
            >
              {t('items.done')}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

export default ItemsEditorSheet
