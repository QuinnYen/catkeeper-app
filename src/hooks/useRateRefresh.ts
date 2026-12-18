// 匯率表的更新時機（P19 離線）：App 啟動、回到前景、離線轉上線、前景期間每 30 分鐘各檢查一次；
// 本機的表在新鮮期（6 小時，見 config/rateStore.ts）內不會連網，離線時什麼都不做。active 為 false（沒登入）時不抓。
import { useEffect } from 'react'
import { refreshRates } from '../config/currencies'

const POLL_MS = 30 * 60 * 1000

const useRateRefresh = (active: boolean) => {
  useEffect(() => {
    if (!active) return undefined
    refreshRates()
    const onVisible = () => { if (document.visibilityState === 'visible') refreshRates() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', refreshRates)
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refreshRates() }, POLL_MS)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', refreshRates)
      clearInterval(timer)
    }
  }, [active])
}

export default useRateRefresh
