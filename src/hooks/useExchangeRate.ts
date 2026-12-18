import { useState, useEffect } from 'react'
import { fetchExchangeRateInfo } from '../config/currencies'
import { isExpired } from '../config/rateStore'

// 取得「1 from = ? to」的匯率（from、to 為貨幣代碼）。to 為空字串時不抓、視為 1。
// 另外回傳：rateFetchedAt（自動帶入的匯率是哪時候的表）、rateStale（這次連不上、用的是舊表，例如離線）、rateExpired（舊表超過 7 天，可能已過期）。
// savedRate: { currency, rate }，編輯既有消費時傳入；from 與它的幣別相同就沿用，不重新抓取
const useExchangeRate = (from: string, to: string, savedRate?: { currency: string; rate: number } | null) => {
  const key = `${from}>${to}`
  const [fetched, setFetched] = useState<{ key: string; rate: number | null; error?: boolean; fetchedAt?: number; stale?: boolean } | null>(null) // { key, rate, error?, fetchedAt?, stale? }
  const [manual, setManual] = useState<{ key: string; rate: number | null } | null>(null) // { key, rate }

  const usesSaved = savedRate?.currency === from
  const needsFetch = !!to && from !== to && !usesSaved

  useEffect(() => {
    if (!needsFetch) return
    let cancelled = false
    fetchExchangeRateInfo(from, to)
      .then(({ rate, fetchedAt, stale }) => { if (!cancelled) setFetched({ key, rate, fetchedAt, stale }) })
      .catch(() => { if (!cancelled) setFetched({ key, rate: null, error: true }) })
    return () => { cancelled = true }
  }, [needsFetch, from, to, key])

  // 只採用與目前幣別組合相符的結果，切換幣別時舊結果自動失效
  const manualHit = manual?.key === key ? manual : null
  const fetchedHit = needsFetch && fetched?.key === key ? fetched : null

  const rateLoading = needsFetch && !fetchedHit
  const rateError = !!fetchedHit?.error
  const rateManual = !!manualHit
  const rateFetchedAt = fetchedHit?.fetchedAt ?? null
  const rateStale = !!fetchedHit?.stale && !manualHit
  const rateExpired = rateStale && rateFetchedAt !== null && isExpired(rateFetchedAt, Date.now())

  let exchangeRate: number | null = null
  if (manualHit) exchangeRate = manualHit.rate
  else if (!to || from === to) exchangeRate = 1
  else if (usesSaved) exchangeRate = savedRate!.rate
  else if (fetchedHit) exchangeRate = fetchedHit.rate

  const setManualRate = (rate: number | null) => setManual({ key, rate })

  return { exchangeRate, setManualRate, rateLoading, rateError, rateManual, rateStale, rateFetchedAt, rateExpired }
}

export default useExchangeRate
