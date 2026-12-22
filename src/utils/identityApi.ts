// 身分綁定與合併的 API 呼叫：雲端函式 listIdentities、bindIdentity、executeMerge、unbindIdentity（見 私有文件（project-notes））。
// 網址由 VITE_TOKEN_EXCHANGE_URL（lineLogin 的網址）把結尾換掉推算，與其他雲端函式一致。

export class ApiError extends Error {
  code: string
  status: number
  data: unknown
  constructor(code: string, status: number, data: unknown) {
    super(code)
    this.code = code
    this.status = status
    this.data = data
  }
}

export const apiUrl = (name: string, base?: string | null) => (base ? base.replace('/lineLogin', `/${name}`) : null)

// baseUrl、fetchFn 可注入，測試用；預設是環境變數與瀏覽器的 fetch
// timeoutMs：請求（含讀取回應）超過這個時間就放棄並丟出 timeout，避免畫面永遠停在「處理中」
export const createIdentityApi = ({ baseUrl = import.meta.env?.VITE_TOKEN_EXCHANGE_URL, fetchFn = (...a: Parameters<typeof fetch>) => fetch(...a), timeoutMs = 20000 }: { baseUrl?: string; fetchFn?: typeof fetch; timeoutMs?: number } = {}) => {
  const call = async (name: string, idToken: string | null, body: unknown = {}) => {
    const url = apiUrl(name, baseUrl)
    if (!url) throw new ApiError('not_configured', 0, null)
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; controller.abort() }, timeoutMs)
    try {
      let res: Response
      try {
        res = await fetchFn(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(idToken && { Authorization: `Bearer ${idToken}` }) },
          body: JSON.stringify(body),
          signal: controller.signal,
        })
      } catch {
        throw new ApiError(timedOut ? 'timeout' : 'network', 0, null)
      }
      const data = await res.json().catch(() => null)
      if (timedOut) throw new ApiError('timeout', 0, null)
      if (!res.ok) throw new ApiError(data?.error ?? `http_${res.status}`, res.status, data)
      return data
    } finally {
      clearTimeout(timer)
    }
  }
  return {
    listIdentities: (idToken: string) => call('listIdentities', idToken),
    // proof：{ provider: 'google', idToken } | { provider: 'line', code, redirectUri } | { provider: 'line', liffIdToken }
    bindIdentity: (idToken: string, proof: unknown) => call('bindIdentity', idToken, proof),
    executeMerge: (idToken: string, mergeId: string, resolutions?: unknown) => call('executeMerge', idToken, { mergeId, resolutions }),
    unbindIdentity: (idToken: string, identityId: string) => call('unbindIdentity', idToken, { identityId }),
    // 在 LINE 內產生一次性連結碼（5 分鐘、單次），帶到外部瀏覽器兌換成同一個帳號的登入；兌換不需要登入
    createLinkCode: (idToken: string) => call('createLinkCode', idToken),
    redeemLinkCode: (code: string) => call('redeemLinkCode', null, { code }),
    // 兌換邀請碼，成功回傳 { role }（權限由 plans/{uid} 即時訂閱更新）
    redeemInviteCode: (idToken: string, code: string) => call('redeemInviteCode', idToken, { code }),
    // 兌換 Google Play 內購（TWA 版），成功回傳 { role }；見 utils/playBilling.ts
    redeemPlayPurchase: (idToken: string, productId: string, purchaseToken: string) => call('redeemPlayPurchase', idToken, { productId, purchaseToken }),
    // 管理員操作（邀請碼發放與管理、使用者權限），body 的 action 見 functions/adminOps.js
    adminAction: (idToken: string, body: unknown) => call('adminAction', idToken, body),
  }
}

export default createIdentityApi()
