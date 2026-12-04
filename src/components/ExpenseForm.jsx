import { useState } from 'react'
import { Check, Camera, ChevronDown, Calculator } from 'lucide-react'
import ShareToLineToggle from './ShareToLineToggle'
import Avatar from './Avatar'
import DateTimeField from './DateTimeField'
import CalculatorSheet from './calculator/CalculatorSheet'
import CollapsibleCard from './CollapsibleCard'
import ItemsEditorSheet from './ItemsEditorSheet'
import ReceiptScanButton from './ReceiptScanButton'
import RequiredMark from './RequiredMark'
import { getCurrency, PINNED_CURRENCIES, CURRENCIES } from '../config/currencies'
import CurrencySelect from './CurrencySelect'
import { useStorageImage } from '../hooks/useStorageImage'
import { useI18n } from '../i18n/I18nProvider'
import { categoryLabel, normalizeCategory } from '../i18n/codes'
import { SPEND_TYPES, spendTypeLabel, normalizeSpendType } from '../utils/spendMethods'
import { makeItem, computeItemSplits, excludeFromItems, nowStr } from '../utils/expenseHelpers'
import { planScanFields } from '../utils/receiptImport'
import { worseBudgetLevel } from '../utils/budget'
import { DEFAULT_CATEGORIES, DEFAULT_INCOME_CATEGORIES, DEFAULT_SPONSOR_CATEGORIES, SPLIT_TYPES, NOTE_MAX_LENGTH } from '../config/expenseForm'

const inputStyle = {
  width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6,
  padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)',
}

const CUSTOM_OPTION = '__custom'

const cardStyle ={ background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }
const labelStyle = { fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }
const chipActiveStyle = { background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontWeight: 500 }
const chipIdleStyle = { background: 'var(--cs-soft)', color: 'var(--cs-text-sub)', fontWeight: 400 }

const Checkbox = ({ checked }) => (
  <div style={{
    width: 18, height: 18, borderRadius: 4, flexShrink: 0,
    border: checked ? 'none' : '1.5px solid var(--cs-line-soft)',
    background: checked ? 'var(--cs-rc-stamp)' : 'transparent',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  }}>
    {checked && <Check size={12} color="#fff" strokeWidth={3} />}
  </div>
)

// 與 kind 有關的字串 key 集中在這裡（用 t(L.xxx) 取字）
const LABELS = {
  expense: {
    titlePlaceholder: 'form.expense.titlePlaceholder',
    payerTitle: 'form.expense.payerTitle',
    payerPlaceholder: 'form.expense.payerPlaceholder',
    multiPayer: 'form.expense.multiPayer',
    multiPayerHint: 'form.expense.multiPayerHint',
    excludeLabel: 'form.expense.excludeLabel',
    subsetHint: 'form.expense.subsetHint',
  },
  income: {
    titlePlaceholder: 'form.income.titlePlaceholder',
    payerTitle: 'form.income.payerTitle',
    payerPlaceholder: 'form.income.payerPlaceholder',
    multiPayer: 'form.income.multiPayer',
    multiPayerHint: 'form.income.multiPayerHint',
    excludeLabel: 'form.income.excludeLabel',
    subsetHint: 'form.income.subsetHint',
  },
  sponsorship: {
    titlePlaceholder: 'form.sponsorship.titlePlaceholder',
    payerTitle: 'form.sponsorship.payerTitle',
    payerPlaceholder: 'form.sponsorship.payerPlaceholder',
    multiPayer: 'form.sponsorship.multiPayer',
    multiPayerHint: 'form.sponsorship.multiPayerHint',
    excludeLabel: 'form.sponsorship.excludeLabel',
    subsetHint: 'form.sponsorship.subsetHint',
  },
}

