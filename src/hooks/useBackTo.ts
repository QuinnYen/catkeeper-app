// 頁首返回鍵回到指定路徑：功能根頁用 goRoot（記錄只剩一筆），其他一般跳頁。
import { useNavigate } from 'react-router-dom'
import { useGoRoot } from './useGoRoot'
import { backTarget } from '../utils/backRules'

export const useBackTo = (to: string) => {
  const navigate = useNavigate()
  const goRoot = useGoRoot()
  return () => (backTarget(to)?.type === 'exit' ? goRoot(to) : navigate(to))
}
