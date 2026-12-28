// 選月份的小視窗：上方切年份，下方 12 個月份按鈕；選了就回傳 'YYYY-MM'。min、max（'YYYY-MM'）以外的月份與年份不能選。
import { useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import Modal, { centerStyle } from './Modal'
import { isMonthInRange } from '../utils/monthRange'
import { IconButton } from '@/components/ui/icon-button'
import { ToggleChip } from '@/components/ui/toggle-chip'


const MonthPicker = ({ value, min, max, onPick, onClose }: { value: string; min?: string; max?: string; onPick: (monthKey: string) => void; onClose: () => void }) => {
  const { t } = useI18n()
  const [year, setYear] = useState(Number(value.split('-')[0]))
  const selectedMonth = Number(value.split('-')[1])
  const selectedYear = Number(value.split('-')[0])

  return (
    <Modal onClose={onClose} label={t('modal.pickMonth')} style={{ ...centerStyle(320), background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 16, boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <IconButton onClick={() => setYear(y => y - 1)} disabled={!!min && year <= Number(min.split('-')[0])} aria-label={t('month.prevYear')} className="w-auto px-2.5 text-[22px] leading-none">‹</IconButton>
          <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--cs-text)' }}>{year}</div>
          <IconButton onClick={() => setYear(y => y + 1)} disabled={!!max && year >= Number(max.split('-')[0])} aria-label={t('month.nextYear')} className="w-auto px-2.5 text-[22px] leading-none">›</IconButton>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {Array.from({ length: 12 }, (_, i) => i + 1).map(m => {
            const active = year === selectedYear && m === selectedMonth
            const key = `${year}-${String(m).padStart(2, '0')}`
            const enabled = isMonthInRange(key, min, max)
            return (
              <ToggleChip active={active} className="h-10"
                key={m}
                onClick={() => onPick(key)}
                disabled={!enabled}
              >
                {t(`stats.month.${m}`)}
              </ToggleChip>
            )
          })}
        </div>
      </Modal>
  )
}

export default MonthPicker
