// 新增／編輯支出頁頂部藍色區域的「一般／逐項」切換：逐項記錄每個人點了什麼（只有支出才有）。
import { ListChecks, Receipt, type LucideIcon } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'

const SplitModeToggle = ({ value, onChange }: { value: string; onChange: (mode: 'normal' | 'items') => void }) => {
  const { t } = useI18n()
  const options: ['normal' | 'items', string, LucideIcon][] = [['normal', 'form.mode.normal', Receipt], ['items', 'form.mode.items', ListChecks]]
  return (
    <div role="group" aria-label={t('form.mode.label')} style={{ display: 'flex', marginTop: 12, borderRadius: 8, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.6)' }}>
      {options.map(([key, labelKey, Icon], i) => {
        const active = value === key
        return (
          <button
            key={key}
            onClick={() => !active && onChange(key)}
            aria-pressed={active}
            style={{
              flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px 0', border: 'none', cursor: active ? 'default' : 'pointer',
              borderLeft: i === 0 ? 'none' : '1px solid rgba(255,255,255,0.6)', fontSize: 14,
              background: active ? 'var(--cs-on-brand)' : 'rgba(255,255,255,0.18)',
              color: active ? 'var(--cs-rc-owe)' : '#fff', fontWeight: active ? 600 : 400,
            }}
          >
            <Icon size={16} /> {t(labelKey)}
          </button>
        )
      })}
    </div>
  )
}

export default SplitModeToggle
