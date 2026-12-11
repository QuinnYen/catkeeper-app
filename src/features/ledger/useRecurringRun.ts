// 開啟帳本時補入固定收支與固定轉帳：每個帳本同一次使用只自動補一次；新增或修改規則後可呼叫 runNow() 立刻補。
import { useCallback, useEffect, useRef, useState } from 'react'
import useOnlineStatus from '../../hooks/useOnlineStatus'
import { runRecurring } from './recurringRun'
import { todayStr } from './dates'
import type { Uid } from '../../types/group.ts'
import type { Account, Ledger, LedgerRecurringRule } from '../../types/ledger.ts'

interface Props {
  uid: Uid
  ledger: Ledger | null | undefined
  rules: LedgerRecurringRule[] | null
  accounts: Account[] | null
  onDone?: (result: { added: number; capped: boolean; total: number }) => void
}

export const useRecurringRun = ({ uid, ledger, rules, accounts, onDone }: Props) => {
  const done = useRef(new Set<string>())
  const latest = useRef({ rules, accounts, onDone })
  useEffect(() => { latest.current = { rules, accounts, onDone } })
  const [tick, setTick] = useState(0)
  const online = useOnlineStatus() // 補入用到交易（runTransaction），離線會失敗：等連線再補，不要先記成「已補過」
  const ready = !!ledger && rules !== null && accounts !== null
  const scope = `${uid}/${ledger?.id}`
  const holidayAdjust = ledger?.holidayAdjust ?? 'none'

  useEffect(() => {
    if (!ready || !online || done.current.has(scope)) return
    done.current.add(scope)
    const { rules: rs, accounts: as } = latest.current
    if (rs!.length === 0) return
    runRecurring({ uid, ledger: ledger!, rules: rs!, accounts: as!, today: todayStr(), holidayAdjust })
      .then((r) => latest.current.onDone?.(r))
      .catch((e) => console.error('Failed to run recurring rules', e))
  }, [ready, online, scope, tick, uid, ledger, holidayAdjust])

  const runNow = useCallback(() => {
    done.current.delete(scope)
    setTick((n) => n + 1)
  }, [scope])
  return { runNow }
}
