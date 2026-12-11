// 共用外殼的側欄要高亮哪一項（P30）：由網址算出所屬功能。回傳 'home' | 'ledger' | 'split' | 'goals' | 'fx' | null（設定、客服、合併等不屬於任何功能）。
import { ROUTES } from '../routes.ts'

export type NavSection = 'home' | 'ledger' | 'split' | 'goals' | 'fx'

const under = (p: string, base: string) => p === base || p.startsWith(`${base}/`)

export const navSectionOf = (pathname: string): NavSection | null => {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  if (p === ROUTES.home) return 'home'
  if (under(p, ROUTES.ledger)) return 'ledger'
  if (under(p, ROUTES.fx)) return 'fx'
  if (under(p, ROUTES.savings)) return 'goals'
  if (p === ROUTES.split || under(p, '/group') || p === ROUTES.create || p === ROUTES.paymentMethods || p === ROUTES.spendMethods) return 'split'
  return null
}
