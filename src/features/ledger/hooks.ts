// 個人帳本的即時訂閱與本機偏好。資料在載入完成前是 null，畫面要自己處理載入中。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { collection, getDocs, onSnapshot, query, where, type QueryDocumentSnapshot } from 'firebase/firestore'
import { db } from '../../config/firebase'
import { ledgersPath, accountsPath, transactionsPath, groupLinksPath, categoriesPath, recurringPath, tripsPath } from './paths.ts'
import { monthDateBounds, isPersonalTx } from './summary.ts'
import { yearBounds } from './dates.ts'
import { pickActiveLedgerId, readActiveLedgerId, writeActiveLedgerId } from './prefs.ts'
import { sortAccounts } from './accountOrder.ts'
import { monthCacheKey, getCachedMonth, setCachedMonth } from './monthCache.ts'
import type { Uid } from '../../types/group.ts'
import type { Account, CategoryDoc, GroupLink, Ledger, LedgerRecurringRule, Stamp, Transaction, Trip } from '../../types/ledger.ts'

const withId = <T extends { id: string }>(d: QueryDocumentSnapshot): T => ({ id: d.id, ...d.data() }) as T
// 剛寫入、createdAt 還是伺服器時間待確認的文件（null）排在最後
const createdMs = (x: { createdAt?: Stamp }) => x.createdAt?.toMillis?.() ?? Infinity

export const useLedgers = (uid: Uid) => {
  const [state, setState] = useState<{ uid: Uid | null; list: Ledger[] | null }>({ uid: null, list: null })
  useEffect(() => {
    return onSnapshot(collection(db, ...ledgersPath(uid)), (snap) => {
      setState({ uid, list: snap.docs.map(withId<Ledger>).sort((a, b) => createdMs(a) - createdMs(b)) })
    }, (err) => {
      console.error('Failed to load ledgers', err)
      setState({ uid, list: [] })
    })
  }, [uid])
  return state.uid === uid ? state.list : null
}

export const useAccounts = (uid: Uid, ledgerId: string | undefined) => {
  const key = `${uid}/${ledgerId}`
  const [state, setState] = useState<{ key: string | null; list: Account[] | null }>({ key: null, list: null })
  useEffect(() => {
    if (!ledgerId) return
    return onSnapshot(collection(db, ...accountsPath(uid, ledgerId)), (snap) => {
      setState({ key, list: sortAccounts(snap.docs.map(withId<Account>)) })
    }, (err) => {
      console.error('Failed to load accounts', err)
      setState({ key, list: [] })
    })
  }, [uid, ledgerId, key])
  return state.key === key ? state.list : null
}

// 帳本連結的群組 [{ id, linkedAt, groupName }]；linkedAt 剛寫入時還是 null（伺服器時間待確認）
export const useGroupLinks = (uid: Uid, ledgerId: string | undefined) => {
  const key = `${uid}/${ledgerId}`
  const [state, setState] = useState<{ key: string | null; list: GroupLink[] | null }>({ key: null, list: null })
  useEffect(() => {
    if (!ledgerId) return
    return onSnapshot(collection(db, ...groupLinksPath(uid, ledgerId)), (snap) => {
      setState({ key, list: snap.docs.map(withId<GroupLink>).sort((a, b) => (a.linkedAt?.toMillis?.() ?? Infinity) - (b.linkedAt?.toMillis?.() ?? Infinity)) })
    }, (err) => {
      console.error('Failed to load group links', err)
      setState({ key, list: [] })
    })
  }, [uid, ledgerId, key])
  return state.key === key ? state.list : null
}

// 帳本的固定收支與固定轉帳規則（依建立時間）；載入前是 null
export const useRecurringRules = (uid: Uid, ledgerId: string | undefined) => {
  const key = `${uid}/${ledgerId}`
  const [state, setState] = useState<{ key: string | null; list: LedgerRecurringRule[] | null }>({ key: null, list: null })
  useEffect(() => {
    if (!ledgerId) return
    return onSnapshot(collection(db, ...recurringPath(uid, ledgerId)), (snap) => {
      setState({ key, list: snap.docs.map(withId<LedgerRecurringRule>).sort((a, b) => createdMs(a) - createdMs(b)) })
    }, (err) => {
      console.error('Failed to load recurring rules', err)
      setState({ key, list: [] })
    })
  }, [uid, ledgerId, key])
  return state.key === key ? state.list : null
}

