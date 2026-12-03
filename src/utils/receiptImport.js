// 收據辨識結果 → 逐項分帳表單：純函式，方便單元測試。辨識結果（receipt）已由雲端函式整理過格式，這裡再依表單限制處理。
import { ITEMS_MAX, ITEM_NAME_MAX } from './expenseHelpers.js'

const cents = (v) => Math.round((Number(v) || 0) * 100)

/**
 * 把辨識結果轉成表單要用的品項與稅服務費。
 * - 品項名稱優先用繁體中文翻譯（nameZh），截到 ITEM_NAME_MAX 字
 * - 負數行（折扣）目前不支援，略過並計入 droppedNegative（會造成金額與收據總計不符，由 mismatch 提示）
 * - feeAmount＝稅金＋服務費（預設依品項比例分攤，使用者可再改）
 * - mismatch：品項小計＋稅服務費與收據總計差距超過 max(1, 總計 1%)；收據沒有總計時不比對
 */
export const receiptToForm = (receipt) => {
  const items = []
  let droppedNegative = 0
  let truncated = false
  for (const it of receipt?.items ?? []) {
    if (!(it.amount > 0)) { droppedNegative += 1; continue }
    if (items.length >= ITEMS_MAX) { truncated = true; continue }
    items.push({ name: (it.nameZh || it.name || '').slice(0, ITEM_NAME_MAX), amount: String(it.amount) })
  }
  const feeCents = cents(receipt?.tax) + cents(receipt?.serviceFee)
  const itemsCents = items.reduce((sum, it) => sum + cents(it.amount), 0)
  const totalCents = receipt?.total == null ? null : cents(receipt.total)
  const tolerance = totalCents == null ? 0 : Math.max(100, Math.round(totalCents * 0.01))
  const mismatch = totalCents != null && Math.abs(itemsCents + feeCents - totalCents) > tolerance
  return {
    items,
    feeAmount: feeCents > 0 ? String(feeCents / 100) : '',
    droppedNegative,
    truncated,
    mismatch,
    currency: receipt?.currency ?? null,
  }
}
