// /group/:id/add — 新增支出：填寫標題、時間、金額、付款人與分攤方式，可附收據，存檔後更新群組餘額與統計。
import { useState, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { commitBatch } from '../features/ledger/writeSync'
import { collection, writeBatch, Timestamp, serverTimestamp, doc, getDoc, updateDoc, increment } from 'firebase/firestore'
import { ref, uploadBytes } from 'firebase/storage'
import { db, storage } from '../config/firebase'
import { useApp } from '../context/AppContext'
import GroupTabBar from '../components/GroupTabBar'
import SplitModeToggle from '../components/SplitModeToggle'
import ExpenseForm from '../components/ExpenseForm'
import useExchangeRate from '../hooks/useExchangeRate'
import { nowStr, scrollFocusedIntoView, computeSplits, computeItemSplits, validateItems, excludeFromItems, itemsForSave, feeForSave, applyExchangeRate, buildPayments, payerLabel, buildHomeRef } from '../utils/expenseHelpers'
import { getCurrency, fetchExchangeRate } from '../config/currencies'
import { DEFAULT_CATEGORIES, DEFAULT_INCOME_CATEGORIES, DEFAULT_SPONSOR_CATEGORIES } from '../config/expenseForm'
import { useI18n } from '../i18n/I18nProvider'
import { computeBudgetStatus, categoryBudgetPreview, isMonthlyBudget, currentBudgetMonth } from '../utils/budget'
import { toMonthKey } from '../utils/monthRange'
import { categoryLabel } from '../i18n/codes'
import { budgetCrossingNotice } from '../utils/budgetNotice'
import { emitAppToast } from '../utils/appToast'
import { useBudgetTotals } from '../hooks/useBudgetTotals'
import { expenseDeltas, incomeDeltas, toIncrements } from '../utils/groupWrites'
import useSpendMethods from '../hooks/useSpendMethods'
import { CASH } from '../utils/spendMethods'
import { buildLedgerFlex, groupLiffUrl, sendLedgerFlex, type LiffLike } from '../utils/flexMessages'
import { ROUTES } from '../routes'
import { markGroupChanged } from '../features/ledger/syncInterval'
import type { Group, SplitType } from '../types/group'
import type { MemberEntry } from '../components/PayerSplitFields'
import type { FormItem, FeeInput } from '../utils/expenseHelpers'
import { alertDialog } from '../utils/dialogs'
import { BackButton } from '@/components/ui/icon-button'
import PageSkeleton from '../components/PageSkeleton'
import { KIND_TONE } from '@/components/ui/kind-tone'

// 收據檔名用的時間戳記；放在元件外，避免被當成 render 期間的不純呼叫
const receiptStamp = () => Date.now()

const AddExpensePage = () => {
  const { id } = useParams() as { id: string }
  const { user, liffInstance } = useApp()
  const navigate = useNavigate()
  const { t, fmt } = useI18n()

  const [kind, setKind] = useState<'expense' | 'income' | 'sponsorship'>('expense')
  const [group, setGroup] = useState<(Group & { id: string }) | null>(null)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState(DEFAULT_CATEGORIES[0])
  const [customCategory, setCustomCategory] = useState('')
  const [isEditingCategory, setIsEditingCategory] = useState(false)
  const [typedAmount, setAmount] = useState('')
  const [paidBy, setPaidBy] = useState<string>(user?.uid as string)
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
  const [expenseDate, setExpenseDate] = useState(nowStr)
  const [shareToLine, setShareToLine] = useState(false)
  const [note, setNote] = useState('')
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [spendType, setSpendType] = useState(CASH)
  const [spendNote, setSpendNote] = useState('')
  const spendMethods = useSpendMethods(user?.guest ? null : user?.uid)

  const safeIsInClient = () => { try { return liffInstance?.isInClient() ?? false } catch { return false } }

  const { exchangeRate, setManualRate, rateLoading, rateError, rateManual, rateStale, rateFetchedAt, rateExpired } = useExchangeRate(currency, baseCurrency)

  useEffect(() => {
    const fetchGroup = async () => {
      const snap = await getDoc(doc(db, 'groups', id))
      if (!snap.exists()) return
      const data = { id: snap.id, ...(snap.data() as Group) }
      // 非成員（例如點到群組公告的「記一筆」）先去群組頁加入
      if (!data.members?.includes(user?.uid as string)) {
        navigate(ROUTES.group(id), { replace: true })
        return
      }
      setGroup(data)
      const base = data.baseCurrency || 'TWD'
      setBaseCurrency(base)
      setCurrency(base)
      const initEmpty: Record<string, string> = {}
      data.members.forEach(uid => { initEmpty[uid] = '' })
      setCustomAmounts({ ...initEmpty })
      setPercentages({ ...initEmpty })
      const sharesInit: Record<string, string> = {}
      data.members.forEach(uid => { sharesInit[uid] = '1' })
      setShares(sharesInit)
      const subsetInit: Record<string, boolean> = {}
      data.members.forEach(uid => { subsetInit[uid] = true })
      setSubsetMembers(subsetInit)
    }
    fetchGroup()
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const members = Object.entries(group?.memberProfiles || {}) as MemberEntry[]

  const sharesTotal = Object.values(shares).reduce((s, v) => s + (parseFloat(v) || 0), 0)
  const percentageTotal = Object.values(percentages).reduce((s, v) => s + (parseFloat(v) || 0), 0)
  const customTotal = Object.values(customAmounts).reduce((s, v) => s + (parseFloat(v) || 0), 0)
  const payerTotal = Object.values(payerAmounts).reduce((s, v) => s + (parseFloat(v) || 0), 0)

  // 逐項分帳：不分攤的付款人從每項移除；金額由品項加稅服務費算出
  const isItems = splitType === 'items' && kind === 'expense'
  const effectiveItems = excludeFromItems(items, payerExcluded ? paidBy : undefined)
  const itemsCalc = computeItemSplits({ items: effectiveItems, fee: { amount: feeAmount, mode: feeMode }, memberOrder: members.map(([uid]) => uid) })
  const amount = isItems ? (itemsCalc.total > 0 ? String(itemsCalc.total) : '') : typedAmount

  // 預算提示：整趟預算用群組彙總欄位（頁面讀一次）；每月預算用本月帳目合計（useBudgetTotals），記的日期不在本月就不提示；外幣在匯率就緒前不顯示；收入讓淨額減少
  const budgetTotals = useBudgetTotals(id, group)
  const inBudgetPeriod = !isMonthlyBudget(group?.budget) || toMonthKey(new Date(expenseDate)) === currentBudgetMonth()
  const amountNum = parseFloat(amount) || 0
  const baseAmountNum = currency === baseCurrency ? amountNum : (!rateLoading && exchangeRate! > 0 ? amountNum * exchangeRate! : 0)
  const budgetPreview = baseAmountNum > 0 && budgetTotals && inBudgetPeriod
    ? kind === 'sponsorship' ? undefined : computeBudgetStatus(group?.budget, budgetTotals, { delta: kind === 'income' ? -baseAmountNum : baseAmountNum }) ?? undefined
    : undefined
  // 分類預算（只算支出）：選到有上限的分類時，提示一句話同時帶出總預算與該分類
  const categoryBudget = budgetPreview && kind === 'expense' ? categoryBudgetPreview(group && { ...group, categoryTotals: budgetTotals?.categoryTotals }, category, { delta: baseAmountNum }) : undefined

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

  const uploadReceipt = async (expenseId: string) => {
    if (!receiptFile) return null
    const { default: imageCompression } = await import('browser-image-compression')
    const compressed = await imageCompression(receiptFile, { maxSizeMB: 0.3, maxWidthOrHeight: 1200, useWebWorker: true })
    const ext = receiptFile.type === 'image/png' ? 'png' : 'jpg'
    const storageRef = ref(storage, `receipts/${id}/${expenseId}/${receiptStamp()}.${ext}`)
    const snapshot = await uploadBytes(storageRef, compressed, { contentType: compressed.type || 'image/jpeg' })
    return snapshot.ref.fullPath
  }

  const switchKind = (next: 'expense' | 'income' | 'sponsorship') => {
    if (next === kind) return
    setKind(next)
    if (next !== 'expense' && splitType === 'items') setSplitType('equal') // 逐項分帳只有支出
    setCategory((next === 'sponsorship' ? DEFAULT_SPONSOR_CATEGORIES : next === 'income' ? DEFAULT_INCOME_CATEGORIES : DEFAULT_CATEGORIES)[0])
    setPayerExcluded(next === 'sponsorship') // 贊助人通常不分給自己
    setIsEditingCategory(false)
    setCustomCategory('')
  }

  const handleSubmit = async () => {
    if (!isValid()) return
    setLoading(true)
    try {
      const totalAmount = parseFloat(amount)
      const splits = isItems
        ? itemsCalc.splits
        : computeSplits({ splitType, totalAmount, effectiveUids, allMemberEntries: members, shares, percentages, customAmounts })
      const payments = buildPayments({ multiPayer, paidBy, payerAmounts, totalAmount })
      const { rate, baseAmount, baseSplits, basePayments } = applyExchangeRate({ totalAmount, splits, payments, currency, baseCurrency, exchangeRate })
      const homeRef = await buildHomeRef({ homeCurrency: group?.homeCurrency, baseCurrency, currency, fetchRate: fetchExchangeRate })

      if (kind !== 'expense') {
        const incomeBatch = writeBatch(db)
        const incomeRef = doc(collection(db, 'groups', id, 'incomes'))
        incomeBatch.set(incomeRef, {
          title: title.trim(),
          category,
          currency,
          originalAmount: totalAmount,
          exchangeRate: rate,
          ...homeRef,
          amount: baseAmount,
          received: basePayments,
          ...(kind === 'sponsorship' && { isSponsorship: true }),
          splitType,
          splits: baseSplits,
          ...(splitType === 'shares' && { shares }),
          ...(note.trim() && { note: note.trim() }),
          createdBy: user!.uid,
          createdAt: Timestamp.fromDate(new Date(expenseDate)),
          hasTime: true,
          addedAt: serverTimestamp(),
        })
        incomeBatch.update(doc(db, 'groups', id), toIncrements(incomeDeltas({ baseAmount, received: basePayments, splits: baseSplits, sponsorship: kind === 'sponsorship' }), increment))
        await commitBatch(incomeBatch, [{ path: incomeRef.path, op: 'create' }]) // 離線時不等伺服器確認（見 writeSync.ts）
        navigate(ROUTES.group(id))
        return
      }

      const batch = writeBatch(db)
      const docRef = doc(collection(db, 'groups', id, 'expenses'))
      batch.set(docRef, {
        title: title.trim(),
        category,
        currency,
        originalAmount: totalAmount,
        exchangeRate: rate,
        ...homeRef,
        amount: baseAmount,
        payments: basePayments,
        paymentMethod: spendType,
        ...(spendNote && { paymentNote: spendNote }),
        splitType,
        splits: baseSplits,
        ...(splitType === 'shares' && { shares }),
        ...(isItems && { items: itemsForSave(effectiveItems), ...(feeForSave(feeAmount, feeMode) && { fee: feeForSave(feeAmount, feeMode) }) }),
        ...(note.trim() && { note: note.trim() }),
        createdBy: user!.uid,
        createdAt: Timestamp.fromDate(new Date(expenseDate)),
        hasTime: true,
        addedAt: serverTimestamp(),
      })

      batch.update(doc(db, 'groups', id), toIncrements(expenseDeltas({ baseAmount, basePayments, baseSplits, category }), increment))
      await commitBatch(batch, [{ path: docRef.path, op: 'create' }])
      markGroupChanged(localStorage, id) // 個人帳本的群組同步時間間隔作廢，下次開記帳就同步

      try {
        const receiptPath = await uploadReceipt(docRef.id)
        if (receiptPath) await updateDoc(docRef, { receiptPath })
      } catch (uploadErr) {
        console.error('Receipt upload failed', uploadErr)
        void alertDialog(t('add.receiptFailed', { reason: (uploadErr as { code?: string; message?: string })?.code || (uploadErr as { message?: string })?.message || t('add.unknownError') }))
      }

      if (shareToLine && safeIsInClient() && navigator.onLine) {
        const payerName = payerLabel(basePayments, group!.memberProfiles, t, t('common.someone'))
        const currencyObj = getCurrency(currency)
        const splitCount = effectiveUids.length
        const perPerson = splitCount > 0 ? parseFloat(amount) / splitCount : 0
        try {
          await sendLedgerFlex(liffInstance as LiffLike, buildLedgerFlex({
            altText: t('flex.alt', { payer: payerName, title: title.trim(), amount: `${currencyObj.symbol}${fmt.amount(parseFloat(amount), currency)}` }),
            headerText: t('flex.title'),
            title: title.trim(),
            amount: fmt.money(parseFloat(amount), currency),
            rows: [
              [t('flex.payer'), payerName],
              // 逐項分帳每人金額不同，不顯示平均值
              ...(isItems ? [] : [[t('flex.perPerson'), fmt.money(perPerson, currency)] as [string, string]]),
              [t('flex.group'), group!.name],
            ],
            openLabel: t('flex.openGroup'),
            groupUrl: groupLiffUrl(id),
          }))
        } catch (e) {
          console.warn('liff.sendMessages failed', e)
        }
      }

      // 這筆讓預算跨過 80%／100% 時，換頁後用 AppShell 的 toast 提醒（收入不會讓預算升高）
      if (kind === 'expense') {
        const notice = budgetCrossingNotice({
          total: { before: computeBudgetStatus(group?.budget, budgetTotals), after: budgetPreview },
          category: categoryBudget && { before: categoryBudgetPreview(group && { ...group, categoryTotals: budgetTotals?.categoryTotals }, category, { delta: 0 }), after: categoryBudget, name: categoryLabel(categoryBudget.category, t) },
          t, money: (n) => fmt.money(n, baseCurrency),
        })
        if (notice) emitAppToast(notice, 6000)
      }
      navigate(ROUTES.group(id))
    } catch (error) {
      console.error('Failed to add', error)
      setLoading(false)
    }
  }

  if (!group) {
    return <PageSkeleton title={kind === 'sponsorship' ? t('add.sponsorship') : kind === 'income' ? t('add.income') : t('add.expense')} onBack={() => navigate(ROUTES.group(id))} headerRows={kind === 'expense' ? [32, 44] : [32]} blocks={[74, 248, 160]} tabBar={<GroupTabBar groupId={id} active="add" action={{ label: t('add.submit'), onClick: () => {}, disabled: true }} />} />
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', paddingBottom: 'calc(var(--tabbar-h) + 40px + env(safe-area-inset-bottom, 0px))' }}>
      <div className="cs-header cs-header-static" style={{ background: 'var(--cs-rc-head)', position: 'relative' }}>
        <div className="cs-header-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <BackButton
            onClick={() => navigate(ROUTES.group(id))} tone="onBrand"
          >‹</BackButton>
          <div style={{ color: '#fff', fontSize: 16, fontWeight: 500 }}>{kind === 'sponsorship' ? t('add.sponsorship') : kind === 'income' ? t('add.income') : t('add.expense')}</div>
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
          {([['expense', t('kind.expense')], ['income', t('kind.income')], ['sponsorship', t('kind.sponsorship')]] as ['expense' | 'income' | 'sponsorship', string][]).map(([k, label]) => (
            <button
              key={k}
              onClick={() => switchKind(k)}
              style={{
                padding: '5px 18px', borderRadius: 6, fontSize: 13, cursor: 'pointer', border: '1px solid rgba(255,255,255,0.4)',
                background: kind === k ? (KIND_TONE[k] ?? 'var(--cs-on-brand)') : 'rgba(255,255,255,0.25)',
                color: kind === k ? (KIND_TONE[k] ? 'var(--cs-text)' : 'var(--cs-rc-owe)') : 'var(--cs-on-brand)', fontWeight: kind === k ? 500 : 400,
              }}
            >{label}</button>
          ))}
        </div>
        {kind === 'expense' && <SplitModeToggle value={splitType === 'items' ? 'items' : 'normal'} onChange={(mode) => setSplitType(mode === 'items' ? 'items' : lastNormalSplit)} />}
      </div>

      <div className="cs-body"
        onFocus={scrollFocusedIntoView}
        style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <ExpenseForm
          kind={kind}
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
          receiptFile={receiptFile} setReceiptFile={kind === 'expense' ? setReceiptFile : undefined}
          receiptPreview={receiptPreview} setReceiptPreview={setReceiptPreview}
          shareToLine={shareToLine} setShareToLine={setShareToLine}
          showShareOption={kind === 'expense' && safeIsInClient()}
          budgetPreview={budgetPreview}
          categoryBudgetPreview={categoryBudget}
          spendType={spendType} setSpendType={setSpendType}
          spendNote={spendNote} setSpendNote={setSpendNote}
          spendMethods={user?.guest ? undefined : spendMethods ?? []}
        />
      </div>

      <GroupTabBar
        groupId={id}
        active="add"
        action={{ label: t('add.submit'), onClick: handleSubmit, disabled: !isValid(), busy: loading }}
      />
    </div>
  )
}

export default AddExpensePage
