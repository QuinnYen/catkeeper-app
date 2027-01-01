// 發票存摺金鑰與測試讀取的後端呼叫（functions/invoice.ts 的 invoiceAction）。
import { apiFetch } from './apiFetch'
import { auth } from '../config/firebase'

const url = () => import.meta.env.VITE_TOKEN_EXCHANGE_URL?.replace('/lineLogin', '/invoiceAction')
export const canUseInvoice = () => !!url()

export interface InvoiceStatus { saved: boolean; last4?: string }
export interface InvoiceTestResult { periods: { period: string; count: number; latest: string | null }[]; fields: string[] }

const call = async <T>(body: Record<string, unknown>): Promise<T> => {
  const idToken = await auth.currentUser!.getIdToken()
  const res = await apiFetch(url()!, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? 'internal_error')
  return json as T
}

export const invoiceStatus = () => call<InvoiceStatus>({ action: 'status' })
export const saveInvoiceKey = (key: string) => call<InvoiceStatus>({ action: 'save', key })
export const deleteInvoiceKey = () => call<InvoiceStatus>({ action: 'delete' })
export const testInvoice = () => call<InvoiceTestResult>({ action: 'test' })
