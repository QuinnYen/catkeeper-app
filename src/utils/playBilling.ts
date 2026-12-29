// Google Play 內購（只在 Google Play 的 TWA 版使用，見 utils/twa.ts）：付款由 App 的原生畫面處理（android/native/PurchaseActivity.java），
// 不靠瀏覽器功能，所以任何瀏覽器都能買。網頁用 intent 網址叫起它，它付款完回到 /support#playToken=…（或 #playError=…），
// 網頁再把購買代碼送雲端函式 redeemPlayPurchase 驗證並升級。說明見 私有文件（project-notes）的 Play 內購。

export const PLAY_PRODUCT_ID = 'pro_unlock_100'
/** 叫起原生購買畫面；指定套件名稱，只有貓掌櫃 App 會接。要在使用者點按時前往 */
export const PURCHASE_URL = 'intent://purchase#Intent;scheme=catkeeper;package=org.catkeeper.app;end'
/** 恢復購買：同一個原生畫面，只查 Play 上有沒有買過，不會跳付款 */
export const RESTORE_URL = 'intent://restore#Intent;scheme=catkeeper;package=org.catkeeper.app;end'

const PRICE_KEY = 'cs-play-price'
type PriceStorage = Pick<Storage, 'getItem' | 'setItem'>

/** App 啟動網址帶的 Play 價格（?playPrice=，見 android/native/PriceCache.java）記下來，站內導覽後網址上就沒有了。要在任何改網址的動作之前呼叫 */
export const capturePlayPrice = (search: string, storage?: PriceStorage) => {
  const price = new URLSearchParams(search).get('playPrice')
  if (!price) return
  try { (storage ?? localStorage).setItem(PRICE_KEY, price) } catch { /* 存不了就只是按鈕不顯示金額 */ }
}

/** 按鈕要顯示的價格（含幣別符號）；App 還沒查到（剛安裝第一次開啟、舊版 App）回 null */
export const getPlayPrice = (storage?: PriceStorage) => {
  try { return (storage ?? localStorage).getItem(PRICE_KEY) } catch { return null }
}

/** 讀原生畫面帶回來的結果（location.hash）；不是購買結果就回 null */
export const parsePlayReturn = (hash: string): { token: string } | { error: string } | null => {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const token = params.get('playToken')
  if (token) return { token }
  const error = params.get('playError')
  return error ? { error } : null
}

// 錯誤代碼（伺服器的，或原生畫面的 billing_N、no_product、disconnected）→ i18n 後綴（support.play.err.<kind>）
const KIND_BY_CODE: Record<string, string> = {
  purchase_pending: 'pending',
  not_owned: 'notOwned',
  purchase_already_used: 'used',
  rate_limited: 'rate',
  network: 'network',
  timeout: 'network',
  no_product: 'billing',
  disconnected: 'billing',
}
export const playErrorKey = (code: string) => `support.play.err.${KIND_BY_CODE[code] ?? (code.startsWith('billing_') ? 'billing' : 'generic')}`