const PayerSelect = ({ members, value, onChange, placeholder }) => {
  const [open, setOpen] = useState(false)
  const current = members.find(([uid]) => uid === value)?.[1]
  return (
    <div style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(v => !v)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 6, cursor: 'pointer', border: 'none',
          background: 'var(--cs-soft)', outline: '1.5px solid var(--cs-rc-stamp)',
        }}
      >
        <Avatar src={current?.avatar} name={current?.name} size={28} />
        <span style={{ fontSize: 14, color: 'var(--cs-text)', fontWeight: 500, flex: 1, textAlign: 'left' }}>{current?.name || placeholder}</span>
        <ChevronDown size={16} color="var(--cs-rc-stamp)" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
      </button>
      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 10 }} />
          <div style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, zIndex: 11, maxHeight: 240, overflowY: 'auto',
            background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', boxShadow: '0 4px 16px rgba(255,140,66,0.18)', padding: 4,
          }}>
            {members.map(([uid, profile]) => (
              <button
                key={uid}
                onClick={() => { onChange(uid); setOpen(false) }}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 6, cursor: 'pointer', border: 'none',
                  background: value === uid ? 'var(--cs-soft)' : 'transparent',
                }}
              >
                <Avatar src={profile.avatar} name={profile.name} size={28} />
                <span style={{ fontSize: 14, color: 'var(--cs-text)', fontWeight: value === uid ? 500 : 400, flex: 1, textAlign: 'left' }}>{profile.name}</span>
                {value === uid && <Check size={16} color="var(--cs-rc-stamp)" strokeWidth={3} />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

const ExpenseForm = ({
  kind = 'expense',
  scanOverwriteDateCurrency = true, // 拍收據帶入時是否可改日期與幣別（編輯既有支出時為 false）
  // 欄位值
  title, setTitle,
  category, setCategory,
  customCategory, setCustomCategory,
  isEditingCategory, setIsEditingCategory,
  expenseDate, setExpenseDate,
  currency, setCurrency,
  exchangeRate, setExchangeRate,
  rateLoading, rateError, rateManual,
  baseCurrency,
  amount, setAmount,
  paidBy, setPaidBy,
  multiPayer, setMultiPayer,
  payerAmounts, setPayerAmounts,
  payerTotal,
  payerExcluded, setPayerExcluded,
  splitType, setSplitType,
  subsetMembers, setSubsetMembers,
  shares, setShares,
  percentages, setPercentages,
  customAmounts, setCustomAmounts,
  // 逐項分帳（splitType === 'items'，僅支出）：品項與稅服務費；amount 此時由父層算出、唯讀
  items, setItems, feeAmount, setFeeAmount, feeMode, setFeeMode,
  // 群組成員 entries: [[uid, profile], ...]
  members,
  // 衍生值（由父層計算傳入）
  sharesTotal,
  percentageTotal,
  customTotal,
  effectiveUids,
  // 備註
  note, setNote,
  // 收據圖片
  setReceiptFile,
  receiptPreview, setReceiptPreview,
  existingReceiptPath,
  removeExistingReceipt, setRemoveExistingReceipt,
  // LINE 分享（僅 AddExpensePage 傳入）
  shareToLine, setShareToLine,
  showShareOption,
  // 預算提示（computeBudgetStatus 的結果；undefined 時不顯示）；categoryBudgetPreview 是選到有上限的分類時的分類預算狀況（含 category 代碼），有的話合成一句話
  budgetPreview, categoryBudgetPreview,
  // 付款方式（僅支出；spendMethods 為 undefined 時不顯示，例如訪客）
  spendType, setSpendType, spendNote, setSpendNote, spendMethods,
}) => {
  const { t, fmt } = useI18n()
  const [showCalc, setShowCalc] = useState(false)
  const [showItems, setShowItems] = useState(false)
  const [scanNotes, setScanNotes] = useState([]) // 收據辨識完成後的提示，顯示在品項編輯頁
  // 依辨識結果填上方欄位（店名、日期、幣別）；回傳實際填了哪些，給辨識提示用
  const applyScanFields = (detected) => {
    const plan = planScanFields(detected, {
      title, expenseDate, currency, supportedCurrencies: CURRENCIES.map(c => c.code),
      today: nowStr().slice(0, 10), overwriteDateCurrency: scanOverwriteDateCurrency,
      category, categories: DEFAULT_CATEGORIES, customCategory: isEditingCategory,
    })
    if (plan.title !== undefined) setTitle(plan.title)
    if (plan.expenseDate !== undefined) setExpenseDate(plan.expenseDate)
    if (plan.currency !== undefined) setCurrency(plan.currency)
    if (plan.category !== undefined) setCategory(plan.category)
    return Object.keys(plan)
  }
  const isItems = splitType === 'items'
  const L = LABELS[kind]
  const categories = kind === 'sponsorship' ? DEFAULT_SPONSOR_CATEGORIES : kind === 'income' ? DEFAULT_INCOME_CATEGORIES : DEFAULT_CATEGORIES
  const amountNum = parseFloat(amount) || 0
  const existingReceiptUrl = useStorageImage(existingReceiptPath)

  return (
    <>
      {/* 逐項分帳：收據帶入放最上面，先匯入再看其他欄位 */}
      {isItems && (
        <ReceiptScanButton
          wrapStyle={cardStyle}
          items={items} setItems={setItems}
          feeAmount={feeAmount} setFeeAmount={setFeeAmount} setFeeMode={setFeeMode}
          memberUids={members.map(([uid]) => uid).filter(uid => !(payerExcluded && uid === paidBy))}
          currency={currency}
          onScanFields={applyScanFields}
          onImported={(notes) => { setScanNotes(notes); setShowItems(true) }}
          />
      )}

      {/* 日期與時間 */}
      <div style={cardStyle}>
        <DateTimeField value={expenseDate} onChange={setExpenseDate} />
      </div>

      {/* 名稱 / 類別 / 貨幣 / 金額 */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={labelStyle}>{t('form.category')}</div>
            <select
              value={isEditingCategory ? CUSTOM_OPTION : normalizeCategory(category)}
              onChange={e => {
                if (e.target.value === CUSTOM_OPTION) {
                  setIsEditingCategory(true)
                } else {
                  setCategory(e.target.value)
                  setIsEditingCategory(false)
                }
              }}
              style={inputStyle}
            >
              {categories.map(c => <option key={c} value={c}>{categoryLabel(c, t)}</option>)}
              {/* 舊支出的類別還是已移除的「其他」時，編輯時仍要顯示得出來 */}
              {kind === 'expense' && !isEditingCategory && normalizeCategory(category) === 'other' && <option value="other">{categoryLabel('other', t)}</option>}
              <option value={CUSTOM_OPTION}>{t('form.custom')}</option>
            </select>
          </div>
          <div style={{ flex: 2, minWidth: 0 }}>
            <div style={labelStyle}>{t('form.itemName')}<RequiredMark /></div>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              aria-required="true"
              placeholder={t(L.titlePlaceholder)}
              maxLength={20}
              style={inputStyle}
            />
          </div>
        </div>
        {isEditingCategory && (
          <input
            type="text"
            value={customCategory}
            onChange={e => { setCustomCategory(e.target.value); setCategory(e.target.value) }}
            placeholder={t('form.customCategoryPlaceholder')}
            maxLength={10}
            autoFocus
            style={{ ...inputStyle, border: '0.5px solid var(--cs-rc-stamp)', marginTop: 10 }}
          />
        )}

        <div style={{ marginTop: 12 }}>
          <div style={labelStyle}>{isItems ? t('items.currencyLabel') : <>{t('form.amount')}<RequiredMark /></>}</div>
          <div style={{ display: 'flex', gap: 10 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <CurrencySelect value={currency} onChange={setCurrency} compact pinned={[baseCurrency, ...PINNED_CURRENCIES]} style={{ ...inputStyle, height: '100%', padding: '10px 8px', gap: 4 }} />
            </div>
            {isItems && <div style={{ flex: 2, minWidth: 0 }} />}
            {!isItems && <div style={{ flex: 2, minWidth: 0, position: 'relative' }}>
              <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--cs-text-sub)', fontSize: 13 }}>
                {getCurrency(currency).symbol}
              </span>
              <input
                type="number"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                aria-required="true"
                placeholder="0"
                style={{ ...inputStyle, padding: '10px 40px 10px 44px', fontSize: 20, fontWeight: 500, color: 'var(--cs-rc-owe)' }}
              />
              <button
                type="button"
                onClick={() => setShowCalc(true)}
                aria-label={t('form.calculator')}
                style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', padding: 4, cursor: 'pointer', display: 'flex' }}
              >
                <Calculator size={20} color="var(--cs-rc-stamp)" />
              </button>
            </div>}
          </div>
          {showCalc && (
            <CalculatorSheet
              initial={amount}
              currency={currency}
              onConfirm={v => { setAmount(v); setShowCalc(false) }}
              onClose={() => setShowCalc(false)}
            />
          )}
          {currency !== baseCurrency && amount && exchangeRate && (
            <div style={{ textAlign: 'right', fontSize: 12, color: 'var(--cs-text-sub)', marginTop: 6 }}>
              ≈ {fmt.money(amountNum * exchangeRate, baseCurrency)} {baseCurrency}
            </div>
          )}
          {budgetPreview && (
            <div style={{ textAlign: 'right', fontSize: 12, marginTop: 6, color: { ok: 'var(--cs-text-sub)', warn: 'var(--cs-warn)', over: 'var(--cs-danger)' }[categoryBudgetPreview ? worseBudgetLevel(budgetPreview.level, categoryBudgetPreview.level) : budgetPreview.level] }}>
              {categoryBudgetPreview
                // 一句話：「總預算將用 38%，餐飲預算將用 62%」；任一個超支就改說「將超支 $X」
                ? [
                    budgetPreview.remaining < 0
                      ? t('form.budgetTotalOver', { amount: fmt.money(-budgetPreview.remaining, baseCurrency) })
                      : t('form.budgetTotalUse', { percent: Math.max(0, Math.floor(budgetPreview.ratio * 100)) }),
                    categoryBudgetPreview.remaining < 0
                      ? t('form.budgetCatOver', { category: categoryLabel(categoryBudgetPreview.category, t), amount: fmt.money(-categoryBudgetPreview.remaining, baseCurrency) })
                      : t('form.budgetCatUse', { category: categoryLabel(categoryBudgetPreview.category, t), percent: Math.max(0, Math.floor(categoryBudgetPreview.ratio * 100)) }),
                  ].join(t('form.budgetJoin'))
                : budgetPreview.remaining < 0
                  ? t('form.budgetOver', { amount: fmt.money(-budgetPreview.remaining, baseCurrency) })
                  : kind === 'income'
                    ? t('form.budgetRefund', { amount: fmt.money(currency === baseCurrency ? amountNum : amountNum * exchangeRate, baseCurrency) })
                    : t('form.budgetUse', { percent: Math.max(0, Math.floor(budgetPreview.ratio * 100)) })}
            </div>
          )}

          {kind === 'expense' && spendMethods && (
            <div style={{ marginTop: 12, display: 'flex', gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={labelStyle}>{t('form.spendMethod')}</div>
                <select value={spendType} onChange={e => { setSpendType(e.target.value); setSpendNote('') }} style={inputStyle}>
                  {SPEND_TYPES.map(c => <option key={c} value={c}>{spendTypeLabel(c, t)}</option>)}
                </select>
              </div>
              <div style={{ flex: 2, minWidth: 0 }}>
                <div style={labelStyle}>{t('form.spendNote')}</div>
                {(() => {
                  const items = spendMethods.filter(m => normalizeSpendType(m.type) === spendType)
                  // 編輯舊帳時，那個項目可能已從清單刪除，仍要能顯示原值
                  const orphan = spendNote && !items.some(m => m.name === spendNote)
                  return (
                    <select value={spendNote} onChange={e => setSpendNote(e.target.value)} disabled={items.length === 0 && !orphan} style={inputStyle}>
                      <option value="">{t('form.spendNoteNone')}</option>
                      {items.map(m => <option key={m.id} value={m.name}>{m.name}</option>)}
                      {orphan && <option value={spendNote}>{spendNote}</option>}
                    </select>
                  )
                })()}
              </div>
            </div>
          )}
        </div>

        {kind === 'sponsorship' && (
          <div style={{ marginTop: 10, fontSize: 11, color: 'var(--cs-text-mute)' }}>{t('form.sponsorship.note')}</div>
        )}

        {currency !== baseCurrency && (
          <div style={{ marginTop: 10, padding: 10, borderRadius: 6, background: 'var(--cs-bg)', border: '0.5px solid var(--cs-border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{t('form.rate', { currency })}<RequiredMark /></span>
              {rateLoading ? (
                <span style={{ fontSize: 12, color: 'var(--cs-text-mute)' }}>{t('form.rateLoading')}</span>
              ) : (
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={exchangeRate ?? ''}
                  onChange={e => setExchangeRate(parseFloat(e.target.value) || null)}
                  placeholder={t('form.rateEnter')}
                  style={{ width: 100, border: `0.5px solid ${rateError ? 'var(--cs-danger)' : 'var(--cs-rc-stamp)'}`, borderRadius: 6, padding: '6px 8px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-card)' }}
                />
              )}
              <span style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{baseCurrency}</span>
            </div>
            {!rateLoading && (
              <div style={{ marginTop: 6, fontSize: 11, color: rateError ? 'var(--cs-danger)' : 'var(--cs-text-mute)' }}>
                {rateError
                  ? t('form.rateError')
                  : rateManual
                    ? t('form.rateManual')
                    : t('form.rateAuto')}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 逐項分帳：合計、每人小計與編輯按鈕；品項在全螢幕編輯頁處理 */}
      {isItems && (() => {
        const effective = excludeFromItems(items, payerExcluded ? paidBy : undefined)
        const { splits } = computeItemSplits({ items: effective, fee: { amount: feeAmount, mode: feeMode }, memberOrder: members.map(([uid]) => uid) })
        return (
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
              <div style={{ ...labelStyle, marginBottom: 0 }}>{t('items.title')}<RequiredMark />{items.length > 0 && ` · ${t('items.count', { n: items.length })}`}</div>
              <div style={{ fontSize: 22, fontWeight: 600, color: 'var(--cs-rc-owe)' }}>{fmt.money(amountNum, currency)}</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {items.length === 0 && <div style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{t('items.summaryHint')}</div>}
              {members.filter(([uid]) => uid in splits).map(([uid, profile]) => (
                <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Avatar src={profile.avatar} name={profile.name} size={24} />
                  <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)' }}>{profile.name}</span>
                  <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-rc-owe)' }}>{fmt.money(splits[uid], currency)}</span>
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  // 第一次進來先給一個空白品項（預設全員分攤，排除不分攤的付款人）
                  if (items.length === 0) setItems([makeItem({ uids: members.map(([uid]) => uid).filter(uid => !(payerExcluded && uid === paidBy)) })])
                  setShowItems(true)
                }}
                style={{
                  marginTop: 4, padding: '11px 0', borderRadius: 6, border: '1px solid var(--cs-rc-stamp)', background: 'var(--cs-soft)',
                  color: 'var(--cs-rc-owe)', fontSize: 14, fontWeight: 500, cursor: 'pointer',
                }}
              >
                {items.length === 0 ? t('items.start') : t('items.edit', { n: items.length })}
              </button>
              {showItems && (
                <ItemsEditorSheet
                  items={items} setItems={setItems}
                  feeAmount={feeAmount} setFeeAmount={setFeeAmount}
                  feeMode={feeMode} setFeeMode={setFeeMode}
                  members={members}
                  excludedUid={payerExcluded ? paidBy : undefined}
                  currency={currency}
                  notes={scanNotes}
                  onClose={() => { setShowItems(false); setScanNotes([]) }}
                />
              )}
            </div>
          </div>
        )
      })()}

      {/* 誰付錢 */}
      <div style={cardStyle}>
        <div style={{ ...labelStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{t(L.payerTitle)}</span>
          <button
            onClick={() => { setMultiPayer(v => !v); setPayerExcluded(false) }}
            style={{
              padding: '3px 10px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12,
              ...(multiPayer ? chipActiveStyle : chipIdleStyle),
            }}
          >
            {t(L.multiPayer)}
          </button>
        </div>
        {multiPayer ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 11, color: 'var(--cs-text-sub)', marginBottom: 2 }}>{t(L.multiPayerHint)}</div>
            {members.map(([uid, profile]) => (
              <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Avatar src={profile.avatar} name={profile.name} size={24} />
                <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)' }}>{profile.name}</span>
                <div style={{ position: 'relative', width: 110 }}>
                  <span style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--cs-text-sub)', fontSize: 12 }}>
                    {getCurrency(currency).symbol}
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={payerAmounts[uid] ?? ''}
                    onChange={e => setPayerAmounts(prev => ({ ...prev, [uid]: e.target.value }))}
                    placeholder="0"
                    style={{ width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '7px 8px 7px 34px', fontSize: 13, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }}
                  />
                </div>
              </div>
            ))}
            <div style={{ textAlign: 'right', fontSize: 12, fontWeight: 500, color: Math.abs(payerTotal - amountNum) < 0.01 ? 'var(--cs-rc-get)' : 'var(--cs-rc-owe)' }}>
              {t('form.paidSum', { symbol: getCurrency(currency).symbol, paid: fmt.amount(payerTotal, currency), total: amount ? fmt.amount(amountNum, currency) : 0 })}
            </div>
          </div>
        ) : (
          <>
            <PayerSelect members={members} value={paidBy} onChange={setPaidBy} placeholder={t(L.payerPlaceholder)} />
            <button
              onClick={() => setPayerExcluded(v => !v)}
              style={{
                marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 6, border: 'none', cursor: 'pointer', width: '100%',
                background: payerExcluded ? 'var(--cs-soft)' : 'var(--cs-bg)',
                outline: payerExcluded ? '1.5px solid var(--cs-rc-stamp)' : '0.5px solid var(--cs-border)',
              }}
            >
              <Checkbox checked={payerExcluded} />
              <span style={{ fontSize: 13, color: payerExcluded ? 'var(--cs-rc-owe)' : 'var(--cs-text-sub)', fontWeight: payerExcluded ? 500 : 400 }}>
                {t(L.excludeLabel)}
              </span>
            </button>
          </>
        )}
      </div>

      {/* 分帳方式（逐項模式由頂部的切換決定，不顯示） */}
      {!isItems && <div style={cardStyle}>
        <div style={labelStyle}>{t('form.splitMethod')}</div>
        <select value={splitType} onChange={e => setSplitType(e.target.value)} style={{ ...inputStyle, marginBottom: 12 }}>
          {SPLIT_TYPES.filter(type => type.key !== 'items').map(type => <option key={type.key} value={type.key}>{t(type.labelKey)}</option>)}
        </select>

        {/* 均分預覽 */}
        {splitType === 'equal' && amount && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {members
              .filter(([uid]) => !payerExcluded || uid !== paidBy)
              .map(([uid, profile]) => (
                <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Avatar src={profile.avatar} name={profile.name} size={24} />
                  <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)' }}>{profile.name}</span>
                  <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-rc-owe)' }}>
                    {fmt.money(effectiveUids.length > 0 ? amountNum / effectiveUids.length : 0, currency)}
                  </span>
                </div>
              ))}
          </div>
        )}

        {/* 部分人分攤 */}
        {splitType === 'subset' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11, color: 'var(--cs-text-sub)', marginBottom: 2 }}>{t(L.subsetHint)}</div>
            {members.map(([uid, profile]) => {
              const excluded = payerExcluded && uid === paidBy
              const checked = !excluded && subsetMembers[uid]
              return (
                <button
                  key={uid}
                  onClick={() => !excluded && setSubsetMembers(prev => ({ ...prev, [uid]: !prev[uid] }))}
                  disabled={excluded}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderRadius: 6, border: 'none',
                    cursor: excluded ? 'default' : 'pointer', transition: 'all 0.15s',
                    background: excluded ? 'var(--cs-track)' : checked ? 'var(--cs-soft)' : 'var(--cs-bg)',
                    outline: checked ? '1.5px solid var(--cs-rc-stamp)' : '0.5px solid var(--cs-border)',
                    opacity: excluded ? 0.4 : 1,
                  }}
                >
                  <Checkbox checked={checked} />
                  <Avatar src={profile.avatar} name={profile.name} size={24} />
                  <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)', textAlign: 'left' }}>{profile.name}</span>
                  {amount && checked && effectiveUids.length > 0 && (
                    <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-rc-owe)' }}>
                      {fmt.money(amountNum / effectiveUids.length, currency)}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        )}

        {/* 依份數 */}
        {splitType === 'shares' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 11, color: 'var(--cs-text-sub)', marginBottom: 2 }}>{t('form.sharesHint')}</div>
            {members
              .filter(([uid]) => !payerExcluded || uid !== paidBy)
              .map(([uid, profile]) => {
                const s = parseFloat(shares[uid]) || 0
                return (
                  <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Avatar src={profile.avatar} name={profile.name} size={24} />
                    <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)' }}>{profile.name}</span>
                    <input
                      type="number"
                      min="0"
                      value={shares[uid]}
                      onChange={e => setShares(prev => ({ ...prev, [uid]: e.target.value }))}
                      placeholder="0"
                      style={{ width: 70, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '7px 8px', fontSize: 13, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)', textAlign: 'center' }}
                    />
                    <span style={{ fontSize: 11, color: 'var(--cs-text-sub)', width: 16 }}>{t('form.shareUnit')}</span>
                    <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--cs-rc-owe)', width: 64, textAlign: 'right', visibility: amount ? 'visible' : 'hidden' }}>
                      {fmt.money(sharesTotal > 0 ? s / sharesTotal * amountNum : 0, currency)}
                    </span>
                  </div>
                )
              })}
            <div style={{ textAlign: 'right', fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)' }}>
              {t('form.sharesTotal', { n: sharesTotal })}
            </div>
          </div>
        )}

        {/* 依比例 */}
        {splitType === 'percentage' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {members
              .filter(([uid]) => !payerExcluded || uid !== paidBy)
              .map(([uid, profile]) => (
                <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Avatar src={profile.avatar} name={profile.name} size={24} />
                  <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)' }}>{profile.name}</span>
                  <div style={{ position: 'relative', width: 90 }}>
                    <input
                      type="number"
                      value={percentages[uid]}
                      onChange={e => setPercentages(prev => ({ ...prev, [uid]: e.target.value }))}
                      placeholder="0"
                      style={{ width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '7px 24px 7px 8px', fontSize: 13, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }}
                    />
                    <span style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--cs-text-sub)', fontSize: 12 }}>%</span>
                  </div>
                  {amount && percentages[uid] && (
                    <span style={{ fontSize: 12, color: 'var(--cs-rc-owe)', width: 60, textAlign: 'right' }}>
                      {fmt.money((parseFloat(percentages[uid]) || 0) / 100 * amountNum, currency)}
                    </span>
                  )}
                </div>
              ))}
            <div style={{ textAlign: 'right', fontSize: 12, fontWeight: 500, color: Math.abs(percentageTotal - 100) < 0.01 ? 'var(--cs-rc-get)' : 'var(--cs-rc-owe)' }}>
              {t('form.allocatedPercent', { p: percentageTotal.toFixed(0) })}
            </div>
          </div>
        )}

        {/* 自訂金額 */}
        {splitType === 'custom' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {members
              .filter(([uid]) => !payerExcluded || uid !== paidBy)
              .map(([uid, profile]) => (
                <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Avatar src={profile.avatar} name={profile.name} size={24} />
                  <span style={{ flex: 1, fontSize: 13, color: 'var(--cs-text)' }}>{profile.name}</span>
                  <div style={{ position: 'relative', width: 110 }}>
                    <span style={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: 'var(--cs-text-sub)', fontSize: 12 }}>
                      {getCurrency(currency).symbol}
                    </span>
                    <input
                      type="number"
                      value={customAmounts[uid]}
                      onChange={e => setCustomAmounts(prev => ({ ...prev, [uid]: e.target.value }))}
                      placeholder="0"
                      style={{ width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '7px 8px 7px 34px', fontSize: 13, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)' }}
                    />
                  </div>
                </div>
              ))}
            <div style={{ textAlign: 'right', fontSize: 12, fontWeight: 500, color: Math.abs(customTotal - amountNum) < 0.01 ? 'var(--cs-rc-get)' : 'var(--cs-rc-owe)' }}>
              {t('form.allocatedSum', { symbol: getCurrency(currency).symbol, a: fmt.amount(customTotal, currency), b: amount ? fmt.amount(amountNum, currency) : 0 })}
              {amountNum > 0 && Math.abs(amountNum - customTotal) >= 0.01 && (
                // 還差多少或超出多少，免得另外開計算機；最多顯示到小數兩位
                ` · ${t(customTotal < amountNum ? 'form.remaining' : 'form.overAllocated', { symbol: getCurrency(currency).symbol, n: fmt.amount(Math.abs(amountNum - customTotal), currency) })}`
              )}
            </div>
          </div>
        )}
      </div>}

      {/* LINE 分享 — 僅在 LINE app 內顯示 */}
      {showShareOption && <ShareToLineToggle checked={shareToLine} onChange={setShareToLine} />}

      {/* 備註 */}
      <CollapsibleCard label={t('form.noteLabel')} hasContent={!!note.trim()}>
        <input
          type="text"
          value={note}
          onChange={e => setNote(e.target.value)}
          placeholder={t('form.notePlaceholder')}
          maxLength={NOTE_MAX_LENGTH}
          style={inputStyle}
        />
        <div style={{ textAlign: 'right', fontSize: 11, color: 'var(--cs-text-mute)', marginTop: 4 }}>{note.length}/{NOTE_MAX_LENGTH}</div>
      </CollapsibleCard>

      {/* 收據上傳 */}
      {setReceiptFile && (
        <CollapsibleCard label={t('form.receiptLabel')} hasContent={!!(receiptPreview || (existingReceiptPath && !removeExistingReceipt))}>

          {/* 已有圖片（既有 URL 或本次選擇的預覽） */}
          {(receiptPreview || (existingReceiptPath && !removeExistingReceipt)) ? (
            <div style={{ position: 'relative', display: 'inline-block', width: '100%' }}>
              <img
                src={receiptPreview || existingReceiptUrl}
                alt={t('form.receiptAlt')}
                style={{ width: '100%', maxHeight: 220, objectFit: 'contain', borderRadius: 6, background: 'var(--cs-track)', display: 'block' }}
              />
              <button
                onClick={() => {
                  setReceiptFile(null)
                  setReceiptPreview(null)
                  if (setRemoveExistingReceipt) setRemoveExistingReceipt(true)
                }}
                style={{
                  position: 'absolute', top: 8, right: 8,
                  background: 'rgba(0,0,0,0.5)', border: 'none', borderRadius: '50%',
                  width: 28, height: 28, cursor: 'pointer', color: '#fff', fontSize: 16,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >×</button>
            </div>
          ) : (
            <label style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              gap: 6, padding: '20px 0', borderRadius: 6, cursor: 'pointer',
              border: '1.5px dashed var(--cs-border)', background: 'var(--cs-bg)', color: 'var(--cs-text-sub)',
            }}>
              <Camera size={28} color="var(--cs-text-sub)" />
              <span style={{ fontSize: 13 }}>{t('form.receiptUpload')}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  setReceiptFile(file)
                  const reader = new FileReader()
                  reader.onload = ev => setReceiptPreview(ev.target.result)
                  reader.readAsDataURL(file)
                }}
              />
            </label>
          )}
        </CollapsibleCard>
      )}
    </>
  )
}

export default ExpenseForm
