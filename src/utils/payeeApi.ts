import { apiFetch } from './apiFetch'
import { auth } from '../config/firebase'
import type { PaymentMethod } from '../types/payment.ts'

// 雲端函式回傳的收款方式（含文件 id 與選填的標籤）
export type PayeeMethod = PaymentMethod & { id: string; label?: string }

const GET_PAYEE_METHODS_URL = import.meta.env.VITE_TOKEN_EXCHANGE_URL?.replace('/lineLogin', '/getPayeeMethods')

// 收款人公開的收款方式（只有同一個群組的成員拿得到，由雲端函式驗證後代讀；Firestore rules 不讓別人直接讀）。
// 回傳 [{ id, providerId, value, label?, bankCode?, customName?, qr?, order? }]，已依收款人排的順序排列；失敗時丟出錯誤，呼叫端自己決定要不要忽略
export const fetchPayeeMethods = async (groupId: string, payeeUid: string): Promise<PayeeMethod[]> => {
  if (!GET_PAYEE_METHODS_URL) throw new Error('get_payee_methods_url_not_configured')
  const idToken = await auth.currentUser!.getIdToken()
  const res = await apiFetch(GET_PAYEE_METHODS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ groupId, payeeUid }),
  })
  if (!res.ok) throw new Error(`getPayeeMethods ${res.status}`)
  return (await res.json()).methods ?? []
}
