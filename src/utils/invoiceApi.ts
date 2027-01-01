// 發票存摺金鑰、測試讀取與發票清單的後端呼叫（functions/invoice.ts 的 invoiceAction）。
import { apiFetch } from './apiFetch'
import { auth } from '../config/firebase'
import type { Invoice } from '../features/invoice/match'

const url = () => import.meta.env.VITE_TOKEN_EXCHANGE_URL?.replace('/lineLogin', '/invoiceAction')
export const canUseInvoice = () => !!url()

export interface InvoiceKey { last4: string; expiresAt: number }
export interface InvoiceKeyStatus { key: InvoiceKey | null }
export interface InvoiceTestResult { periods: { period: string; count: number; latest: string | null }[]; fields: string[]; categories: string[] }
export interface InvoiceList { invoices: Invoice[] }

const call = async <T>(body: Record<string, unknown>): Promise<T> => {
  const idToken = await auth.currentUser!.getIdToken()
  const res = await apiFetch(url()!, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? 'internal_error')
  return json as T
}

export const invoiceStatus = () => call<InvoiceKeyStatus>({ action: 'status' })
export const saveInvoiceKey = (key: string, days: number) => call<InvoiceKeyStatus>({ action: 'save', key, days })
export const deleteInvoiceKey = () => call<InvoiceKeyStatus>({ action: 'delete' })
export const testInvoice = () => call<InvoiceTestResult>({ action: 'test' })
export const listInvoices = (month: string) => call<InvoiceList>({ action: 'list', month })
