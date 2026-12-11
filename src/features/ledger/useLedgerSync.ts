// 開啟帳本時同步連結的群組：每個群組同一次使用只自動同步一次，而且距離這台裝置上次成功同步不到 10 分鐘就跳過（見 syncInterval.ts，省讀取）；
// refresh() 手動重新整理一律同步。
// 無法讀取的群組（已退出或已刪除）不動現有快照帳目，只回報給畫面提示。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import useOnlineStatus from '../../hooks/useOnlineStatus'
import { syncGroup } from './groupSync'
import { shouldSyncGroup, readLastSync, writeLastSync, markGroupChanged } from './syncInterval'
import type { Uid } from '../../types/group.ts'
import type { Account, GroupLink, Ledger } from '../../types/ledger.ts'

interface Props {
  uid: Uid
  ledger: Ledger | null | undefined
  links: GroupLink[] | null
  accounts: Account[] | null
  categories: { expense: string[]; income: string[] }
  onUnreadable?: (links: GroupLink[]) => void
}

interface SyncState {
  scope: string
  syncing: boolean
  unreadable: GroupLink[]
  ratePending: boolean
  scanned: Record<string, number>
}

export const useLedgerSync = ({ uid, ledger, links, accounts, categories, onUnreadable }: Props) => {
  const done = useRef(new Set<string>())
  const forceRef = useRef(false) // 手動重新整理：這一輪不看時間間隔
  const latest = useRef({ accounts, categories, onUnreadable })
  useEffect(() => { latest.current = { accounts, categories, onUnreadable } })
  const [state, setState] = useState<SyncState>({ scope: '', syncing: false, unreadable: [], ratePending: false, scanned: {} })
  const [tick, setTick] = useState(0)
  const online = useOnlineStatus() // 同步要讀群組資料，離線時先不做，連線後再自動同步
  const scope = `${uid}/${ledger?.id}`
  const ready = accounts !== null

  useEffect(() => {
    if (!links || !ledger || !ready || !online) return
    const candidates = links.filter((l) => l.linkedAt && !done.current.has(`${scope}/${l.id}`))
    if (candidates.length === 0) return
    candidates.forEach((l) => done.current.add(`${scope}/${l.id}`))
    const force = forceRef.current
    forceRef.current = false
    const now = Date.now()
    const todo = candidates.filter((l) => shouldSyncGroup({ lastAt: readLastSync(localStorage, uid, ledger.id, l.id), now, force }))
    if (todo.length === 0) return
    ;(async () => {
      setState((s) => ({ ...(s.scope === scope ? s : { unreadable: [], ratePending: false, scanned: {} }), scope, syncing: true }))
      const unreadable: GroupLink[] = []
      let ratePending = false
      const scanned: Record<string, number> = {}
      // 各群組同時同步（每個群組只寫自己的快照帳戶與帳目，互不影響）；結果依 links 的順序彙整，提示的順序和以前一樣
      const results = await Promise.all(todo.map(async (link) => {
        try {
          const snapshotAccount = latest.current.accounts!.find((a) => a.id === `snap_${link.id}`)
          const r = await syncGroup({ uid, ledger, link, snapshotAccount, categories: latest.current.categories })
          // 讀得到、匯率也齊了才記時間；讀不到的群組與缺匯率的這次不記，下次開記帳還會再試
          if (r.status === 'ok' && !r.ratePending) writeLastSync(localStorage, uid, ledger.id, link.id, Date.now())
          return { link, r }
        } catch (e) {
          console.error('Group sync failed', e)
          done.current.delete(`${scope}/${link.id}`) // 失敗的下次重新整理再試
          return null
        }
      }))
      for (const res of results) {
        if (!res) continue
        const { link, r } = res
        if (r.status === 'unreadable') unreadable.push(link)
        if (r.ratePending) ratePending = true
        if (r.scanned != null) scanned[link.id] = r.scanned
      }
      setState((s) => ({ scope, syncing: false, scanned: { ...(s.scope === scope ? s.scanned : {}), ...scanned }, ratePending: s.scope === scope && s.ratePending ? true : ratePending, unreadable: [...(s.scope === scope ? s.unreadable.filter((u) => !todo.some((l) => l.id === u.id)) : []), ...unreadable] }))
      if (unreadable.length > 0) latest.current.onUnreadable?.(unreadable)
    })()
  }, [uid, ledger, scope, links, ready, online, tick])

  const refresh = useCallback(() => {
    for (const key of [...done.current]) if (key.startsWith(`${scope}/`)) done.current.delete(key)
    forceRef.current = true
    setTick((n) => n + 1)
  }, [scope])
  // 連結、取消連結、匯入帳戶之後：讓這個群組下次一定同步（也清掉時間間隔的紀錄）
  const forget = useCallback((groupId: string) => {
    done.current.delete(`${scope}/${groupId}`)
    markGroupChanged(localStorage, groupId)
  }, [scope])

  // 回傳值要穩定（內容沒變就是同一個物件）：它會放進 LedgerContext，每次都換新的話，Provider 每重畫一次，所有 useLedger() 的畫面都會跟著重畫
  return useMemo(
    () => ({ syncing: state.scope === scope && state.syncing, unreadable: state.scope === scope ? state.unreadable : [], scanned: state.scope === scope ? state.scanned : {}, ratePending: state.scope === scope && state.ratePending, refresh, forget }),
    [state, scope, refresh, forget],
  )
}
