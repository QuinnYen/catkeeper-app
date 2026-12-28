// /group/:id/expense/:expenseId/edit — 編輯或刪除單筆支出，並重新計算群組餘額與統計。
import { useState, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { doc, getDoc, updateDoc, deleteDoc, deleteField, Timestamp } from 'firebase/firestore'
import { ref, uploadBytes } from 'firebase/storage'
import { Trash2 } from 'lucide-react'
import { db, storage } from '../config/firebase'
import { useApp } from '../context/AppContext'
import GroupTabBar from '../components/GroupTabBar'
import SplitModeToggle from '../components/SplitModeToggle'
import ExpenseForm from '../components/ExpenseForm'
import RecurringTag from '../components/group/RecurringTag'
import { isRecurringEntry } from '../utils/groupRecurring'
import { DEFAULT_CATEGORIES, EDIT_EXPENSE_CATEGORIES, EDIT_INCOME_CATEGORIES } from '../config/expenseForm'
import useExchangeRate from '../hooks/useExchangeRate'
import { toLocalDateTimeStr, scrollFocusedIntoView, computeSplits, computeItemSplits, validateItems, excludeFromItems, itemsForSave, feeForSave, itemsToForm, applyExchangeRate, buildPayments, primaryPayer, buildHomeRef, savedHomeRate } from '../utils/expenseHelpers'
import { fetchExchangeRate } from '../config/currencies'
import { deleteFileByPath } from '../utils/storageCleanup'
import { recomputeGroupAggregates } from '../utils/groupAggregates'
import { commitPendingEntryChange } from '../utils/groupEntryWrites'
import { NeedNetwork } from '../components/RequireOnline'
import { useI18n } from '../i18n/I18nProvider'
import { normalizeCategory, categoryLabel } from '../i18n/codes'
import { computeBudgetStatus, categoryBudgetPreview, isMonthlyBudget, currentBudgetMonth } from '../utils/budget'
import { toMonthKey } from '../utils/monthRange'
import { budgetCrossingNotice } from '../utils/budgetNotice'
import { emitAppToast } from '../utils/appToast'
import { useBudgetTotals } from '../hooks/useBudgetTotals'
import useSpendMethods from '../hooks/useSpendMethods'
import { CASH, normalizeSpendType } from '../utils/spendMethods'
import { ROUTES } from '../routes'
import type { AmountMap, EntryDoc, Expense, Group, SplitType } from '../types/group'
import type { MemberEntry } from '../components/PayerSplitFields'
import type { FormItem, FeeInput } from '../utils/expenseHelpers'
import { confirmDialog } from '../utils/dialogs'

// 收據檔名用的時間戳記；放在元件外，避免被當成 render 期間的不純呼叫
const receiptStamp = () => Date.now()

const EditExpensePage = ({ kind = 'expense' }: { kind?: 'expense' | 'income' }) => {
  const { t, fmt } = useI18n()
  const { user } = useApp()
  const { id, expenseId } = useParams() as { id: string; expenseId: string }
  const navigate = useNavigate()
  const isIncome = kind === 'income'
  const col = isIncome ? 'incomes' : 'expenses'
  const payField = isIncome ? 'received' : 'payments'
  const detailPath = ROUTES.groupEntry(id, isIncome ? 'income' : 'expense', expenseId)
  const categoryList = isIncome ? EDIT_INCOME_CATEGORIES : EDIT_EXPENSE_CATEGORIES

  const [group, setGroup] = useState<(Group & { id: string }) | null>(null)
  const [originalExpense, setOriginalExpense] = useState<EntryDoc | null>(null)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState(DEFAULT_CATEGORIES[0])
  const [customCategory, setCustomCategory] = useState('')
  const [isEditingCategory, setIsEditingCategory] = useState(false)
  const [typedAmount, setAmount] = useState('')
  const [paidBy, setPaidBy] = useState('')
  const [multiPayer, setMultiPayer] = useState(false)
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({})
  const [payerExcluded, setPayerExcluded] = useState(false)
  const [splitType, setSplitType] = useState<SplitType>('equal')
  // 切到逐項再切回來時，回到原本選的分帳方式
  const [lastNormalSplit, setLastNormalSplit] = useState<SplitType>('equal')
  const changeSplitType = (v: SplitType) => { setSplitType(v); if (v !== 'items') setLastNormalSplit(v) }
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({})
  const [percentages, setPercentages] = useState<Record<string, string>>({})
  const [shares, setShares] = useState<Record<string, string>>({})
  const [subsetMembers, setSubsetMembers] = useState<Record<string, boolean>>({})
  // 逐項分帳：品項、稅服務費（金額欄在這個模式下由它們算出，唯讀）
  const [items, setItems] = useState<FormItem[]>([])
  const [feeAmount, setFeeAmount] = useState('')
  const [feeMode, setFeeMode] = useState<NonNullable<FeeInput['mode']>>('proportional')
  const [currency, setCurrency] = useState('TWD')
  const [baseCurrency, setBaseCurrency] = useState('TWD')
  const [expenseDate, setExpenseDate] = useState('')
  const [note, setNote] = useState('')
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null)
  const [existingReceiptPath, setExistingReceiptPath] = useState<string | null>(null)
  const [removeExistingReceipt, setRemoveExistingReceipt] = useState(false)
  const [loading, setLoading] = useState(false)
  // 這筆是本機離線新增、還沒同步的帳目：編輯、刪除改用差額寫入；離線又不是這種帳目就不能編輯（需要網路）
  const [unsynced, setUnsynced] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [spendType, setSpendType] = useState(CASH)
  const [spendNote, setSpendNote] = useState('')
  const spendMethods = useSpendMethods(user?.guest ? null : user?.uid)

  const [savedRate, setSavedRate] = useState<{ currency: string; rate: number } | null>(null)
  const isSponsorship = !!originalExpense?.isSponsorship

  const { exchangeRate, setManualRate, rateLoading, rateError, rateManual, rateStale, rateFetchedAt, rateExpired } = useExchangeRate(currency, baseCurrency, savedRate)

  useEffect(() => {
    const fetchData = async () => {
      let groupSnap, expenseSnap
      try {
        [groupSnap, expenseSnap] = await Promise.all([
          getDoc(doc(db, 'groups', id)),
          getDoc(doc(db, 'groups', id, col, expenseId)),
        ])
      } catch (error) {
        // 離線且這筆沒有本機快取：讀不到，顯示需要網路
        if (!navigator.onLine) { setBlocked(true); return }
        throw error
      }
      if (!groupSnap.exists() || !expenseSnap.exists()) return
      const pending = expenseSnap.metadata.hasPendingWrites
      if (!navigator.onLine && !pending) { setBlocked(true); return }
      setUnsynced(pending)

      const groupData = { id: groupSnap.id, ...(groupSnap.data() as Group) }
      const expense = { id: expenseSnap.id, ...(expenseSnap.data() as Expense) } as EntryDoc
      setGroup(groupData)
      setOriginalExpense(expense)

      const base = groupData.baseCurrency || 'TWD'
      setBaseCurrency(base)
      if (expense.receiptPath) setExistingReceiptPath(expense.receiptPath)
      setTitle(expense.title as string)
      setNote(expense.note || '')
      setSpendType(normalizeSpendType(expense.paymentMethod))
      setSpendNote(expense.paymentNote || '')
      setAmount(String(expense.originalAmount ?? expense.amount))
      setCurrency(expense.currency || base)
      setSavedRate({ currency: expense.currency || base, rate: expense.exchangeRate ?? 1 })
      const payments: AmountMap = (isIncome ? expense.received : expense.payments) || {}
      const payerUids = Object.keys(payments)
      const rate = expense.exchangeRate ?? 1
      if (payerUids.length > 1) {
        setMultiPayer(true)
        setPayerAmounts(Object.fromEntries(payerUids.map(uid => [uid, String(parseFloat((payments[uid] / rate).toFixed(2)))])))
        setPaidBy(primaryPayer(payments) as string)
      } else {
        setPaidBy(payerUids[0] as string)
        // 單一付款人沒有分到錢，代表當初勾了「不參與分攤」
        setPayerExcluded(!((expense.splits?.[payerUids[0]] ?? 0) > 0))
      }
      setSplitType(expense.splitType || 'equal')
      if (expense.splitType && expense.splitType !== 'items') setLastNormalSplit(expense.splitType)

      const dateTs = expense.createdAt?.toDate?.()
      setExpenseDate(toLocalDateTimeStr(dateTs ?? new Date()))

      const cat = expense.category ? normalizeCategory(expense.category) : ''
      const isCustomCat = !categoryList.includes(cat)
      if (isCustomCat) {
        setIsEditingCategory(true)
        setCustomCategory(cat)
        setCategory(cat)
      } else {
        setCategory(cat)
      }

      const initEmpty: Record<string, string> = {}
      groupData.members.forEach(uid => { initEmpty[uid] = '' })
      const initShares: Record<string, string> = {}
      groupData.members.forEach(uid => { initShares[uid] = '1' })
      const initSubset: Record<string, boolean> = {}
      groupData.members.forEach(uid => { initSubset[uid] = true })

      const existingSplits = expense.splits || {}
      const existingRate = expense.exchangeRate ?? 1

      if (expense.splitType === 'custom') {
        const customInit: Record<string, string> = {}
        groupData.members.forEach(uid => {
          const baseAmt = existingSplits[uid] || 0
          customInit[uid] = existingRate > 0 ? String(parseFloat((baseAmt / existingRate).toFixed(2))) : ''
        })
        setCustomAmounts(customInit)
      } else {
        setCustomAmounts({ ...initEmpty })
      }

      if (expense.splitType === 'shares' && expense.shares) {
        const sharesInit: Record<string, string> = {}
        groupData.members.forEach(uid => { sharesInit[uid] = String(expense.shares![uid] ?? '1') })
        setShares(sharesInit)
      } else {
        setShares(initShares)
      }

      setPercentages({ ...initEmpty })

      // 逐項分帳：品項與稅服務費是原幣金額，直接還原
      if (expense.splitType === 'items') {
        setItems(itemsToForm(expense.items))
        setFeeAmount(expense.fee?.amount ? String(expense.fee.amount) : '')
        setFeeMode(expense.fee?.mode === 'equal' ? 'equal' : 'proportional')
      }

      if (expense.splitType === 'subset') {
        const subsetInit: Record<string, boolean> = {}
        groupData.members.forEach(uid => { subsetInit[uid] = uid in existingSplits })
        setSubsetMembers(subsetInit)
      } else {
        setSubsetMembers(initSubset)
      }
    }
    fetchData()
  }, [id, expenseId, col, payField, categoryList])

  const members = Object.entries(group?.memberProfiles || {}) as MemberEntry[]
  const kindName = isIncome ? 'income' : 'expense'
  const originalParts = { amount: originalExpense?.amount ?? 0, payments: originalExpense?.payments, received: originalExpense?.received, splits: originalExpense?.splits, category: originalExpense?.category, isSponsorship: originalExpense?.isSponsorship }

  const sharesTotal = Object.values(shares).reduce((s, v) => s + (parseFloat(v) || 0), 0)
  const percentageTotal = Object.values(percentages).reduce((s, v) => s + (parseFloat(v) || 0), 0)
  const customTotal = Object.values(customAmounts).reduce((s, v) => s + (parseFloat(v) || 0), 0)
  const payerTotal = Object.values(payerAmounts).reduce((s, v) => s + (parseFloat(v) || 0), 0)

  // 逐項分帳：不分攤的付款人從每項移除；金額由品項加稅服務費算出
  const isItems = splitType === 'items' && !isIncome
  const effectiveItems = excludeFromItems(items, payerExcluded ? paidBy : undefined)
  const itemsCalc = computeItemSplits({ items: effectiveItems, fee: { amount: feeAmount, mode: feeMode }, memberOrder: members.map(([uid]) => uid) })
  const amount = isItems ? (itemsCalc.total > 0 ? String(itemsCalc.total) : '') : typedAmount

  // 預算提示：整趟預算用群組彙總欄位（頁面讀一次）、每月預算用本月帳目合計（useBudgetTotals），以新金額替換原帳目；
  // 每月預算只計日期落在本月的部分：新日期不在本月就不加新金額、原帳目不在本月就不扣原金額，兩邊都不在本月就不提示；外幣在匯率就緒前不顯示；收入讓淨額減少
  const budgetTotals = useBudgetTotals(id, group)
  const monthlyBudget = isMonthlyBudget(group?.budget)
  const newInPeriod = !monthlyBudget || (!!expenseDate && toMonthKey(new Date(expenseDate)) === currentBudgetMonth())
  const originalMs = (originalExpense?.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.()
  const originalInPeriod = !monthlyBudget || (originalMs != null && toMonthKey(new Date(originalMs)) === currentBudgetMonth())
  const sign = isIncome ? -1 : 1
  const amountNum = parseFloat(amount) || 0
  const baseAmountNum = currency === baseCurrency ? amountNum : (!rateLoading && exchangeRate! > 0 ? amountNum * exchangeRate! : 0)
  const budgetPreview = baseAmountNum > 0 && !isSponsorship && budgetTotals && (newInPeriod || originalInPeriod)
    ? computeBudgetStatus(group?.budget, budgetTotals, { delta: newInPeriod ? sign * baseAmountNum : 0, replace: originalInPeriod ? sign * (originalExpense?.amount ?? 0) : 0 }) ?? undefined
    : undefined
  // 分類預算（只算支出）：原帳目同分類才扣掉原金額
  const categoryBudget = budgetPreview && !isIncome ? categoryBudgetPreview(group && { ...group, categoryTotals: budgetTotals?.categoryTotals }, category, { delta: newInPeriod ? baseAmountNum : 0, original: originalInPeriod ? originalExpense ?? undefined : undefined }) : undefined

  const effectiveUids = (() => {
    let uids = members.map(([uid]) => uid)
    if (splitType === 'subset') uids = uids.filter(uid => subsetMembers[uid])
    if (payerExcluded) uids = uids.filter(uid => uid !== paidBy)
    return uids
  })()

  const isValid = () => {
    if (!title.trim()) return false
    if (!expenseDate) return false
    if (!amount || parseFloat(amount) <= 0) return false
    if (currency !== baseCurrency && (rateLoading || !(exchangeRate! > 0))) return false
    if (multiPayer && Math.abs(payerTotal - parseFloat(amount)) > 0.01) return false
    if (splitType === 'custom' && Math.abs(customTotal - parseFloat(amount)) > 0.01) return false
    if (splitType === 'percentage' && Math.abs(percentageTotal - 100) > 0.01) return false
    if (splitType === 'subset') {
      const selected = Object.values(subsetMembers).filter(Boolean).length
      if (selected < 1) return false
      if (payerExcluded && selected === 1 && subsetMembers[paidBy]) return false
    }
    if (splitType === 'shares' && sharesTotal <= 0) return false
    if (isItems && validateItems(effectiveItems, { amount: feeAmount })) return false
    return true
  }

  const handleReceiptUpdate = async () => {
    if (receiptFile) {
      const { default: imageCompression } = await import('browser-image-compression')
      const compressed = await imageCompression(receiptFile, { maxSizeMB: 0.3, maxWidthOrHeight: 1200, useWebWorker: true })
      const ext = receiptFile.type === 'image/png' ? 'png' : 'jpg'
      const storageRef = ref(storage, `receipts/${id}/${expenseId}/${receiptStamp()}.${ext}`)
      const snapshot = await uploadBytes(storageRef, compressed, { contentType: compressed.type || 'image/jpeg' })
      await deleteFileByPath(existingReceiptPath)
      return { receiptPath: snapshot.ref.fullPath }
    }
    if (removeExistingReceipt && existingReceiptPath) {
      await deleteFileByPath(existingReceiptPath)
      return { receiptPath: null }
    }
    return {}
  }

  const handleSave = async () => {
    if (!isValid() || !originalExpense) return
    setLoading(true)
    try {
      const totalAmount = parseFloat(amount)
      const splits = isItems
        ? itemsCalc.splits
        : computeSplits({ splitType, totalAmount, effectiveUids, allMemberEntries: members, shares, percentages, customAmounts })
      const payments = buildPayments({ multiPayer, paidBy, payerAmounts, totalAmount })
      const { rate, baseAmount, baseSplits, basePayments } = applyExchangeRate({ totalAmount, splits, payments, currency, baseCurrency, exchangeRate })
      // 已存過（且母國幣沒改）就沿用記帳時的匯率；舊帳目或母國幣改過才補存當下匯率
      const homeRef = savedHomeRate(originalExpense, group?.homeCurrency) ? {} : await buildHomeRef({ homeCurrency: group?.homeCurrency, baseCurrency, currency, fetchRate: fetchExchangeRate })

      const receiptUpdate = await handleReceiptUpdate()
      const patch = {
        title: title.trim(),
        category,
        currency,
        originalAmount: totalAmount,
        exchangeRate: rate,
        ...homeRef,
        amount: baseAmount,
        [payField]: basePayments,
        splitType,
        splits: baseSplits,
        ...(splitType === 'shares' && { shares }),
        // 逐項分帳存 items／fee；改成別的分帳方式要清掉，避免殘留
        ...(!isIncome && {
          items: isItems ? itemsForSave(effectiveItems) : deleteField(),
          fee: isItems && feeForSave(feeAmount, feeMode) ? feeForSave(feeAmount, feeMode) : deleteField(),
        }),
        note: note.trim(),
        ...(!isIncome && { paymentMethod: spendType, paymentNote: spendNote || deleteField() }),
        createdAt: Timestamp.fromDate(new Date(expenseDate)),
        hasTime: true,
        ...receiptUpdate,
      }
      if (unsynced) {
        // 還沒同步的帳目：改帳目與彙總差額放同一個 batch，離線也能送出
        await commitPendingEntryChange(id, kindName, expenseId, originalParts, {
          patch,
          next: { amount: baseAmount, payments: basePayments, received: basePayments, splits: baseSplits, category, isSponsorship: isSponsorship },
        })
      } else {
        await updateDoc(doc(db, 'groups', id, col, expenseId), patch)
        await recomputeGroupAggregates(id, group!.members)
      }
      // 這筆讓預算跨過 80%／100% 時，換頁後用 AppShell 的 toast 提醒
      if (!isIncome) {
        const notice = budgetCrossingNotice({
          total: { before: computeBudgetStatus(group?.budget, budgetTotals), after: budgetPreview },
          category: categoryBudget && { before: categoryBudgetPreview(group && { ...group, categoryTotals: budgetTotals?.categoryTotals }, category, { delta: 0 }), after: categoryBudget, name: categoryLabel(categoryBudget.category, t) },
          t, money: (n) => fmt.money(n, baseCurrency),
        })
        if (notice) emitAppToast(notice, 6000)
      }
      navigate(ROUTES.group(id), { state: { restoreList: true } })
    } catch (error) {
      console.error('Failed to save', error)
      setLoading(false)
    }
  }

  const handleDelete = async () => {
    if (!await confirmDialog(isSponsorship ? t('edit.confirmDeleteSponsorship') : isIncome ? t('edit.confirmDeleteIncome') : t('group.confirmDeleteExpense'), { danger: true })) return
    setLoading(true)
    try {
      if (unsynced) {
        await commitPendingEntryChange(id, kindName, expenseId, originalParts, 'delete')
      } else {
        await deleteDoc(doc(db, 'groups', id, col, expenseId))
        await deleteFileByPath(existingReceiptPath)
        await recomputeGroupAggregates(id, group!.members)
      }
      navigate(ROUTES.group(id), { state: { restoreList: true } })
    } catch (error) {
      console.error('Failed to delete', error)
      setLoading(false)
    }
  }

  if (blocked) return <NeedNetwork />

  if (!group || !originalExpense) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: 'var(--cs-bg)', color: 'var(--cs-text-sub)' }}>
        {t('common.loading')}
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>
      <div className="cs-header cs-header-static" style={{ background: 'var(--cs-rc-head)', position: 'relative' }}>
        <div className="cs-header-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={() => navigate(detailPath)}
            style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.9)', fontSize: 26, cursor: 'pointer', lineHeight: 1, padding: 0 }}
          >‹</button>
          <div style={{ color: '#fff', fontSize: 16, fontWeight: 500 }}>{isSponsorship ? t('edit.sponsorship') : isIncome ? t('edit.income') : t('edit.expense')}</div>
        </div>
        {!isIncome && <SplitModeToggle value={splitType === 'items' ? 'items' : 'normal'} onChange={(mode) => setSplitType(mode === 'items' ? 'items' : lastNormalSplit)} />}
      </div>

      <div className="cs-body"
        onFocus={scrollFocusedIntoView}
        style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        {isRecurringEntry(originalExpense) && (
          <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--cs-text-sub)', lineHeight: 1.5 }}>
            <RecurringTag compact />
            <span>{t('groupRecurring.editNote')}</span>
          </div>
        )}
        <ExpenseForm
          kind={isSponsorship ? 'sponsorship' : kind}
          scanOverwriteDateCurrency={false}
          title={title} setTitle={setTitle}
          category={category} setCategory={setCategory}
          customCategory={customCategory} setCustomCategory={setCustomCategory}
          isEditingCategory={isEditingCategory} setIsEditingCategory={setIsEditingCategory}
          expenseDate={expenseDate} setExpenseDate={setExpenseDate}
          currency={currency} setCurrency={setCurrency}
          exchangeRate={exchangeRate} setExchangeRate={setManualRate}
          rateLoading={rateLoading} rateError={rateError} rateManual={rateManual} rateStale={rateStale} rateFetchedAt={rateFetchedAt} rateExpired={rateExpired}
          baseCurrency={baseCurrency}
          amount={amount} setAmount={setAmount}
          paidBy={paidBy} setPaidBy={setPaidBy}
          multiPayer={multiPayer} setMultiPayer={setMultiPayer}
          payerAmounts={payerAmounts} setPayerAmounts={setPayerAmounts}
          payerTotal={payerTotal}
          payerExcluded={payerExcluded} setPayerExcluded={setPayerExcluded}
          splitType={splitType} setSplitType={changeSplitType}
          subsetMembers={subsetMembers} setSubsetMembers={setSubsetMembers}
          shares={shares} setShares={setShares}
          percentages={percentages} setPercentages={setPercentages}
          customAmounts={customAmounts} setCustomAmounts={setCustomAmounts}
          items={items} setItems={setItems}
          feeAmount={feeAmount} setFeeAmount={setFeeAmount}
          feeMode={feeMode} setFeeMode={setFeeMode}
          members={members}
          sharesTotal={sharesTotal}
          percentageTotal={percentageTotal}
          customTotal={customTotal}
          effectiveUids={effectiveUids}
          note={note} setNote={setNote}
          receiptFile={receiptFile} setReceiptFile={isIncome ? undefined : setReceiptFile}
          receiptPreview={receiptPreview} setReceiptPreview={setReceiptPreview}
          existingReceiptPath={existingReceiptPath}
          removeExistingReceipt={removeExistingReceipt} setRemoveExistingReceipt={setRemoveExistingReceipt}
          budgetPreview={budgetPreview}
          categoryBudgetPreview={categoryBudget}
          spendType={spendType} setSpendType={setSpendType}
          spendNote={spendNote} setSpendNote={setSpendNote}
          spendMethods={user?.guest || isIncome ? undefined : spendMethods ?? []}
        />

        <button
          onClick={handleDelete}
          disabled={loading}
          style={{
            width: '100%', padding: '15px 0', borderRadius: 6, border: '0.5px solid var(--cs-danger-border)', fontSize: 15, fontWeight: 500,
            cursor: loading ? 'not-allowed' : 'pointer',
            background: 'var(--cs-card)', color: 'var(--cs-danger)',
          }}
        >
          {loading ? t('common.processing') : (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Trash2 size={16} /> {isSponsorship ? t('edit.deleteSponsorship') : isIncome ? t('edit.deleteIncome') : t('edit.deleteExpense')}
            </span>
          )}
        </button>
      </div>

      <GroupTabBar
        groupId={id}
        active={null}
        action={{ label: t('edit.save'), onClick: handleSave, disabled: !isValid(), busy: loading }}
      />
    </div>
  )
}

export default EditExpensePage
