// 開啟群組頁時補入固定項目：群組載入且確認是成員後，每個群組每次進入只自動補一次；規則存檔後可呼叫 runNow() 立刻再補。
// 規則用一次性讀取（最多 20 筆），不長期訂閱。結果由 onDone({ added, capped, skipped }) 回報（頁面用 toast 顯示）。
import { useCallback, useEffect, useRef, useState } from 'react'
import { db } from '../config/firebase'
import useOnlineStatus from './useOnlineStatus'
import { fetchExchangeRate } from '../config/currencies'
import { todayStr } from '../utils/expenseHelpers'
import { loadGroupRules, runGroupRecurring } from '../utils/groupRecurringRun'
import { markGroupChanged } from '../features/ledger/syncInterval'
import type { Group } from '../types/group.ts'

interface Props {
  groupId: string | undefined
  group: Group | null | undefined
  isMember: boolean
  onDone?: (result: { added: number; capped: boolean; skipped: number }) => void
}

const useGroupRecurringRun = ({ groupId, group, isMember, onDone }: Props) => {
  const done = useRef(new Set<string>())
  const latest = useRef({ group, onDone })
  useEffect(() => { latest.current = { group, onDone } })
  const [tick, setTick] = useState(0)
  const online = useOnlineStatus() // 補入用到交易，離線會失敗：離線時不做、也不記成已補，連線後再補
  const ready = !!groupId && !!group && isMember && online

  useEffect(() => {
    if (!ready || done.current.has(groupId!)) return
    done.current.add(groupId!)
    ;(async () => {
      const rules = await loadGroupRules(db, groupId!)
      if (rules.length === 0) return
      const r = await runGroupRecurring({ db, groupId: groupId!, group: latest.current.group!, rules, today: todayStr(), fetchRate: fetchExchangeRate })
      if (r.added > 0) markGroupChanged(localStorage, groupId!) // 個人帳本的群組同步時間間隔作廢，下次開記帳就同步
      latest.current.onDone?.(r)
    })().catch((e) => console.error('Failed to run group recurring rules', e))
  }, [ready, groupId, tick])

  const runNow = useCallback(() => {
    done.current.delete(groupId!)
    setTick((n) => n + 1)
  }, [groupId])
  return { runNow }
}

export default useGroupRecurringRun
