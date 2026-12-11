// 匯率頁（旅程）的即時訂閱。旅程列表本身用 ledger/hooks.ts 的 useTrips（LedgerProvider 已訂閱，放在 Context）。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { collection, doc, getCountFromServer, onSnapshot, query, where } from 'firebase/firestore'
import { db } from '../../config/firebase'
import { transactionsPath } from '../ledger/paths.ts'
import { fetchRateTable, peekStoredRates } from '../../config/currencies'
import { pickRates, type RateTable } from '../../config/rateStore.ts'
import { fxSettingsPath } from './paths.ts'
import { mergeFxSettings } from './fxSettings.ts'
import { useLedger } from '../ledger/LedgerContext'
import { readCurrentTripId } from './fxLocalPrefs.ts'
import { ROUTES } from '../../routes'
import type { Uid } from '../../types/group.ts'
import type { Transaction } from '../../types/ledger.ts'
import type { Rates } from '../../types/fx.ts'

// 已登入的匯率頁（要在 LedgerProvider 底下）共用的三個出口。目前沒有選旅程時，「明細」改去管理旅程頁挑一個
export const useFxMemberNav = () => {
  const navigate = useNavigate()
  const { uid, ledger, trips } = useLedger()
  const currentId = readCurrentTripId(localStorage, uid, ledger.id)
  const current = trips.find((x) => x.id === currentId && !x.deletedAt)
  return {
    onDetail: () => navigate(current ? ROUTES.fxTrip(current.id) : ROUTES.fxTrips, { replace: true }),
    onCurrencies: () => navigate(ROUTES.fxCurrencies, { replace: true }),
    onSettings: () => navigate(ROUTES.fxSettings, { replace: true }),
  }
}

// 某趟旅程的全部帳目：tripId 相同的，加上旅程綁定的分帳群組（groupId，選填）同步來的帳目（source.groupId 相同，
// 含還沒匯入的快照與已匯入的），以帳目 id 去重，同一筆只算一次。兩個都是單一欄位等值查詢，不需要複合索引。
// 載入前（兩邊都要讀到）是 null。排序與分組在 tripSummary.ts
export const useTripTransactions = (uid: Uid, ledgerId: string, tripId: string | null | undefined, groupId: string | null | undefined = null) => {
  const key = `${uid}/${ledgerId}/${tripId}`
  const gKey = `${key}/${groupId}`
  const [own, setOwn] = useState<{ key: string | null; list: Transaction[] | null }>({ key: null, list: null })
  const [grp, setGrp] = useState<{ key: string | null; list: Transaction[] | null }>({ key: null, list: null })
  useEffect(() => {
    if (!ledgerId || !tripId) return
    const q = query(collection(db, ...transactionsPath(uid, ledgerId)), where('tripId', '==', tripId))
    return onSnapshot(q, (snap) => {
      setOwn({ key, list: snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Transaction) })
    }, (err) => {
      console.error('Failed to load trip transactions', err)
      setOwn({ key, list: [] })
    })
  }, [uid, ledgerId, tripId, key])
  useEffect(() => {
    if (!ledgerId || !tripId || !groupId) return
    const q = query(collection(db, ...transactionsPath(uid, ledgerId)), where('source.groupId', '==', groupId))
    return onSnapshot(q, (snap) => {
      setGrp({ key: gKey, list: snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Transaction) })
    }, (err) => {
      console.error('Failed to load group transactions of trip', err)
      setGrp({ key: gKey, list: [] })
    })
  }, [uid, ledgerId, tripId, groupId, gKey])
  return useMemo(() => {
    const mine = own.key === key ? own.list : null
    if (!mine || !groupId) return mine
    const fromGroup = grp.key === gKey ? grp.list : null
    if (!fromGroup) return null
    const ids = new Set(mine.map((x) => x.id))
    return [...mine, ...fromGroup.filter((x) => !ids.has(x.id))]
  }, [own, grp, key, gKey, groupId])
}

