// 收據辨識結果 → 逐項分帳表單：純函式，方便單元測試。辨識結果（receipt）已由雲端函式整理過格式，這裡再依表單限制處理。
import { ITEMS_MAX, ITEM_NAME_MAX } from './expenseHelpers.ts'

// 雲端函式整理過的收據辨識結果（只列這裡用到的欄位，皆為選填）
export interface ReceiptItem {
  amount: number
  name?: string
  nameLocal?: string
  nameZh?: string
}

export interface Receipt {
  merchant?: string | null
  date?: string | null
  currency?: string | null
  category?: string | null
  discount?: number | null
  tax?: number | null
  serviceFee?: number | null
  total?: number | null
  mergedDiscounts?: number
  items?: ReceiptItem[]
}

export interface ScanFieldsContext {
  title?: string
  expenseDate?: string
  currency?: string
  supportedCurrencies: string[]
  today: string
  maxTitle?: number
  overwriteDateCurrency?: boolean
  category?: string
  categories?: string[]
  customCategory?: boolean
}

/**
 * 辨識出的店名、日期、幣別要填到表單上方欄位時的決策（純函式，方便測試）。
 * - 項目名稱：只在目前是空白時填店名（截到 maxTitle 字），不蓋掉使用者輸入
 * - 日期：只在 overwriteDateCurrency 且收據日期有效、不是未來時才換；保留原本的時間部分
 * - 類別：只在 overwriteDateCurrency、不是自訂類別、辨識出的類別在清單內且與目前不同時才換
 * - 幣別：只在 overwriteDateCurrency、收據幣別在支援清單且與目前不同時才切換
 * 回傳要設定的值（沒有要改的欄位就沒有該 key）。
 */
export const planScanFields = ({ merchant, date, currency: detected, category: detectedCategory }: Pick<Receipt, 'merchant' | 'date' | 'currency' | 'category'>, { title, expenseDate, currency, supportedCurrencies, today, maxTitle = 20, overwriteDateCurrency = true, category, categories = [], customCategory = false }: ScanFieldsContext) => {
  const plan: { title?: string; expenseDate?: string; currency?: string; category?: string } = {}
  const name = (merchant || '').trim()
  if (name && !(title || '').trim()) plan.title = name.slice(0, maxTitle)
  if (overwriteDateCurrency) {
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today && date !== (expenseDate || '').slice(0, 10)) {
      plan.expenseDate = `${date}${(expenseDate || '').slice(10)}`
    }
    if (detected && detected !== currency && supportedCurrencies.includes(detected)) plan.currency = detected
    // 類別：使用者正在輸入自訂類別時不動；編輯舊帳（overwriteDateCurrency 為 false）也不動
    if (!customCategory && detectedCategory && detectedCategory !== category && categories.includes(detectedCategory)) plan.category = detectedCategory
  }
  return plan
}

const cents = (v: unknown) => Math.round((Number(v) || 0) * 100)

/**
 * 把辨識結果轉成表單要用的品項與稅服務費。
 * - 品項名稱優先用翻成 App 語言的名稱（nameLocal；相容舊欄位 nameZh），截到 ITEM_NAME_MAX 字
 * - 折扣：雲端已把商品底下的折扣併入商品，整單折扣放在 receipt.discount；舊版回傳若仍有負數行，一併算進整單折扣
 * - feeAmount＝稅金＋服務費－整單折扣（可為負數；預設依品項比例分攤，使用者可再改）
 * - 對不上收據總計時，差額併進 feeAmount（adjusted 為併入的差額），讓合計等於收據總計
 * - mismatch：品項小計＋稅服務費與收據總計差距超過 max(1, 總計 1%)；收據沒有總計時不比對
 */
export const receiptToForm = (receipt: Receipt | null | undefined) => {
  const items: { name: string; amount: string }[] = []
  let discountCents = cents(receipt?.discount)
  let truncated = false
  for (const it of receipt?.items ?? []) {
    if (!(it.amount > 0)) { if (it.amount < 0) discountCents += cents(-it.amount); continue }
    if (items.length >= ITEMS_MAX) { truncated = true; continue }
    items.push({ name: (it.nameLocal || it.nameZh || it.name || '').slice(0, ITEM_NAME_MAX), amount: String(it.amount) })
  }
  let feeCents = cents(receipt?.tax) + cents(receipt?.serviceFee) - discountCents
  const itemsCents = items.reduce((sum, it) => sum + cents(it.amount), 0)
  const totalCents = receipt?.total == null ? null : cents(receipt.total)
  const tolerance = totalCents == null ? 0 : Math.max(100, Math.round(totalCents * 0.01))
  let mismatch = totalCents != null && Math.abs(itemsCents + feeCents - totalCents) > tolerance
  // 對不上時以收據總計為準，把差額併進稅服務費欄（免稅、含稅價與未稅價混印等收據上沒列成明細的調整）。
  let adjusted = 0
  if (mismatch && totalCents! > 0) {
    adjusted = totalCents! - itemsCents - feeCents
    feeCents = totalCents! - itemsCents
    mismatch = false
  }
  return {
    items,
    feeAmount: feeCents !== 0 ? String(feeCents / 100) : '',
    discount: discountCents / 100,
    adjusted: adjusted / 100,
    mergedDiscounts: receipt?.mergedDiscounts ?? 0,
    truncated,
    mismatch,
    currency: receipt?.currency ?? null,
    merchant: receipt?.merchant ?? null,
    date: receipt?.date ?? null,
    category: receipt?.category ?? null,
  }
}
