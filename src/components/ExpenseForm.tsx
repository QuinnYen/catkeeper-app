import { useState, type Dispatch, type SetStateAction } from 'react'
import { Camera, Calculator } from 'lucide-react'
import ShareToLineToggle from './ShareToLineToggle'
import Avatar from './Avatar'
import DateTimeField from './DateTimeField'
import CalculatorSheet from './calculator/CalculatorSheet'
import CollapsibleCard from './CollapsibleCard'
import ItemsEditorSheet from './ItemsEditorSheet'
import ReceiptScanButton from './ReceiptScanButton'
import PayerSplitFields, { type MemberEntry } from './PayerSplitFields'
import { inputStyle, cardStyle, labelStyle } from './formStyles'
import RequiredMark from './RequiredMark'
import { getCurrency, PINNED_CURRENCIES, CURRENCIES } from '../config/currencies'
import CurrencySelect from './CurrencySelect'
import { useStorageImage } from '../hooks/useStorageImage'
import { useI18n } from '../i18n/I18nProvider'
import useOnlineStatus from '../hooks/useOnlineStatus'
import { categoryLabel, normalizeCategory } from '../i18n/codes'
import { SPEND_TYPES, spendTypeLabel, normalizeSpendType } from '../utils/spendMethods'
import { makeItem, computeItemSplits, excludeFromItems, nowStr, type FormItem, type FeeInput } from '../utils/expenseHelpers'
import { planScanFields, type Receipt } from '../utils/receiptImport'
import { worseBudgetLevel, categoryBudgetPreview as computeCategoryBudgetPreview, type BudgetStatus } from '../utils/budget'
import type { SpendMethod } from '../hooks/useSpendMethods'
import type { SplitType, Uid } from '../types/group'
import { DEFAULT_CATEGORIES, DEFAULT_INCOME_CATEGORIES, DEFAULT_SPONSOR_CATEGORIES, NOTE_MAX_LENGTH } from '../config/expenseForm'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'

const CUSTOM_OPTION = '__custom'

// 與 kind 有關的字串 key（用 t(L.xxx) 取字）；付款人與分帳卡片的字串在 PayerSplitFields.tsx
const LABELS: Record<'expense' | 'income' | 'sponsorship', { titlePlaceholder: string }> = {
  expense: { titlePlaceholder: 'form.expense.titlePlaceholder' },
  income: { titlePlaceholder: 'form.income.titlePlaceholder' },
  sponsorship: { titlePlaceholder: 'form.sponsorship.titlePlaceholder' },
}

