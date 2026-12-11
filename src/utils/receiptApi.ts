// 收據辨識：把照片縮小後送到雲端函式 parseReceipt，回傳整理過的辨識結果。
// 關卡在伺服器端（登入非訪客、App Check、額度）；這裡只負責縮圖、帶上憑證、把錯誤代碼轉成畫面用的種類。
import { auth, getAppCheckToken } from '../config/firebase'
import type { Receipt } from './receiptImport.ts'

const PARSE_RECEIPT_URL = import.meta.env.VITE_TOKEN_EXCHANGE_URL?.replace('/lineLogin', '/parseReceipt')

export const canScanReceipt = () => !!PARSE_RECEIPT_URL

export class ReceiptScanError extends Error {
  kind: string
  status?: number
  constructor(kind: string, status?: number) {
    super(`parseReceipt ${kind}`)
    this.kind = kind
    this.status = status
  }
}

// 伺服器錯誤代碼 → 畫面種類（對應 i18n 的 items.scan.err.<kind>）
const KIND_BY_CODE: Record<string, string> = {
  quota_day: 'quotaDay',
  quota_month: 'quotaMonth',
  quota_global: 'quotaGlobal',
  quota_unavailable: 'busy',
  upstream_error: 'busy',
  unreadable: 'unreadable',
  blocked: 'unreadable',
  invalid_image_type: 'image',
  invalid_image: 'image',
  image_too_large: 'image',
  app_check_required: 'appCheck',
  app_check_invalid: 'appCheck',
  unauthenticated: 'auth',
}

const fileToBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result).split(',')[1] || '')
  reader.onerror = () => reject(new ReceiptScanError('image'))
  reader.readAsDataURL(blob)
})

/** 縮到長邊 1600px、約 1MB 內（收據文字要看得清楚，比存證用的縮圖大），轉 JPEG */
const shrink = async (file: File) => {
  const { default: imageCompression } = await import('browser-image-compression')
  return imageCompression(file, { maxSizeMB: 1, maxWidthOrHeight: 1600, useWebWorker: true, fileType: 'image/jpeg' })
}

/** lang：App 目前語言（zh-TW／en），雲端會把品項翻成這個語言 */
export const scanReceipt = async (file: File, lang: string): Promise<{ receipt: Receipt; remaining?: { day: number; month: number } }> => {
  if (!PARSE_RECEIPT_URL) throw new ReceiptScanError('unavailable')
  let data: string
  try {
    data = await fileToBase64(await shrink(file))
  } catch {
    throw new ReceiptScanError('image')
  }
  const [idToken, appCheckToken] = await Promise.all([auth.currentUser!.getIdToken(), getAppCheckToken()])
  if (!appCheckToken) throw new ReceiptScanError('appCheckClient') // 這台裝置拿不到 App Check token，不用送出去
  let res
  try {
    res = await fetch(PARSE_RECEIPT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
        'X-Firebase-AppCheck': appCheckToken,
      },
      body: JSON.stringify({ mimeType: 'image/jpeg', data, lang }),
      signal: AbortSignal.timeout(60000),
    })
  } catch {
    throw new ReceiptScanError('network')
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new ReceiptScanError(KIND_BY_CODE[body?.error as string] ?? 'busy', res.status)
  return { receipt: body.receipt, remaining: body.remaining }
}
