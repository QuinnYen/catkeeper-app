// Google Play 內購（只用在 Google Play 的 TWA 版）：前端用 Digital Goods API 買到商品後，把購買代碼（purchase token）送來，
// 這裡向 Google Play Developer API 驗證，通過就把使用者升級（見 私有文件（project-notes））。
// 流程：驗證（Google）→ 交易（一個代碼只能綁一個帳號、升權限、記錄）→ 確認購買（acknowledge；三天內沒確認 Google 會自動退款）。
// 先升權限再確認：確認失敗時使用者重送同一個代碼會冪等地補確認。
// 所有對外的 fetch 與 Firestore 都由呼叫端注入，方便測試；HTTP 端點（redeemPlayPurchase）在 index.ts。
import { createHash } from 'node:crypto'
import type { Firestore } from 'firebase-admin/firestore'
import { MergeError } from './bind.ts'
import { normalizeRole, isUpgrade } from './plan.ts'
import type { Role } from './plan.ts'

export const PLAY_PACKAGE = 'org.catkeeper.app'
// Play Console 的商品 ID → 買到的權限。商品是一次性、永久有效的非消耗型商品
export const PLAY_PRODUCTS: Record<string, Role> = { pro_unlock_100: 'paid' }
export const PLAY_SCOPE = 'https://www.googleapis.com/auth/androidpublisher'
const API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications'
// 購買代碼約 150～200 字元；上限放寬一些，擋掉明顯不對的輸入
const MAX_TOKEN_LENGTH = 1000

type Fetch = typeof fetch

// purchases.products 的回應（只列用到的欄位）。purchaseState：0 已購買、1 已取消、2 處理中；acknowledgementState：0 未確認、1 已確認
export interface ProductPurchase { purchaseState?: number; acknowledgementState?: number; orderId?: string; purchaseTimeMillis?: string }

/** 購買代碼的文件 id：雜湊（代碼很長且含特殊字元，不適合當 id） */
export const purchaseDocId = (purchaseToken: string) => createHash('sha256').update(purchaseToken).digest('hex')

/** 整理輸入：商品要在對照表內、代碼要是長度合理的字串。不合法丟 MergeError（不呼叫 Google） */
export const parsePurchaseRequest = (body: { productId?: unknown; purchaseToken?: unknown } | null | undefined) => {
  const productId = body?.productId
  const purchaseToken = body?.purchaseToken
  if (typeof productId !== 'string' || !Object.hasOwn(PLAY_PRODUCTS, productId)) throw new MergeError('product_invalid', 400)
  if (typeof purchaseToken !== 'string' || purchaseToken.length === 0 || purchaseToken.length > MAX_TOKEN_LENGTH) throw new MergeError('purchase_invalid', 400)
  return { productId, purchaseToken }
}

const playUrl = (productId: string, purchaseToken: string) => `${API}/${PLAY_PACKAGE}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`

/** 向 Google 查這筆購買。找不到（代碼是假的或不屬於這個 App）回 purchase_invalid，其餘失敗回 play_unavailable（可重試） */
export const fetchPurchase = async ({ productId, purchaseToken, accessToken, fetchFn = fetch }: { productId: string; purchaseToken: string; accessToken: string; fetchFn?: Fetch }) => {
  const res = await fetchFn(playUrl(productId, purchaseToken), { headers: { Authorization: `Bearer ${accessToken}` } })
  if (res.status === 400 || res.status === 404 || res.status === 410) throw new MergeError('purchase_invalid', 400)
  if (!res.ok) throw new MergeError('play_unavailable', 502)
  return (await res.json()) as ProductPurchase
}

/** 確認購買（acknowledge） */
export const acknowledgePurchase = async ({ productId, purchaseToken, accessToken, fetchFn = fetch }: { productId: string; purchaseToken: string; accessToken: string; fetchFn?: Fetch }) => {
  const res = await fetchFn(`${playUrl(productId, purchaseToken)}:acknowledge`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, body: '{}' })
  if (!res.ok) throw new MergeError('play_unavailable', 502)
}

/** 這筆購買能不能兌換（純函式）：已購買才行；處理中與已取消各有錯誤代碼 */
export const checkPurchaseState = (purchase: ProductPurchase) => {
  if (purchase.purchaseState === 2) throw new MergeError('purchase_pending', 409)
  if (purchase.purchaseState !== 0) throw new MergeError('purchase_invalid', 400)
}

/**
 * 兌換一筆 Play 購買。成功回傳 { role }（使用者目前的權限；已經比購買的權限高時不降級）。
 * 同一個帳號重送同一個代碼是冪等的；不同帳號用同一個代碼丟 purchase_already_used（409）。
 */