interface ExpenseFormProps {
  kind?: 'expense' | 'income' | 'sponsorship'
  /** 拍收據帶入時是否可改日期與幣別（編輯既有支出時為 false） */
  scanOverwriteDateCurrency?: boolean
  title: string
  setTitle: (v: string) => void
  category: string
  setCategory: (v: string) => void
  customCategory: string
  setCustomCategory: (v: string) => void
  isEditingCategory: boolean
  setIsEditingCategory: (v: boolean) => void
  expenseDate: string
  setExpenseDate: (v: string) => void
  currency: string
  setCurrency: (v: string) => void
  exchangeRate: number | null
  setExchangeRate: (v: number | null) => void
  rateLoading: boolean
  rateError: boolean
  rateStale?: boolean
  rateFetchedAt?: number | null
  rateExpired?: boolean
  rateManual: boolean
  baseCurrency: string
  amount: string
  setAmount: (v: string) => void
  paidBy: Uid
  setPaidBy: (uid: Uid) => void
  multiPayer: boolean
  setMultiPayer: Dispatch<SetStateAction<boolean>>
  payerAmounts: Record<Uid, string>
  setPayerAmounts: Dispatch<SetStateAction<Record<Uid, string>>>
  payerTotal: number
  payerExcluded: boolean
  setPayerExcluded: Dispatch<SetStateAction<boolean>>
  splitType: SplitType
  setSplitType: (type: SplitType) => void
  subsetMembers: Record<Uid, boolean>
  setSubsetMembers: Dispatch<SetStateAction<Record<Uid, boolean>>>
  shares: Record<Uid, string>
  setShares: Dispatch<SetStateAction<Record<Uid, string>>>
  percentages: Record<Uid, string>
  setPercentages: Dispatch<SetStateAction<Record<Uid, string>>>
  customAmounts: Record<Uid, string>
  setCustomAmounts: Dispatch<SetStateAction<Record<Uid, string>>>
  /** 逐項分帳（splitType === 'items'，僅支出）：品項與稅服務費；amount 此時由父層算出、唯讀 */
  items: FormItem[]
  setItems: Dispatch<SetStateAction<FormItem[]>>
  feeAmount: string
  setFeeAmount: (v: string) => void
  feeMode: NonNullable<FeeInput['mode']>
  setFeeMode: (mode: NonNullable<FeeInput['mode']>) => void
  /** 群組成員 entries: [[uid, profile], ...] */
  members: MemberEntry[]
  sharesTotal: number
  percentageTotal: number
  customTotal: number
  effectiveUids: Uid[]
  note: string
  setNote: (v: string) => void
  receiptFile?: File | null
  setReceiptFile?: (file: File | null) => void
  receiptPreview?: string | null
  setReceiptPreview: (v: string | null) => void
  existingReceiptPath?: string | null
  removeExistingReceipt?: boolean
  setRemoveExistingReceipt?: (v: boolean) => void
  /** LINE 分享（僅 AddExpensePage 傳入） */
  shareToLine?: boolean
  setShareToLine?: Dispatch<SetStateAction<boolean>>
  showShareOption?: boolean
  /** 預算提示（computeBudgetStatus 的結果；undefined 時不顯示） */
  budgetPreview?: BudgetStatus | null
  /** 選到有上限的分類時的分類預算狀況（含 category 代碼），有的話合成一句話 */
  categoryBudgetPreview?: ReturnType<typeof computeCategoryBudgetPreview>
  /** 付款方式（僅支出；spendMethods 為 undefined 時不顯示，例如訪客） */
  spendType: string
  setSpendType: (v: string) => void
  spendNote: string
  setSpendNote: (v: string) => void
  spendMethods?: SpendMethod[]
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
  rateLoading, rateError, rateManual, rateStale, rateFetchedAt, rateExpired,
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
}: ExpenseFormProps) => {
  const { t, fmt } = useI18n()
  const online = useOnlineStatus()
  const [showCalc, setShowCalc] = useState(false)
  const [showItems, setShowItems] = useState(false)
  const [scanNotes, setScanNotes] = useState<string[]>([]) // 收據辨識完成後的提示，顯示在品項編輯頁
  // 依辨識結果填上方欄位（店名、日期、幣別）；回傳實際填了哪些，給辨識提示用
  const applyScanFields = (detected: Pick<Receipt, 'merchant' | 'date' | 'currency' | 'category'>) => {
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
      <Card className="block flex-row gap-0 py-0" style={{ padding: 14 }}>
        <DateTimeField value={expenseDate} onChange={setExpenseDate} />
      </Card>

      {/* 名稱 / 類別 / 貨幣 / 金額 */}
      <Card className="block flex-row gap-0 py-0" style={{ padding: 14 }}>
        <div style={{ display: 'flex', gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={labelStyle}>{t('form.category')}</div>
            <NativeSelect
              value={isEditingCategory ? CUSTOM_OPTION : normalizeCategory(category)}
              onChange={e => {
                if (e.target.value === CUSTOM_OPTION) {
                  setIsEditingCategory(true)
                } else {
                  setCategory(e.target.value)
                  setIsEditingCategory(false)
                }
              }}
            >
              {categories.map(c => <option key={c} value={c}>{categoryLabel(c, t)}</option>)}
              {/* 舊支出的類別還是已移除的「其他」時，編輯時仍要顯示得出來 */}
              {kind === 'expense' && !isEditingCategory && normalizeCategory(category) === 'other' && <option value="other">{categoryLabel('other', t)}</option>}
              <option value={CUSTOM_OPTION}>{t('form.custom')}</option>
            </NativeSelect>
          </div>
          <div style={{ flex: 2, minWidth: 0 }}>
            <div style={labelStyle}>{t('form.itemName')}<RequiredMark /></div>
            <Input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              aria-required="true"
              placeholder={t(L.titlePlaceholder)}
              maxLength={20}
            />
          </div>
        </div>
        {isEditingCategory && (
          <Input style={{ borderColor: 'var(--cs-rc-stamp)', marginTop: 10 }}
            type="text"
            value={customCategory}
            onChange={e => { setCustomCategory(e.target.value); setCategory(e.target.value) }}
            placeholder={t('form.customCategoryPlaceholder')}
            maxLength={10}
            autoFocus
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
              <Input style={{ paddingLeft: 44, paddingRight: 40, fontSize: 20, fontWeight: 500, color: 'var(--cs-rc-owe)' }}
                type="number"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                aria-required="true"
                placeholder="0"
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
                    ? t('form.budgetRefund', { amount: fmt.money(currency === baseCurrency ? amountNum : amountNum * (exchangeRate ?? 0), baseCurrency) })
                    : t('form.budgetUse', { percent: Math.max(0, Math.floor(budgetPreview.ratio * 100)) })}
            </div>
          )}

          {kind === 'expense' && spendMethods && (
            <div style={{ marginTop: 12, display: 'flex', gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={labelStyle}>{t('form.spendMethod')}</div>
                <NativeSelect value={spendType} onChange={e => { setSpendType(e.target.value); setSpendNote('') }}>
                  {SPEND_TYPES.map(c => <option key={c} value={c}>{spendTypeLabel(c, t)}</option>)}
                </NativeSelect>
              </div>
              <div style={{ flex: 2, minWidth: 0 }}>
                <div style={labelStyle}>{t('form.spendNote')}</div>
                {(() => {
                  const items = spendMethods.filter(m => normalizeSpendType(m.type as string | undefined) === spendType)
                  // 編輯舊帳時，那個項目可能已從清單刪除，仍要能顯示原值
                  const orphan = spendNote && !items.some(m => m.name === spendNote)
                  return (
                    <NativeSelect value={spendNote} onChange={e => setSpendNote(e.target.value)} disabled={items.length === 0 && !orphan}>
                      <option value="">{t('form.spendNoteNone')}</option>
                      {items.map(m => <option key={m.id} value={m.name}>{m.name}</option>)}
                      {orphan && <option value={spendNote}>{spendNote}</option>}
                    </NativeSelect>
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
                <Input style={{ width: 100, borderColor: (rateError ? 'var(--cs-danger)' : 'var(--cs-rc-stamp)'), padding: '6px 8px', height: 'auto' }}
                  type="number"
                  step="any"
                  min="0"
                  value={exchangeRate ?? ''}
                  onChange={e => setExchangeRate(parseFloat(e.target.value) || null)}
                  placeholder={t('form.rateEnter')}
                />
              )}
              <span style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{baseCurrency}</span>
            </div>
            {!rateLoading && (
              <div style={{ marginTop: 6, fontSize: 11, color: rateError || rateExpired ? 'var(--cs-danger)' : 'var(--cs-text-mute)' }}>
                {rateError
                  ? t(online ? 'form.rateError' : 'form.rateOffline')
                  : rateManual
                    ? t('form.rateManual')
                    : rateStale && rateFetchedAt
                      ? t(rateExpired ? 'form.rateExpired' : 'form.rateStale', { time: fmt.dateTime(rateFetchedAt) })
                      : t('form.rateAuto')}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* 逐項分帳：合計、每人小計與編輯按鈕；品項在全螢幕編輯頁處理 */}
      {isItems && (() => {
        const effective = excludeFromItems(items, payerExcluded ? paidBy : undefined)
        const { splits } = computeItemSplits({ items: effective, fee: { amount: feeAmount, mode: feeMode }, memberOrder: members.map(([uid]) => uid) })
        return (
          <Card className="block flex-row gap-0 py-0" style={{ padding: 14 }}>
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
          </Card>
        )
      })()}

      <PayerSplitFields
        kind={kind}
        members={members}
        currency={currency}
        amount={amount}
        paidBy={paidBy} setPaidBy={setPaidBy}
        multiPayer={multiPayer} setMultiPayer={setMultiPayer}
        payerAmounts={payerAmounts} setPayerAmounts={setPayerAmounts}
        payerTotal={payerTotal}
        payerExcluded={payerExcluded} setPayerExcluded={setPayerExcluded}
        splitType={splitType} setSplitType={setSplitType}
        subsetMembers={subsetMembers} setSubsetMembers={setSubsetMembers}
        shares={shares} setShares={setShares}
        percentages={percentages} setPercentages={setPercentages}
        customAmounts={customAmounts} setCustomAmounts={setCustomAmounts}
        sharesTotal={sharesTotal} percentageTotal={percentageTotal} customTotal={customTotal}
        effectiveUids={effectiveUids}
        hideSplit={isItems}
      />

      {/* LINE 分享 — 僅在 LINE app 內顯示 */}
      {showShareOption && <ShareToLineToggle checked={shareToLine!} onChange={setShareToLine!} />}

      {/* 備註 */}
      <CollapsibleCard label={t('form.noteLabel')} hasContent={!!note.trim()}>
        <Input
          type="text"
          value={note}
          onChange={e => setNote(e.target.value)}
          placeholder={t('form.notePlaceholder')}
          maxLength={NOTE_MAX_LENGTH}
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
                src={receiptPreview || existingReceiptUrl || undefined}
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
              gap: 6, padding: '20px 0', borderRadius: 6, cursor: online ? 'pointer' : 'not-allowed', opacity: online ? 1 : 0.6,
              border: '1.5px dashed var(--cs-border)', background: 'var(--cs-bg)', color: 'var(--cs-text-sub)',
            }}>
              <Camera size={28} color="var(--cs-text-sub)" />
              <span style={{ fontSize: 13 }}>{online ? t('form.receiptUpload') : t('offline.needNetwork')}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                disabled={!online}
                style={{ display: 'none' }}
                onChange={e => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  setReceiptFile(file)
                  const reader = new FileReader()
                  reader.onload = ev => setReceiptPreview(ev.target!.result as string)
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
