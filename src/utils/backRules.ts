// 手機「上一頁」的去向規則（只在 LINE 內建瀏覽器生效，見 components/BackGuard.tsx）。
// 回傳 null＝沒有規則，用系統預設；{ type: 'exit' }＝這一頁是功能區的根頁，再按返回要詢問是否離開；
// { type: 'to', path }＝返回要去的上一層。首頁（/home）只能靠首頁按鈕進入，所以任何頁面的返回都不會自動回到首頁。

import { ROUTES } from '../routes.ts'

// 功能區的根頁：入口、分帳列表、記帳、目標、匯率計算機（/ 只是轉到 /home 的入口，不算）
const ROOTS = new Set([ROUTES.home, ROUTES.split, ROUTES.ledger, ROUTES.savings, ROUTES.fx])

export type BackTarget = { type: 'exit' } | { type: 'to'; path: string }

export const backTarget = (pathname: string): BackTarget | null => {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (ROOTS.has(p)) return { type: 'exit' }
  if (p === ROUTES.fxTrips || p === ROUTES.fxSettings || p === ROUTES.fxCurrencies) return { type: 'to', path: ROUTES.fx }
  if (p === ROUTES.ledgerStats || p === ROUTES.ledgerSearch || p === ROUTES.ledgerInvoices || p === ROUTES.ledgerAccounts || p === ROUTES.ledgerSettings) return { type: 'to', path: ROUTES.ledger }
  if (/^\/ledger\/accounts\/[^/]+$/.test(p)) return { type: 'to', path: ROUTES.ledgerAccounts }
  if (/^\/ledger\/settings\/[^/]+$/.test(p)) return { type: 'to', path: ROUTES.ledgerSettings }
  if (/^\/savings\/[^/]+$/.test(p)) return { type: 'to', path: ROUTES.savings }
  if (p === ROUTES.adminInvites) return { type: 'to', path: ROUTES.settings }
  if (p === ROUTES.paymentMethods || p === ROUTES.spendMethods) return { type: 'to', path: ROUTES.split }
  if (p === ROUTES.fxTrash || /^\/fx\/trips\/[^/]+$/.test(p)) return { type: 'to', path: ROUTES.fxTrips }
  return null
}
