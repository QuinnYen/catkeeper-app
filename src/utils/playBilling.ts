// Google Play 內購（只在 Google Play 的 TWA 版使用，見 utils/twa.ts）：
// 用 Digital Goods API 查商品價格與已購買項目，用 Payment Request API 發起購買，買到的「購買代碼」送雲端函式 redeemPlayPurchase 驗證並升級。
// 說明見 私有文件（project-notes）的 Play 內購。Digital Goods API 只有 Chrome（101 以上）有，TWA 落到其他瀏覽器時不能買。
// 與瀏覽器 API 有關的部分都由呼叫端注入，方便單元測試。
import { isTwa } from './twa.ts'

export const PLAY_PRODUCT_ID = 'pro_unlock_100'
export const PLAY_BILLING_URL = 'https://play.google.com/billing'

export interface DigitalGoodsItem { itemId: string; title?: string; price: { currency: string; value: string } }
export interface DigitalGoodsPurchase { itemId: string; purchaseToken: string }
export interface DigitalGoodsService {
  getDetails: (ids: string[]) => Promise<DigitalGoodsItem[]>
  listPurchases: () => Promise<DigitalGoodsPurchase[]>
}
export interface PaymentResponseLike { details: { purchaseToken?: string }; complete: (result: 'success' | 'fail') => Promise<void> }
export type PaymentRequestFactory = (methods: { supportedMethods: string; data: { sku: string } }[], details: { total: { label: string; amount: { currency: string; value: string } } }) => { show: () => Promise<PaymentResponseLike> }

declare global {
  interface Window { getDigitalGoodsService?: (provider: string) => Promise<DigitalGoodsService> }
}

/** 這個環境能不能用 Play 內購：要在 TWA 裡，且瀏覽器有 Digital Goods API */
export const isPlayBillingAvailable = () => typeof window !== 'undefined' && isTwa() && typeof window.getDigitalGoodsService === 'function'

export const getDigitalGoods = () => window.getDigitalGoodsService!(PLAY_BILLING_URL)

/** 查商品；Play Console 還沒建好商品時回傳 null */
export const loadProduct = async (service: DigitalGoodsService) => (await service.getDetails([PLAY_PRODUCT_ID]))[0] ?? null

/** 價格顯示：Play 給的是金額字串與幣別代碼 */
export const formatPrice = ({ currency, value }: { currency: string; value: string }, locale?: string) => {
  try { return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(Number(value)) } catch { return `${currency} ${value}` }
}

/**
 * 購買並兌換。先看 Play 上是否已經買過（換手機、重新安裝、換貓掌櫃帳號都會遇到），買過就直接拿那個代碼去兌換，不再扣款；
 * 沒買過才跳出 Play 的付款畫面。redeem 失敗時通知 Play 付款失敗（購買代碼仍在 Play，之後重按會走「已購買」那條路補兌換）。
 * 回傳 'purchased'（剛買）或 'restored'（原本就買過）。使用者取消付款時 show() 會丟 AbortError，原樣往外丟，由呼叫端靜默處理。
 */
export const buyAndRedeem = async ({ service, product, createRequest, redeem }: { service: DigitalGoodsService; product: DigitalGoodsItem; createRequest: PaymentRequestFactory; redeem: (purchaseToken: string) => Promise<unknown> }) => {
  const owned = (await service.listPurchases()).find((p) => p.itemId === PLAY_PRODUCT_ID)
  if (owned) {
    await redeem(owned.purchaseToken)
    return 'restored' as const
  }
  const response = await createRequest([{ supportedMethods: PLAY_BILLING_URL, data: { sku: PLAY_PRODUCT_ID } }], { total: { label: product.title || PLAY_PRODUCT_ID, amount: product.price } }).show()
  try {
    const token = response.details.purchaseToken
    if (!token) throw new Error('no_purchase_token')
    await redeem(token)
    await response.complete('success')
  } catch (e) {
    await response.complete('fail').catch(() => {})
    throw e
  }
  return 'purchased' as const
}

// 伺服器錯誤代碼 → i18n 後綴（support.play.err.<kind>）；使用者自己取消付款不算錯誤（isUserCancel）
const KIND_BY_CODE: Record<string, string> = {
  purchase_pending: 'pending',
  purchase_already_used: 'used',
  rate_limited: 'rate',
  network: 'network',
  timeout: 'network',
}
export const playErrorKey = (code: string) => `support.play.err.${KIND_BY_CODE[code] ?? 'generic'}`
export const isUserCancel = (e: unknown) => (e as { name?: string } | null)?.name === 'AbortError'