// 帳本的類別文件 [{ id, kind, key, name?, order }]；載入前是 null，沒有任何文件是 []（代表用預設清單）
export const useCategoryDocs = (uid: Uid, ledgerId: string | undefined) => {
  const key = `${uid}/${ledgerId}`
  const [state, setState] = useState<{ key: string | null; list: CategoryDoc[] | null }>({ key: null, list: null })
  useEffect(() => {
    if (!ledgerId) return
    return onSnapshot(collection(db, ...categoriesPath(uid, ledgerId)), (snap) => {
      setState({ key, list: snap.docs.map(withId<CategoryDoc>) })
    }, (err) => {
      console.error('Failed to load categories', err)
      setState({ key, list: [] })
    })
  }, [uid, ledgerId, key])
  return state.key === key ? state.list : null
}

// 帳本的旅程（匯率頁）：依建立時間；載入前是 null
export const useTrips = (uid: Uid, ledgerId: string | undefined) => {
  const key = `${uid}/${ledgerId}`
  const [state, setState] = useState<{ key: string | null; list: Trip[] | null }>({ key: null, list: null })
  useEffect(() => {
    if (!ledgerId) return
    return onSnapshot(collection(db, ...tripsPath(uid, ledgerId)), (snap) => {
      setState({ key, list: snap.docs.map(withId<Trip>).sort((a, b) => createdMs(a) - createdMs(b)) })
    }, (err) => {
      console.error('Failed to load trips', err)
      setState({ key, list: [] })
    })
  }, [uid, ledgerId, key])
  return state.key === key ? state.list : null
}

// 以下三個帳目 hook 供月曆與統計使用，回傳前會濾掉「不屬於個人記帳」的旅程帳目（summary.ts 的 isPersonalTx）。
// hiddenTrips 是 hiddenTripIds(trips) 的 Set；旅程還沒載入（null）時回傳 null（載入中），避免旅程帳目閃現。
// 過濾在回傳時做，不寫進訂閱結果或快取，旅程的開關一變立即生效。

// 某個月份（'YYYY-MM'）的帳目：依日期新到舊，同一天依建立時間新到舊
export const useMonthTransactions = (uid: Uid, ledgerId: string, monthKey: string, startDay = 1, hiddenTrips: Set<string> | null = null) => {
  const key = `${uid}/${ledgerId}/${monthKey}/${startDay}`
  const [state, setState] = useState<{ key: string | null; list: Transaction[] | null }>({ key: null, list: null })
  useEffect(() => {
    if (!ledgerId) return
    const { start, end } = monthDateBounds(monthKey, startDay)
    const q = query(collection(db, ...transactionsPath(uid, ledgerId)), where('date', '>=', start), where('date', '<', end))
    // includeMetadataChanges：寫入被伺服器確認時 hasPendingWrites 會變，要讓「尚未同步」標記跟著消失
    return onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
      const list = snap.docs.map((d) => ({ ...withId<Transaction>(d), pending: d.metadata.hasPendingWrites })).sort((a, b) => (a.date === b.date ? createdMs(b) - createdMs(a) : a.date < b.date ? 1 : -1))
      setState({ key, list })
    }, (err) => {
      console.error('Failed to load transactions', err)
      setState({ key, list: [] })
    })
  }, [uid, ledgerId, monthKey, startDay, key])
  const list = state.key === key ? state.list : null
  return useMemo(() => (list && hiddenTrips ? list.filter((tx) => isPersonalTx(tx, hiddenTrips)) : null), [list, hiddenTrips])
}

// 搜尋頁用：日期範圍（含頭尾）內的帳目，訂閱（編輯後結果跟著更新，離線寫入也看得到）。只在範圍改變時重新讀取，輸入關鍵字不會重讀。
// 範圍就是讀取成本（「全部」會讀整個帳本），所以搜尋頁預設今年。回傳前濾掉「不顯示」的旅程帳目；旅程還沒載入（hiddenTrips 為 null）時回傳 null
export const useRangeTransactions = (uid: Uid, ledgerId: string, from: string, to: string, hiddenTrips: Set<string> | null = null) => {
  const key = `${uid}/${ledgerId}/${from}/${to}`
  const [state, setState] = useState<{ key: string | null; list: Transaction[] | null }>({ key: null, list: null })
  useEffect(() => {
    if (!ledgerId) return
    const q = query(collection(db, ...transactionsPath(uid, ledgerId)), where('date', '>=', from), where('date', '<=', to))
    return onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
      const list = snap.docs.map((d) => ({ ...withId<Transaction>(d), pending: d.metadata.hasPendingWrites })).sort((a, b) => (a.date === b.date ? createdMs(b) - createdMs(a) : a.date < b.date ? 1 : -1))
      setState({ key, list })
    }, (err) => {
      console.error('Failed to load range transactions', err)
      setState({ key, list: [] })
    })
  }, [uid, ledgerId, from, to, key])
  const list = state.key === key ? state.list : null
  return useMemo(() => (list && hiddenTrips ? list.filter((tx) => isPersonalTx(tx, hiddenTrips)) : null), [list, hiddenTrips])
}

