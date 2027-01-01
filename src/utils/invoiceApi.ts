// 發票存摺金鑰、測試讀取與發票清單的後端呼叫（functions/invoice.ts 的 invoiceAction）。
import { apiFetch } from './apiFetch'
import { auth } from '../config/firebase'
import type { Invoice } from '../features/invoice/match'

const url = () => import.meta.env.VITE_TOKEN_EXCHANGE_URL?.replace('/lineLogin', '/invoiceAction')
export const canUseInvoice = () => !!url()

export interface InvoiceKey { id: string; name: string; last4: string; expiresAt: number }
export interface InvoiceKeys { keys: InvoiceKey[] }
export interface InvoiceTestResult { periods: { period: string; count: number; latest: string | null }[]; fields: string[] }
export interface InvoiceList { invoices: Invoice[]; failures: { name: string; error: string }[] }

const call = async <T>(body: Record<string, unknown>): Promise<T> => {
  const idToken = await auth.currentUser!.getIdToken()
  const res = await apiFetch(url()!, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? 'internal_error')
  return json as T
}

export const invoiceStatus = () => call<InvoiceKeys>({ action: 'status' })
export const saveInvoiceKey = (name: string, key: string, days: number) => call<InvoiceKeys>({ action: 'save', name, key, days })
export const deleteInvoiceKey = (id: string) => call<InvoiceKeys>({ action: 'delete', id })
export const testInvoice = (id: string) => call<InvoiceTestResult>({ action: 'test', id })
export const listInvoices = (month: string) => call<InvoiceList>({ action: 'list', month })
