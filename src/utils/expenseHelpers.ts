import zhTW from '../i18n/zh-TW.ts'
import { translate } from '../i18n/core.ts'
import { sumByBudgetCategory } from './budget.ts'
import { docData } from './docData.ts'
import type { AmountMap, DocOrData, Expense, ExpenseItem, Income, ItemFee, MemberProfiles, Settlement, SplitType, Uid } from '../types/group.ts'

import type { TFn } from '../types/i18n.ts'
export type { TFn }

// 預設用中文，讓不傳 t 的呼叫與測試維持原本輸出
const zhT: TFn = (key, params) => translate({ 'zh-TW': zhTW }, 'zh-TW', key, params)

export const toLocalDateStr = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// 點到輸入欄位時捲到畫面中央，避免被鍵盤擋住；等鍵盤彈出、視窗縮小後再捲
export const scrollFocusedIntoView = (e: { target: EventTarget }) => {
  const el = e.target as HTMLElement
  if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return
  setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300)
}

export const todayStr = () => toLocalDateStr(new Date())

// 母國貨幣參考匯率（1 基底幣 = ? 母國幣），記帳時存進帳目；沒設母國幣、與基底幣相同、
// 或這筆本身就是母國幣（金額已是母國幣）時不存。抓不到匯率也不擋記帳，只是不存
export const buildHomeRef = async ({ homeCurrency, baseCurrency, currency, fetchRate }: {
  homeCurrency?: string
  baseCurrency: string
  currency: string
  fetchRate: (from: string, to: string) => Promise<number>
}): Promise<{ homeCurrency?: string; homeRate?: number }> => {
  if (!homeCurrency || homeCurrency === baseCurrency || currency === homeCurrency) return {}
  try {
    const homeRate = await fetchRate(baseCurrency, homeCurrency)
    return homeRate > 0 ? { homeCurrency, homeRate } : {}
  } catch {
    return {}
  }
}

// 帳目存的母國匯率；幣別和群組目前的母國幣不同（之後改設過）就視為沒有
export const savedHomeRate = (expense: Pick<Expense, 'homeCurrency' | 'homeRate'> | null | undefined, homeCurrency: string | undefined) =>
  homeCurrency && expense?.homeCurrency === homeCurrency && expense.homeRate! > 0 ? expense.homeRate! : null