export const redeemPlayPurchase = async (
  db: Firestore,
  { uid, body, getAccessToken, fetchFn = fetch, nowMs = Date.now() }: { uid: string; body: { productId?: unknown; purchaseToken?: unknown } | null | undefined; getAccessToken: () => Promise<string>; fetchFn?: Fetch; nowMs?: number },
) => {
  const { productId, purchaseToken } = parsePurchaseRequest(body)
  const accessToken = await getAccessToken()
  const purchase = await fetchPurchase({ productId, purchaseToken, accessToken, fetchFn })
  checkPurchaseState(purchase)

  const recordRef = db.doc(`playPurchases/${purchaseDocId(purchaseToken)}`)
  const planRef = db.doc(`plans/${uid}`)
  const target = PLAY_PRODUCTS[productId]
  const { role } = await db.runTransaction(async (tx) => {
    const [recordSnap, planSnap] = await Promise.all([tx.get(recordRef), tx.get(planRef)])
    if (recordSnap.exists && recordSnap.data()?.uid !== uid) throw new MergeError('purchase_already_used', 409)
    const current = normalizeRole(planSnap.exists ? planSnap.data()?.role : null)
    if (!recordSnap.exists) tx.set(recordRef, { uid, productId, orderId: purchase.orderId ?? null, purchaseTimeMs: Number(purchase.purchaseTimeMillis) || null, createdAtMs: nowMs })
    if (!isUpgrade(current, target)) return { role: current }
    tx.set(planRef, { role: target, updatedAt: new Date(nowMs), updatedBy: 'play' })
    return { role: target }
  })

  if (purchase.acknowledgementState === 0) await acknowledgePurchase({ productId, purchaseToken, accessToken, fetchFn })
  return { role }
}

// ---- 退款降級 ----
// Google 沒有即時通知就退款的辦法（要另外設 Pub/Sub），所以每天排程讀「已撤銷購買」清單（退款、拒付都會出現），
// 把對應帳號的權限從 paid 降回 free。只處理權限仍是這次購買給的（updatedBy 為 play）：之後被管理員或邀請碼升過的人不動。
const VOID_WINDOW_MS = 7 * 24 * 3600 * 1000
const MAX_PAGES = 20

export interface VoidedPurchase { purchaseToken?: string; voidedTimeMillis?: string }

/** 查最近一段時間內被撤銷的購買（自動翻頁）。失敗丟 play_unavailable，整批下次再來 */
export const fetchVoidedPurchases = async ({ accessToken, sinceMs, fetchFn = fetch }: { accessToken: string; sinceMs: number; fetchFn?: Fetch }) => {
  const out: VoidedPurchase[] = []
  let pageToken = ''
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = `${API}/${PLAY_PACKAGE}/purchases/voidedpurchases?startTime=${sinceMs}&maxResults=100${pageToken ? `&token=${encodeURIComponent(pageToken)}` : ''}`
    const res = await fetchFn(url, { headers: { Authorization: `Bearer ${accessToken}` } })
    if (!res.ok) throw new MergeError('play_unavailable', 502)
    const body = (await res.json()) as { voidedPurchases?: VoidedPurchase[]; tokenPagination?: { nextPageToken?: string } }
    out.push(...(body.voidedPurchases ?? []))
    pageToken = body.tokenPagination?.nextPageToken ?? ''
    if (!pageToken) break
  }
  return out
}

/**
 * 每日清掃：把已撤銷的購買標記並降級。回傳 { voided, downgraded }。
 * 冪等：記錄上已有 voidedAtMs 的略過；找不到記錄的（不是透過這個系統兌換的）也略過。
 */
export const sweepVoidedPurchases = async (db: Firestore, { getAccessToken, fetchFn = fetch, nowMs = Date.now() }: { getAccessToken: () => Promise<string>; fetchFn?: Fetch; nowMs?: number }) => {
  const voided = await fetchVoidedPurchases({ accessToken: await getAccessToken(), sinceMs: nowMs - VOID_WINDOW_MS, fetchFn })
  let marked = 0
  let downgraded = 0
  for (const v of voided) {
    if (!v.purchaseToken) continue
    const recordRef = db.doc(`playPurchases/${purchaseDocId(v.purchaseToken)}`)
    const result = await db.runTransaction(async (tx) => {
      const recordSnap = await tx.get(recordRef)
      if (!recordSnap.exists || recordSnap.data()?.voidedAtMs) return 'skip'
      const uid = recordSnap.data()!.uid as string
      const planRef = db.doc(`plans/${uid}`)
      const planSnap = await tx.get(planRef)
      tx.update(recordRef, { voidedAtMs: Number(v.voidedTimeMillis) || nowMs })
      const plan = planSnap.data()
      if (planSnap.exists && normalizeRole(plan?.role) === 'paid' && plan?.updatedBy === 'play') {
        tx.set(planRef, { role: 'free', updatedAt: new Date(nowMs), updatedBy: 'play-void' })
        return 'downgraded'
      }
      return 'marked'
    })
    if (result !== 'skip') marked++
    if (result === 'downgraded') downgraded++
  }
  return { voided: marked, downgraded }
}
