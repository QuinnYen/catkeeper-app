import { useApp } from '../context/AppContext'
import { usePlanState } from './usePlan'
import { csvAccessStatus } from '../utils/planAccess'

// 匯出 CSV 付費區塊的樣式狀態：'loading' | 'locked' | 'unlocked'（見 planAccess.ts）。只影響外觀，真正的閘門是 useCsvGate
const useCsvAccessStatus = () => {
  const { user } = useApp()
  const { role, ready } = usePlanState(user?.uid, !!user && !user.guest)
  return csvAccessStatus(role, ready)
}

export default useCsvAccessStatus