/**
 * 計算機用的匯率表：以 USD 為 1 的 { USD: 1, JPY: 156.2, ... }，只含 codes 裡的幣別（見 fxMath.ts 的 pairRate）。
 * 整份 USD 表只抓一次（config/currencies.ts：記憶體 1 小時，再加 localStorage 落地），所以換列、換幣別不會重抓。
 * 第一幀就用本機上次存的表（沒有才是 { USD: 1 }），網路的結果回來再換，不閃「…」；
 * 抓不到時沿用舊表，stale 為 true、fetchedAt 是舊表的時間（畫面標示「離線」）；連舊表都沒有或有幣別不在表裡 error 為 true，retry() 重抓。
 * 換了幣別清單時沿用舊表直到新表回來（不閃爍）。
 */
export const useFxRates = (codes: string[]) => {
  const key = [...new Set(codes)].sort().join(',')
  const [state, setState] = useState<{ key: string | null; rates: RateTable; error: boolean; stale: boolean; fetchedAt: number | null }>(() => {
    const stored = peekStoredRates('USD')
    return { key: null, rates: pickRates(stored?.rates, key.split(',')).rates, error: false, stale: false, fetchedAt: stored?.fetchedAt ?? null }
  })
  const [tick, setTick] = useState(0)
  const forceNext = useRef(false) // 「重試」那一次才跳過記憶體快取
  useEffect(() => {
    let cancelled = false
    const force = forceNext.current
    forceNext.current = false
    fetchRateTable('USD', { force }).then(
      (table) => {
        const { rates, missing } = pickRates(table.rates, key.split(','))
        if (!cancelled) setState({ key, rates, error: missing, stale: table.stale, fetchedAt: table.fetchedAt })
      },
      () => { if (!cancelled) setState((prev) => ({ ...prev, key, error: true })) },
    )
    return () => { cancelled = true }
  }, [key, tick])
  const retry = useCallback(() => { forceNext.current = true; setTick((n) => n + 1) }, [])
  const done = state.key === key
  return { rates: state.rates, loading: !done, error: done && state.error, stale: done && state.stale, fetchedAt: state.fetchedAt, retry }
}

/**
 * 計算機設定（users/{uid}/settings/fx）：即時訂閱，合併預設值後回傳 { settings, ready }。
 * 讀取失敗（例如 rules 還沒部署）也視為 ready，用預設值，不擋住計算機。
 */
export const useFxSettings = (uid: Uid) => {
  const [state, setState] = useState<{ uid: Uid | null; data: unknown }>({ uid: null, data: {} })
  useEffect(() => {
    return onSnapshot(doc(db, ...fxSettingsPath(uid)), (snap) => {
      setState({ uid, data: snap.exists() ? snap.data() : {} })
    }, (err) => {
      console.error('Failed to load fx settings', err)
      setState({ uid, data: {} })
    })
  }, [uid])
  const ready = state.uid === uid
  const settings = useMemo(() => mergeFxSettings(ready ? state.data : {}), [ready, state])
  return { settings, ready }
}

/**
 * 垃圾桶頁每趟旅程有幾筆帳目：{ [tripId]: 筆數 | null }（null 是還沒讀到或讀取失敗）。
 * 用聚合查詢 count（不用把帳目全讀下來）；每趟旅程只讀一次，旅程清單變了只補讀新的。
 */
export const useTripTxCounts = (uid: Uid, ledgerId: string, tripIds: string[]) => {
  const [counts, setCounts] = useState<Record<string, number | null>>({})
  const key = tripIds.join(',')
  useEffect(() => {
    let cancelled = false
    for (const id of key ? key.split(',') : []) {
      getCountFromServer(query(collection(db, ...transactionsPath(uid, ledgerId)), where('tripId', '==', id)))
        .then((snap) => { if (!cancelled) setCounts((prev) => ({ ...prev, [id]: snap.data().count })) })
        .catch((err) => { console.error('Failed to count trip transactions', err); if (!cancelled) setCounts((prev) => ({ ...prev, [id]: null })) })
    }
    return () => { cancelled = true }
  }, [uid, ledgerId, key])
  return counts
}