// 年檢視用：整個年期間的帳目，一次性讀取（getDocs，不訂閱；切換年度才重讀）。yearKey 是 null 時不讀；載入前回傳 null
export const useYearTransactions = (uid: Uid, ledgerId: string, yearKey: string | null, startDay = 1, yearStartMonth = 1, hiddenTrips: Set<string> | null = null) => {
  const key = yearKey ? `${uid}/${ledgerId}/${yearKey}/${startDay}/${yearStartMonth}` : null
  const [state, setState] = useState<{ key: string | null; list: Transaction[] | null }>({ key: null, list: null })
  useEffect(() => {
    if (!key) return
    let cancelled = false
    const { start, end } = yearBounds(yearKey as string, startDay, yearStartMonth)
    getDocs(query(collection(db, ...transactionsPath(uid, ledgerId)), where('date', '>=', start), where('date', '<', end)))
      .then((snap) => { if (!cancelled) setState({ key, list: snap.docs.map(withId<Transaction>) }) })
      .catch((err) => { console.error('Failed to load year transactions', err); if (!cancelled) setState({ key, list: [] }) })
    return () => { cancelled = true }
  }, [uid, ledgerId, yearKey, startDay, yearStartMonth, key])
  const list = key && state.key === key ? state.list : null
  return useMemo(() => (list && hiddenTrips ? list.filter((tx) => isPersonalTx(tx, hiddenTrips)) : null), [list, hiddenTrips])
}

// 趨勢圖用：把 monthKeys 各讀一次（getDocs，不訂閱），結果留在這個元件的記憶體，切換月份只補讀新的月份。
// skipKey 是已由 useMonthTransactions 即時訂閱的月份，不重複讀。回傳 { [monthKey]: 帳目[] }（尚未載入的月份沒有這個 key）
export const useMonthsOnce = (uid: Uid, ledgerId: string, monthKeys: string[], skipKey: string | null | undefined, startDay = 1, hiddenTrips: Set<string> | null = null) => {
  const scope = `${uid}/${ledgerId}/${startDay}`
  const [state, setState] = useState<{ scope: string; months: Record<string, Transaction[]> }>({ scope, months: {} })
  const requested = useRef<{ scope: string; keys: Set<string> }>({ scope, keys: new Set() })
  const wanted = monthKeys.filter((k) => k !== skipKey).join(',')
  useEffect(() => {
    if (!ledgerId) return
    if (requested.current.scope !== scope) requested.current = { scope, keys: new Set() }
    for (const key of wanted ? wanted.split(',') : []) {
      if (requested.current.keys.has(key)) continue
      requested.current.keys.add(key)
      // 先看快取（離開統計頁再回來、或換月份回到讀過的月份）；快取在 monthCache.ts，帳目有寫入就會失效
      const cacheKey = monthCacheKey(uid, ledgerId, startDay, key)
      const cached = getCachedMonth(cacheKey)
      if (cached) {
        // 和網路回來的結果走同一條路（非同步放進狀態），不在 effect 裡同步 setState
        Promise.resolve(cached).then((docs) => setState((prev) => ({ scope, months: { ...(prev.scope === scope ? prev.months : {}), [key]: docs } })))
        continue
      }
      const { start, end } = monthDateBounds(key, startDay)
      const q = query(collection(db, ...transactionsPath(uid, ledgerId)), where('date', '>=', start), where('date', '<', end))
      getDocs(q).then((snap) => {
        const docs = snap.docs.map(withId<Transaction>)
        setCachedMonth(cacheKey, docs)
        setState((prev) => ({ scope, months: { ...(prev.scope === scope ? prev.months : {}), [key]: docs } }))
      }).catch((err) => {
        console.error('Failed to load month transactions', err)
        requested.current.keys.delete(key)
      })
    }
  }, [uid, ledgerId, startDay, scope, wanted])
  return useMemo(() => {
    if (!hiddenTrips || state.scope !== scope) return {}
    return Object.fromEntries(Object.entries(state.months).map(([k, list]) => [k, list.filter((tx) => isPersonalTx(tx, hiddenTrips))]))
  }, [state, scope, hiddenTrips])
}

// 目前帳本：記在本機，存的帳本已被刪除就退回第一個
export const useActiveLedger = (uid: Uid, ledgers: Ledger[] | null) => {
  const [savedId, setSavedId] = useState(() => readActiveLedgerId(localStorage, uid))
  const activeId = useMemo(() => (ledgers ? pickActiveLedgerId(ledgers, savedId) : null), [ledgers, savedId])
  const setActiveId = useCallback((id: string) => {
    writeActiveLedgerId(localStorage, uid, id)
    setSavedId(id)
  }, [uid])
  return [ledgers?.find((l) => l.id === activeId) ?? null, setActiveId, savedId] as const
}