// datetime-local 輸入框用的 YYYY-MM-DDTHH:mm（本地時間，精確到分）
export const toLocalDateTimeStr = (d: Date) =>
  `${toLocalDateStr(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

export const nowStr = () => toLocalDateTimeStr(new Date())

// 消費時間（hh:mm）；只有存了 hasTime 的支出才有真實時間，舊資料只有日期
export const expenseTimeStr = (item: Pick<Expense, 'hasTime' | 'createdAt'>) =>
  item.hasTime && item.createdAt?.toDate
    ? item.createdAt.toDate().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })
    : ''

const normalizeText = (s: unknown) => String(s ?? '').normalize('NFKC').toLowerCase()

/**
 * 出資金額最多的人（金額相同取先出現者），沒有付款資料時回傳 undefined
 */
export const primaryPayer = (payments: AmountMap | null | undefined): Uid | undefined =>
  Object.entries(payments || {}).reduce<Uid | undefined>((best, [uid, amt]) => (best === undefined || amt > payments![best] ? uid : best), undefined)

/**
 * 由表單狀態組出 payments { uid: 原幣金額 }；多人付款時略過未填或為 0 的人
 */
export const buildPayments = ({ multiPayer, paidBy, payerAmounts, totalAmount }: {
  multiPayer: boolean
  paidBy: Uid
  payerAmounts: Record<Uid, string>
  totalAmount: number
}): AmountMap => {
  if (!multiPayer) return { [paidBy]: totalAmount }
  return Object.fromEntries(
    Object.entries(payerAmounts)
      .map(([uid, v]): [Uid, number] => [uid, parseFloat(v) || 0])
      .filter(([, v]) => v > 0)
  )
}

/**
 * 付款人顯示文字：一人顯示名字，多人顯示「A 等 N 人」
 */
export const payerLabel = (payments: AmountMap | null | undefined, memberProfiles: MemberProfiles | null | undefined, t: TFn = zhT, fallback?: string) => {
  const uids = Object.keys(payments || {})
  const name = memberProfiles?.[primaryPayer(payments) as Uid]?.name || fallback || t('payer.unknown')
  return uids.length > 1 ? t('payer.andOthers', { name, n: uids.length }) : name
}

/**
 * 搜尋比對：以空白分詞，每個詞都要出現在 標題/備註/類別/付款人/金額 中（子字串）
 * categoryText 有提供時，以它（類別的顯示文字）取代原始 category 比對
 */
export const matchExpense = (expense: Pick<Expense, 'title' | 'note' | 'category' | 'payments' | 'originalAmount' | 'amount'>, searchText: string, memberProfiles: MemberProfiles | null | undefined, categoryText?: string) => {
  const tokens = normalizeText(searchText).split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true
  const haystack = normalizeText([
    expense.title,
    expense.note,
    categoryText ?? expense.category,
    ...Object.keys(expense.payments || {}).map(uid => memberProfiles?.[uid]?.name),
    expense.originalAmount ?? expense.amount,
  ].join('\n'))
  return tokens.every(t => haystack.includes(t))
}

/**
 * 計算 splits（以原始幣別為單位）
 * effectiveUids：有效成員 uid 列表；allMemberEntries：Object.entries(memberProfiles)
 * shares／percentages／customAmounts：表單輸入框的字串（或數字）
 * 回傳 splits map { uid: number }
 */
export const computeSplits = ({ splitType, totalAmount, effectiveUids, allMemberEntries, shares, percentages, customAmounts }: {
  splitType: SplitType
  totalAmount: number
  effectiveUids: Uid[]
  allMemberEntries: [Uid, ...unknown[]][]
  shares: Record<Uid, string | number>
  percentages: Record<Uid, string | number>
  customAmounts: Record<Uid, string | number>
}): AmountMap => {
  const sharesTotal = Object.values(shares).reduce<number>((s, v) => s + (parseFloat(String(v)) || 0), 0)
  const splits: AmountMap = {}

  if (splitType === 'equal' || splitType === 'subset') {
    const each = parseFloat((totalAmount / effectiveUids.length).toFixed(2))
    effectiveUids.forEach(uid => { splits[uid] = each })
  } else if (splitType === 'shares') {
    effectiveUids.forEach(uid => {
      const s = parseFloat(String(shares[uid])) || 0
      splits[uid] = parseFloat((s / sharesTotal * totalAmount).toFixed(2))
    })
  } else if (splitType === 'percentage') {
    effectiveUids.forEach(uid => {
      splits[uid] = parseFloat(((parseFloat(String(percentages[uid])) || 0) / 100 * totalAmount).toFixed(2))
    })
  } else {
    allMemberEntries.forEach(([uid]) => {
      splits[uid] = parseFloat(String(customAmounts[uid])) || 0
    })
  }

  return splits
}

// 逐項分帳的限制
export const ITEMS_MAX = 50
export const ITEM_NAME_MAX = 30

// 金額以「分」（整數）計算，避免浮點誤差讓各人加總對不上總額
const toCents = (v: unknown) => Math.round((parseFloat(String(v)) || 0) * 100)
const fromCents = (c: number) => c / 100

export interface ItemInput {
  amount: number | string
  uids: Uid[]
  name?: string
}

export interface FeeInput {
  amount: number | string
  mode?: 'proportional' | 'equal'
}

/**
 * 逐項分帳：由品項與稅服務費算出每人應付（原幣）
 * 1. 每項金額平均分給該項的 uids，分不盡的尾差給 memberOrder 中最前面的人
 * 2. 稅服務費（也包含整單折扣：負數）依 fee.mode：proportional 依各人品項小計比例、equal 平均分給「有分到品項」的人，尾差給品項小計最大的人
 * 3. 各人應付＝品項小計＋稅服務費，加總剛好等於 itemsTotal + feeTotal
 * items：品項（金額可為數字或字串）；fee：稅服務費；memberOrder：成員順序（決定尾差歸誰）
 * 回傳 { splits, itemsTotal, feeTotal, total }
 */
export const computeItemSplits = ({ items, fee, memberOrder }: { items: ItemInput[]; fee?: FeeInput; memberOrder: Uid[] }) => {
  const order = (uid: Uid) => { const i = memberOrder.indexOf(uid); return i < 0 ? Infinity : i }
  const subtotal: Record<Uid, number> = {}
  let itemsCents = 0

  for (const item of items) {
    const cents = toCents(item.amount)
    const uids = [...new Set(item.uids)].sort((a, b) => order(a) - order(b))
    itemsCents += cents
    if (uids.length === 0) continue
    const each = Math.floor(cents / uids.length)
    uids.forEach((uid, i) => {
      subtotal[uid] = (subtotal[uid] || 0) + each + (i === 0 ? cents - each * uids.length : 0)
    })
  }

  const feeCents = toCents(fee?.amount)
  const shareUids = Object.keys(subtotal).sort((a, b) => order(a) - order(b))
  const feeShare: Record<Uid, number> = {}
  if (feeCents !== 0 && shareUids.length > 0) {
    const base = shareUids.reduce((s, uid) => s + subtotal[uid], 0)
    const proportional = fee?.mode !== 'equal' && base > 0
    shareUids.forEach(uid => {
      feeShare[uid] = proportional
        ? Math.floor((feeCents * subtotal[uid]) / base)
        : Math.floor(feeCents / shareUids.length)
    })
    const remainder = feeCents - shareUids.reduce((s, uid) => s + feeShare[uid], 0)
    if (remainder !== 0) {
      // 尾差給品項小計最大的人（相同取成員順序在前者）
      const target = shareUids.reduce((best, uid) => (subtotal[uid] > subtotal[best] ? uid : best), shareUids[0])
      feeShare[target] += remainder
    }
  }

  const splits: AmountMap = {}
  shareUids.forEach(uid => { splits[uid] = fromCents(subtotal[uid] + (feeShare[uid] || 0)) })
  const feeApplied = shareUids.length > 0 ? feeCents : 0
  return { splits, itemsTotal: fromCents(itemsCents), feeTotal: fromCents(feeApplied), total: fromCents(itemsCents + feeApplied) }
}

/**
 * 逐項分帳的輸入檢查：回傳錯誤代碼，沒問題回傳 null
 * 'empty' 沒有品項、'tooMany' 超過上限、'name' 名稱為空或太長、'amount' 金額不是大於 0 的數字、'uids' 沒有人分攤、'fee' 稅服務費為負數（折扣）時，有人扣完會小於 0
 */
export type ItemsError = 'empty' | 'tooMany' | 'name' | 'amount' | 'uids' | 'fee'
export const validateItems = (items: ItemInput[] | null | undefined, fee?: FeeInput | null): ItemsError | null => {
  if (!items?.length) return 'empty'
  if (items.length > ITEMS_MAX) return 'tooMany'
  for (const it of items) {
    const name = String(it.name ?? '').trim()
    if (!name || name.length > ITEM_NAME_MAX) return 'name'
    if (!(toCents(it.amount) > 0)) return 'amount'
    if (!it.uids?.length) return 'uids'
  }
  // 稅服務費可為負數（整單折扣），但不能讓任何人扣完變成負的
  if (fee && toCents(fee.amount) < 0) {
    const { splits } = computeItemSplits({ items, fee, memberOrder: [] })
    if (Object.values(splits).some(v => v < 0)) return 'fee'
  }
  return null
}

let itemSeq = 0
/** 表單用的品項（id 只給 React 當 key，存檔時會拿掉）；金額用字串，方便輸入框直接綁定 */
export interface FormItem { id: string; name: string; amount: string; uids: Uid[] }
export const makeItem = ({ name = '', amount = '', uids = [] }: { name?: string; amount?: string; uids?: Uid[] } = {}): FormItem => ({ id: `item-${Date.now()}-${++itemSeq}`, name, amount, uids })

/** 由存檔的 items 還原成表單狀態（編輯用） */
export const itemsToForm = (items: Pick<ExpenseItem, 'name' | 'amount' | 'uids'>[] | null | undefined) => (items || []).map(it => makeItem({ name: it.name, amount: String(it.amount), uids: it.uids || [] }))

/** 表單狀態轉成要存的 items：名稱去頭尾空白、金額轉數字、拿掉 id；uids 已排除不分攤的付款人 */
export const itemsForSave = (items: { name: string; amount: string; uids: Uid[] }[]) => items.map(it => ({ name: it.name.trim(), amount: parseFloat((parseFloat(it.amount) || 0).toFixed(2)), uids: it.uids }))

/** 表單的稅服務費（負數＝整單折扣）轉成要存的 fee；沒填或為 0 回傳 undefined（不存） */
export const feeForSave = (feeAmount: string | number, feeMode: string): ItemFee | undefined => {
  const amount = parseFloat((parseFloat(String(feeAmount)) || 0).toFixed(2))
  return amount !== 0 ? { amount, mode: feeMode === 'equal' ? 'equal' : 'proportional' } : undefined
}

/**
 * 「付款人不分攤」時，把付款人從每一項的分攤名單移除（回傳新陣列，不改原資料）
 */
export const excludeFromItems = <T extends { uids: Uid[] }>(items: T[], uid: Uid | null | undefined) => (uid ? items.map(it => ({ ...it, uids: it.uids.filter(u => u !== uid) })) : items)

/**
 * 套用匯率，回傳 baseAmount、baseSplits 與 basePayments
 * 各人金額四捨五入後總和可能與總額差幾分錢，尾差歸最大出資者（不在分攤名單時歸第一位成員）；
 * 出資的尾差一律歸最大出資者，確保出資總和等於 baseAmount
 */
export const applyExchangeRate = ({ totalAmount, splits, payments, currency, baseCurrency, exchangeRate }: {
  totalAmount: number
  splits: AmountMap
  payments: AmountMap
  currency: string
  baseCurrency: string
  exchangeRate?: number | null
}) => {
  const rate = currency === baseCurrency ? 1 : (exchangeRate ?? 1)
  const convert = (v: number) => (currency === baseCurrency ? v : parseFloat((v * rate).toFixed(2)))
  const baseAmount = convert(totalAmount)
  const baseSplits = Object.fromEntries(Object.entries(splits).map(([uid, v]) => [uid, convert(v)]))
  const basePayments = Object.fromEntries(Object.entries(payments).map(([uid, v]) => [uid, convert(v)]))
  const payer = primaryPayer(basePayments)

  const uids = Object.keys(baseSplits)
  const splitRemainder = parseFloat((baseAmount - uids.reduce((sum, uid) => sum + baseSplits[uid], 0)).toFixed(2))
  // 只處理四捨五入造成的尾差；差距過大代表分帳本身不平（如自訂金額），不擅自調整
  if (splitRemainder !== 0 && Math.abs(splitRemainder) <= 0.05 * uids.length) {
    const target = payer !== undefined && uids.includes(payer) ? payer : uids[0]
    baseSplits[target] = parseFloat((baseSplits[target] + splitRemainder).toFixed(2))
  }

  const payUids = Object.keys(basePayments)
  const payRemainder = parseFloat((baseAmount - payUids.reduce((sum, uid) => sum + basePayments[uid], 0)).toFixed(2))
  if (payRemainder !== 0) basePayments[payer!] = parseFloat((basePayments[payer!] + payRemainder).toFixed(2))

  return { rate, baseAmount, baseSplits, basePayments }
}

/**
 * 從所有支出重算「每人參與分攤的支出筆數」memberExpenseCounts：{ uid: 筆數 }
 */
export const computeMemberExpenseCounts = (expenseDocs: DocOrData<Pick<Expense, 'splits'>>[]) => {
  const counts: Record<Uid, number> = {}
  expenseDocs.forEach(d => {
    const e = docData(d)
    Object.keys(e.splits || {}).forEach(uid => {
      counts[uid] = (counts[uid] || 0) + 1
    })
  })
  return counts
}

/**
 * 從所有支出（+ 結清紀錄、收入）重算 memberBalances
 * 收入是反向的支出：分得者 +splits、收款者 -received
 */
export const computeMemberBalances = (
  memberUids: Uid[],
  expenseDocs: DocOrData<Pick<Expense, 'payments' | 'splits'>>[],
  settlementDocs: DocOrData<Settlement>[] = [],
  incomeDocs: DocOrData<Pick<Income, 'received' | 'splits'>>[] = [],
) => {
  const balances: AmountMap = {}
  memberUids.forEach(uid => { balances[uid] = 0 })
  expenseDocs.forEach(d => {
    const e = docData(d)
    Object.entries(e.payments || {}).forEach(([uid, amt]) => {
      balances[uid] = (balances[uid] || 0) + amt
    })
    Object.entries(e.splits || {}).forEach(([uid, amt]) => {
      balances[uid] = (balances[uid] || 0) - amt
    })
  })
  settlementDocs.forEach(d => {
    const s = docData(d)
    balances[s.from] = (balances[s.from] || 0) + s.amount
    balances[s.to] = (balances[s.to] || 0) - s.amount
  })
  incomeDocs.forEach(d => {
    const i = docData(d)
    Object.entries(i.received || {}).forEach(([uid, amt]) => {
      balances[uid] = (balances[uid] || 0) - amt
    })
    Object.entries(i.splits || {}).forEach(([uid, amt]) => {
      balances[uid] = (balances[uid] || 0) + amt
    })
  })
  return balances
}

// 贊助存在 incomes 集合（isSponsorship: true），餘額照收入算，但不算收入（不進總收入、淨支出與預算）
export const realIncomes = <T extends Pick<Income, 'isSponsorship'>>(incomeDocs: DocOrData<T>[]) => incomeDocs.filter(d => !docData(d).isSponsorship)

/**
 * 從所有支出（+ 結清紀錄、收入）重算群組彙總欄位：
 * totalAmount、totalExpenses、memberBalances、memberExpenseCounts、totalIncome、incomeCount、categoryTotals
 * totalAmount 維持純支出；收入另計於 totalIncome／incomeCount
 */
export const computeGroupAggregates = (
  memberUids: Uid[],
  expenseDocs: DocOrData<Pick<Expense, 'payments' | 'splits' | 'amount' | 'category'>>[],
  settlementDocs: DocOrData<Settlement>[] = [],
  incomeDocs: DocOrData<Pick<Income, 'received' | 'splits' | 'amount' | 'isSponsorship'>>[] = [],
) => ({
  totalAmount: expenseDocs.reduce((sum, d) => sum + docData(d).amount, 0),
  totalExpenses: expenseDocs.length,
  memberBalances: computeMemberBalances(memberUids, expenseDocs, settlementDocs, incomeDocs),
  memberExpenseCounts: computeMemberExpenseCounts(expenseDocs),
  totalIncome: realIncomes(incomeDocs).reduce((sum, d) => sum + docData(d).amount, 0),
  incomeCount: realIncomes(incomeDocs).length,
  categoryTotals: sumByBudgetCategory(expenseDocs), // 各內建支出分類的加總（分類預算用），與收入、贊助無關
})
