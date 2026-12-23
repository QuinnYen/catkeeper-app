// 首頁群組卡片的名稱列；預算超支時名稱旁多一個「超支」徽章。
// 整趟預算讀群組彙總，每月預算會查本月帳目（useBudgetTotals），所以做成元件才能呼叫 hook。
import type { CSSProperties } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { useBudgetTotals } from '../hooks/useBudgetTotals'
import { computeBudgetStatus } from '../utils/budget'
import type { Group } from '../types/group'

interface Props { group: Group & { id: string }; nameStyle: CSSProperties }

const GroupNameRow = ({ group, nameStyle }: Props) => {
  const { t } = useI18n()
  const totals = useBudgetTotals(group.id, group)
  const isOverBudget = !!totals && computeBudgetStatus(group.budget, totals)?.level === 'over'
  if (!isOverBudget) return <div style={nameStyle}>{group.name}</div>
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
      <div style={{ ...nameStyle, marginBottom: 0, minWidth: 0 }}>{group.name}</div>
      <span style={{ flexShrink: 0, fontSize: 10, fontWeight: 500, color: 'var(--cs-danger)', background: 'var(--cs-danger-bg)', borderRadius: 6, padding: '1px 6px' }}>
        {t('home.overBudget')}
      </span>
    </div>
  )
}

export default GroupNameRow
