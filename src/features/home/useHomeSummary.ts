// 首頁四個入口的摘要資料（P29）。每個 hook 回傳 { status, data, retry }：
//   status：'loading'（讀取中）｜'ready'（有資料）｜'empty'（新使用者，沒有資料）｜'locked'（訪客用不到）｜'error'（讀取失敗）
// 都不擋入口：首頁先畫入口，摘要晚一點才出現。除了分帳（用 App.jsx 已訂閱的群組清單），其餘都是一次性讀取（getDocs），不訂閱；
// 結果（含進行中的讀取）在模組內快取 60 秒，離開首頁再回來不重讀。retry() 清掉快取重讀。
import { useCallback, useEffect, useMemo, useState } from 'react'
import { collection, doc, getDoc, getDocs, query, where, type QueryDocumentSnapshot } from 'firebase/firestore'
import { db } from '../../config/firebase'
import { useApp } from '../../context/AppContext'
import useMyGroups from '../../hooks/useMyGroups'
import { ledgersPath, transactionsPath, tripsPath } from '../ledger/paths.ts'
import { readActiveLedgerId, pickActiveLedgerId } from '../ledger/prefs.ts'
import { hiddenTripIds } from '../ledger/summary.ts'
import { todayStr } from '../ledger/dates.ts'
import { readCurrentTripId } from '../fx/fxLocalPrefs.ts'
import { fxSettingsPath } from '../fx/paths.ts'
import { mergeFxSettings, resolveRows } from '../fx/fxSettings.ts'
import { adjustRates } from '../fx/fxMath.ts'
import { useFxRates } from '../fx/hooks.ts'
import { resolveSaved } from '../../utils/savings.ts'
import { backfillSavedAmount } from '../../utils/savingsData.ts'
import { splitCounts, todayTotals, featuredGoal, goalProgress, tripRate, lastCalcRate, currentTrip } from './summary.ts'
import type { Uid } from '../../types/group.ts'
import type { Ledger, Transaction, Trip } from '../../types/ledger.ts'
import type { SavingsGoal } from '../../types/savings.ts'
import type { CustomRates } from '../../types/fx.ts'

/** 匯率摘要的來源：目前旅程，或計算機最上面兩列 */
type FxBase = { kind: 'trip'; trip: Trip } | { kind: 'calc'; rows: string[]; customRates: CustomRates; base: string }

export type SummaryStatus = 'loading' | 'ready' | 'empty' | 'locked' | 'error'
export interface SummaryState<T> { status: SummaryStatus; data: T | null; retry: () => void }

const TTL_MS = 60 * 1000
const cache = new Map<string, { at: number; promise: Promise<unknown> }>() // key -> { at, promise }
// 快取「進行中的讀取」：同時有兩個地方要同一份資料（記帳與匯率摘要都要帳本與旅程）時共用同一次讀取。失敗不留快取。
const cached = <T>(key: string, load: () => Promise<T> | T): Promise<T> => {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.promise as Promise<T>
  const promise = Promise.resolve().then(load)
  cache.set(key, { at: Date.now(), promise })
  promise.catch(() => { if (cache.get(key)?.promise === promise) cache.delete(key) })
  return promise
}
const forget = (prefix: string) => { for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k) }
const withId = <T extends { id: string }>(d: QueryDocumentSnapshot): T => ({ id: d.id, ...d.data() }) as T

// 目前帳本（本機記的帳本 id 還在就用它，否則第一個）；沒有帳本回 null
const loadLedger = (uid: Uid) => cached(`${uid}/ledger`, async () => {
  const snap = await getDocs(collection(db, ...ledgersPath(uid)))
  const list = snap.docs.map(withId<Ledger>).sort((a, b) => (a.createdAt?.toMillis?.() ?? Infinity) - (b.createdAt?.toMillis?.() ?? Infinity))
  const id = pickActiveLedgerId(list, readActiveLedgerId(localStorage, uid))
  return list.find((l) => l.id === id) ?? null
})
const loadTrips = (uid: Uid, ledgerId: string) => cached(`${uid}/trips/${ledgerId}`, async () => (await getDocs(collection(db, ...tripsPath(uid, ledgerId)))).docs.map(withId<Trip>))

// 讀一次、可重試的小工具。enabled 為 false 時不讀（status 'locked'）。
const useOnce = <T>(uid: Uid, enabled: boolean, load: () => Promise<T | null>): SummaryState<T> => {
  const [state, setState] = useState<{ key: string | null; status: SummaryStatus; data: T | null }>({ key: null, status: 'loading', data: null })
  const [tick, setTick] = useState(0)
  const key = `${uid}/${tick}`
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    load().then(
      (r) => { if (!cancelled) setState({ key, status: r == null ? 'empty' : 'ready', data: r }) },
      (e) => { console.error('Failed to load home summary', e); if (!cancelled) setState({ key, status: 'error', data: null }) },
    )
    return () => { cancelled = true }
    // load 每次 render 都是新函式；只在使用者或重試時重讀
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled])
  const retry = useCallback(() => { forget(`${uid}/`); setState((s) => ({ ...s, status: 'loading' })); setTick((n) => n + 1) }, [uid])
  if (!enabled) return { status: 'locked', data: null, retry }
  return state.key === key ? { status: state.status, data: state.data, retry } : { status: 'loading', data: null, retry }
}

