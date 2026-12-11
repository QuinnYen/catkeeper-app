import type { TimestampLike } from './group.ts'

export type { TFn } from './i18n.ts'

export type ProviderKind = 'app' | 'bank' | 'custom'

/** 收款方式的供應商設定（config/paymentProviders.ts 的 PROVIDERS） */
export interface Provider {
  id: string
  region: string
  kind: ProviderKind
  name?: string
  nameKey?: string
  valueLabelKey?: string
  placeholder?: string
  placeholderKey?: string
  hintKey?: string
  invalidKey?: string
  displayKey?: string
  parse?: (raw: string) => string
  openUrl?: (value: string) => string
}

/** users/{uid}/paymentMethods 的一筆（含畫面上用到的欄位） */
export interface PaymentMethod {
  providerId: string
  value?: string
  bankCode?: string
  customName?: string
  qr?: string
  /** 舊資料可能有的備註名稱 */
  label?: string
  isPublic?: boolean
  order?: number
  createdAt?: TimestampLike & { toMillis?: () => number }
}

export interface Bank {
  code: string
  name: string
}
