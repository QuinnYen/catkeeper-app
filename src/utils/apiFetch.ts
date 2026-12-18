// 呼叫雲端函式的 fetch：離線時直接丟出 OfflineError（各畫面統一顯示「需要網路」），不等瀏覽器的網路逾時。
// 在線上但連不上（fetch 丟 TypeError）時，若此時裝置已經離線也轉成 OfflineError；其他錯誤原樣丟出。
export class OfflineError extends Error {
  constructor() { super('offline') }
}

export const isOfflineError = (e: unknown): e is OfflineError => e instanceof OfflineError

export const apiFetch = async (input: string, init?: RequestInit, { online = () => navigator.onLine, fetchFn = fetch }: { online?: () => boolean; fetchFn?: typeof fetch } = {}): Promise<Response> => {
  if (!online()) throw new OfflineError()
  try {
    return await fetchFn(input, init)
  } catch (e) {
    if (!online()) throw new OfflineError()
    throw e
  }
}