// 分帳：用 App.jsx 已訂閱的群組清單，不新增讀取
export const useSplitSummary = () => {
  const { user, guestNames } = useApp()
  const { groups, groupsLoaded } = useMyGroups()
  return useMemo((): { status: SummaryStatus; data: ReturnType<typeof splitCounts> | null } => {
    if (!user || !groupsLoaded) return { status: 'loading', data: null }
    const myIdOf = (g: { id?: string }) => (user.guest ? guestNames.find((n) => n.groupId === g.id)?.memberId : user.uid)
    const counts = splitCounts(groups, myIdOf)
    return counts.total === 0 && groups.length === 0 ? { status: 'empty', data: counts } : { status: 'ready', data: counts }
  }, [user, guestNames, groups, groupsLoaded])
}

// 記帳：今天的支出與收入。沒有帳本（新使用者）是 empty。訪客是 locked。
export const useLedgerSummary = () => {
  const { user } = useApp()
  const uid = user?.uid ?? ''
  const enabled = !!user && !!uid && !user.guest
  return useOnce(uid, enabled, async () => {
    const ledger = await loadLedger(uid)
    if (!ledger) return null
    const today = todayStr()
    const [trips, txSnap] = await Promise.all([
      loadTrips(uid, ledger.id),
      cached(`${uid}/tx/${ledger.id}/${today}`, () => getDocs(query(collection(db, ...transactionsPath(uid, ledger.id)), where('date', '==', today))).then((s) => s.docs.map(withId<Transaction>))),
    ])
    return { ...todayTotals(txSnap, hiddenTripIds(trips)), currency: ledger.baseCurrency }
  })
}

// 目標：最新建立的目標與進度；全部沒有目標是 empty。訪客 locked。
// P31：目標文件有 savedAmount 就直接用（不讀存提款）；舊目標沒有欄位，才讀該目標的存提款加總並補寫回去。
export const useGoalSummary = () => {
  const { user } = useApp()
  const uid = user?.uid ?? ''
  const enabled = !!user && !!uid && !user.guest
  return useOnce(uid, enabled, () => cached(`${uid}/goal`, async () => {
    const goals = (await getDocs(collection(db, 'users', uid, 'savingsGoals'))).docs.map(withId<SavingsGoal>)
    const goal = featuredGoal(goals)
    if (!goal) return null
    const stored = resolveSaved(goal)
    const saved = stored ?? await backfillSavedAmount(uid, goal.id)
    return { ...goalProgress(goal, saved), total: goals.length }
  }))
}

// 匯率：目前旅程（本機偏好）的匯率；沒選旅程用計算機最上面兩列；都沒有是 empty。訪客沒有旅程與雲端設定，是 empty。
// 匯率表用 useFxRates（第一幀用本機上次存的表，網路結果回來再換）；表還沒有時 rate 是 null，畫面只顯示名稱。
export const useFxSummary = () => {
  const { user } = useApp()
  const uid = user?.uid ?? ''
  const enabled = !!user && !!uid && !user.guest
  const base = useOnce<FxBase>(uid, enabled, () => cached(`${uid}/fxbase`, async (): Promise<FxBase | null> => {
    const ledger = await loadLedger(uid)
    if (!ledger) return null
    const trips = await loadTrips(uid, ledger.id)
    const trip = currentTrip(trips, readCurrentTripId(localStorage, uid, ledger.id))
    if (trip) return { kind: 'trip', trip }
    const snap = await getDoc(doc(db, ...fxSettingsPath(uid)))
    const settings = mergeFxSettings(snap.exists() ? snap.data() : {})
    return { kind: 'calc', rows: resolveRows(settings, ledger.baseCurrency), customRates: settings.customRates, base: ledger.baseCurrency }
  }))
  const d = base.data
  const codes = d ? (d.kind === 'trip' ? [d.trip.currency, d.trip.homeCurrency as string] : d.rows.slice(0, 2)) : []
  const { rates } = useFxRates(codes)
  const value = useMemo(() => {
    if (!d) return null
    if (d.kind === 'trip') return tripRate(d.trip, rates)
    const adjusted = adjustRates(rates, d.customRates, d.base)
    return lastCalcRate(d.rows, adjusted)
  }, [d, rates])
  const status: SummaryStatus = base.status === 'ready' ? 'ready' : base.status
  return { status, data: value, retry: base.retry }
}
