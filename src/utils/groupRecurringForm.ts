// 群組固定項目規則的表單 ↔ 規則文件轉換與驗證（純函式）。表單狀態與記帳頁相同（字串輸入、uid 為鍵的對照表），
// 這樣可直接用 PayerSplitFields 這兩張卡片。規則文件欄位見 私有文件（project-notes） 的 2.5.1。
import { scheduledDates } from './recurrenceDates.ts'
import { scheduleOf, RUN_CAP } from './groupRecurring.ts'
import { DEFAULT_INCOME_CATEGORIES, EDIT_EXPENSE_CATEGORIES } from '../config/expenseForm.js'
import type { Uid } from '../types/group.ts'
import type { GroupRecurringForm, GroupRecurringRule } from '../types/recurring.ts'

export const END_COUNT_MAX = 999
export const TITLE_MAX = 50

export const categoriesOf = (kind: string) => (kind === 'income' ? DEFAULT_INCOME_CATEGORIES : EDIT_EXPENSE_CATEGORIES)

const num = (v: unknown) => parseFloat(String(v)) || 0
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00`).getTime())
const mapOf = <T>(uids: Uid[], fn: (u: Uid) => T): Record<Uid, T> => Object.fromEntries(uids.map((u) => [u, fn(u)]))
const nonZero = (obj: Record<Uid, unknown>, uids: Uid[]): Record<Uid, number> => Object.fromEntries(uids.map((u): [Uid, number] => [u, num(obj[u])]).filter(([, v]) => v > 0))

/**
 * 表單初始值。rule 有值是編輯（已離開的成員從對照表丟掉），沒有是新增。
 * memberUids：目前成員；uid：目前使用者（新增時預設付款人）；today：預設起始日。
 */
export const initialForm = ({ memberUids, uid, baseCurrency, today, rule }: { memberUids: Uid[]; uid: Uid; baseCurrency: string; today: string; rule?: GroupRecurringRule | null }): GroupRecurringForm => {
  const inGroup = new Set(memberUids)
  const paidKeys = Object.keys(rule?.paidBy || {}).filter((u) => inGroup.has(u))
  const listed = new Set(rule?.splitType === 'custom' ? Object.keys(rule.customAmounts || {}) : (rule?.splitUids || []))
  const pick = (type: 'percentage' | 'custom', field: 'percentages' | 'customAmounts', fallback: string) => mapOf(memberUids, (u) => (rule?.splitType === type ? String(rule[field]?.[u] ?? '') : fallback))
  return {
    kind: rule?.kind ?? 'expense',
    title: rule?.title ?? '',
    category: rule?.category ?? EDIT_EXPENSE_CATEGORIES[0],
    currency: rule?.currency ?? baseCurrency,
    amount: rule ? String(rule.amount) : '',
    note: rule?.note ?? '',
    paidBy: paidKeys[0] ?? (inGroup.has(uid) ? uid : memberUids[0]),
    multiPayer: paidKeys.length > 1,
    payerAmounts: mapOf(memberUids, (u) => (paidKeys.length > 1 ? String(rule!.paidBy?.[u] ?? '') : '')),
    splitType: rule?.splitType ?? 'equal',
    subsetMembers: mapOf(memberUids, (u) => (rule?.splitType === 'subset' ? listed.has(u) : true)),
    shares: mapOf(memberUids, (u) => (rule?.splitType === 'shares' ? String(rule.shares?.[u] ?? '0') : '1')),
    percentages: pick('percentage', 'percentages', ''),
    customAmounts: pick('custom', 'customAmounts', ''),
    frequency: rule?.frequency ?? 'monthly',
    startDate: rule?.startDate ?? today,
    monthDay: rule?.monthDay ?? Math.min(Number(today.slice(8)), 28),
    endMode: rule?.endMode ?? 'never',
    endDate: rule?.endDate ?? '',
    endCount: rule?.endCount ? String(rule.endCount) : '',
    enabled: rule?.enabled ?? true,
  }
}

// 這張規則實際參與分攤的成員（給 PayerSplitFields 預覽用；不含「付款人不分攤」）
export const effectiveUidsOf = (form: GroupRecurringForm, memberUids: Uid[]) =>
  form.splitType === 'subset' ? memberUids.filter((u) => form.subsetMembers[u]) : memberUids

/** 驗證；回傳錯誤的 i18n 後綴（groupRecurring.err.<後綴>），沒問題回傳 null */
export const validateForm = (form: GroupRecurringForm, memberUids: Uid[]): string | null => {
  const amount = num(form.amount)
  if (!form.title.trim()) return 'name'
  if (!(amount > 0)) return 'amount'
  if (memberUids.length === 0) return 'members'
  if (form.multiPayer && Math.abs(memberUids.reduce((s, u) => s + num(form.payerAmounts[u]), 0) - amount) > 0.01) return 'payerSum'
  if (form.splitType === 'subset' && effectiveUidsOf(form, memberUids).length === 0) return 'subset'
  if (form.splitType === 'shares' && !(memberUids.reduce((s, u) => s + num(form.shares[u]), 0) > 0)) return 'shares'
  if (form.splitType === 'percentage' && Math.abs(memberUids.reduce((s, u) => s + num(form.percentages[u]), 0) - 100) > 0.01) return 'percentage'
  if (form.splitType === 'custom' && Math.abs(memberUids.reduce((s, u) => s + num(form.customAmounts[u]), 0) - amount) > 0.01) return 'custom'
  if (!isDate(form.startDate)) return 'date'
  if (form.endMode === 'date' && (!isDate(form.endDate) || form.endDate < form.startDate)) return 'endDate'
  if (form.endMode === 'count' && !(Number.isInteger(Number(form.endCount)) && Number(form.endCount) >= 1 && Number(form.endCount) <= END_COUNT_MAX)) return 'endCount'
  return null
}

/**
 * 表單 → 規則欄位（不含 createdBy、createdAt、generatedThrough 等系統欄位）。不適用的選填欄位值為 undefined，
 * 編輯時由呼叫端轉成刪除欄位。
 */
export const formToRule = (form: GroupRecurringForm, memberUids: Uid[]) => {
  const amount = num(form.amount)
  const type = form.splitType
  const paidBy = form.multiPayer ? nonZero(form.payerAmounts, memberUids) : { [form.paidBy]: amount }
  return {
    kind: form.kind,
    title: form.title.trim(),
    category: form.category,
    currency: form.currency,
    amount,
    note: form.note.trim() || undefined,
    paidBy,
    splitType: type,
    splitUids: type === 'subset' ? effectiveUidsOf(form, memberUids) : type === 'shares' ? Object.keys(nonZero(form.shares, memberUids)) : type === 'percentage' ? Object.keys(nonZero(form.percentages, memberUids)) : undefined,
    shares: type === 'shares' ? nonZero(form.shares, memberUids) : undefined,
    percentages: type === 'percentage' ? nonZero(form.percentages, memberUids) : undefined,
    customAmounts: type === 'custom' ? nonZero(form.customAmounts, memberUids) : undefined,
    frequency: form.frequency,
    startDate: form.startDate,
    monthDay: form.frequency === 'monthly' ? Number(form.monthDay) : undefined,
    endMode: form.endMode,
    endDate: form.endMode === 'date' ? form.endDate : undefined,
    endCount: form.endMode === 'count' ? Number(form.endCount) : undefined,
  }
}

/** 建立前預覽：起始日在過去時，儲存後會補入幾筆（超過 RUN_CAP 以 RUN_CAP + 1 表示「更多」） */
export const backfillCount = (form: GroupRecurringForm, today: string) => {
  if (!isDate(form.startDate) || form.startDate > today) return 0
  const rule = formToRule({ ...form, endMode: form.endMode === 'date' && !isDate(form.endDate) ? 'never' : form.endMode }, [])
  return scheduledDates(scheduleOf(rule), { after: null, upTo: today, limit: RUN_CAP + 1 }).length
}
