// 群組的顏色與圖示選擇：兩顆並排的按鈕，點了跳出畫面中央的框（作法比照記帳類別的 features/ledger/IconPicker），
// 框裡是全部選項，點一個就選好並關閉。新增群組與編輯群組共用。
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { GROUP_ICONS, GROUP_COLORS, DEFAULT_GROUP_ICON, DEFAULT_GROUP_COLOR } from '../config/groupIcons'
import { useI18n } from '../i18n/I18nProvider'
import BackClose from './BackClose'

const labelStyle: CSSProperties = { fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 6 }

const labelInBtn: CSSProperties = { fontSize: 13, color: 'var(--cs-text-sub)' }

const Dialog = ({ label, columns, onClose, children }: { label: string; columns: number; onClose: () => void; children: ReactNode }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <>
      <BackClose onClose={onClose} />
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'var(--cs-overlay)' }} />
      <div
        role="dialog" aria-modal="true" aria-label={label}
        style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: 'min(320px, calc(100vw - 48px))', zIndex: 301, boxSizing: 'border-box', background: 'var(--cs-bg)', borderRadius: 14, padding: 16, boxShadow: '0 8px 32px rgba(0,0,0,0.35)' }}
      >
        <div role="radiogroup" aria-label={label} style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap: 8, justifyItems: 'center' }}>
          {children}
        </div>
      </div>
    </>
  )
}

// compact：省高度的版本——不顯示上方小標籤，標籤改放進按鈕裡（編輯群組頁用）
interface GroupIconPickerProps {
  icon?: string
  color?: string
  onChange: (patch: { icon?: string; iconColor?: string }) => void
  disabled?: boolean
  compact?: boolean
}

const GROUP_ICON_MAP: Record<string, LucideIcon> = GROUP_ICONS
const GROUP_COLOR_MAP: Record<string, { bg: string; fg: string }> = GROUP_COLORS

const GroupIconPicker = ({ icon, color, onChange, disabled = false, compact = false }: GroupIconPickerProps) => {
  const { t } = useI18n()
  const [open, setOpen] = useState<'color' | 'icon' | null>(null)
  const currentIcon = icon || DEFAULT_GROUP_ICON
  const currentColor = color || DEFAULT_GROUP_COLOR
  const palette = GROUP_COLOR_MAP[currentColor] || GROUP_COLOR_MAP[DEFAULT_GROUP_COLOR]
  const CurrentIcon = GROUP_ICON_MAP[currentIcon] || GROUP_ICON_MAP[DEFAULT_GROUP_ICON]
  const close = () => setOpen(null)

  const trigger = (name: 'color' | 'icon', label: string, children: ReactNode) => (
    <button
      type="button"
      onClick={() => setOpen(name)}
      disabled={disabled}
      aria-label={label}
      aria-haspopup="dialog"
      style={{
        width: '100%', height: compact ? 40 : 44, display: compact ? 'flex' : 'grid', alignItems: 'center', justifyContent: 'center', gap: 8, placeItems: 'center', padding: 0, borderRadius: 6,
        cursor: disabled ? 'not-allowed' : 'pointer', border: '0.5px solid var(--cs-border)', background: 'var(--cs-bg)',
      }}
    >
      {children}
    </button>
  )

  return (
    <div style={{ opacity: disabled ? 0.6 : 1 }}>
      <div style={{ display: 'flex', gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {!compact && <div style={labelStyle}>{t('picker.color')}</div>}
          {trigger('color', t('picker.color'), <>
            <span style={{ width: 24, height: 24, borderRadius: '50%', background: palette.fg }} />
            {compact && <span style={labelInBtn}>{t('picker.color')}</span>}
          </>)}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          {!compact && <div style={labelStyle}>{t('picker.icon')}</div>}
          {trigger('icon', t('picker.icon'), <>
            <CurrentIcon size={24} color={palette.fg} strokeWidth={2} />
            {compact && <span style={labelInBtn}>{t('picker.icon')}</span>}
          </>)}
        </div>
      </div>

      {open === 'color' && (
        <Dialog label={t('picker.color')} columns={4} onClose={close}>
          {Object.entries(GROUP_COLORS).map(([key, c]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={currentColor === key}
              onClick={() => { close(); onChange({ iconColor: key }) }}
              aria-label={key}
              style={{
                width: 40, height: 40, borderRadius: '50%', cursor: 'pointer', padding: 0,
                background: c.fg, border: '2px solid var(--cs-bg)',
                boxShadow: currentColor === key ? `0 0 0 2px ${c.fg}` : 'none',
              }}
            />
          ))}
        </Dialog>
      )}
      {open === 'icon' && (
        <Dialog label={t('picker.icon')} columns={5} onClose={close}>
          {Object.entries(GROUP_ICONS).map(([key, Icon]) => {
            const active = currentIcon === key
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => { close(); onChange({ icon: key }) }}
                aria-label={key}
                style={{
                  width: '100%', aspectRatio: '1', borderRadius: 10, cursor: 'pointer', padding: 0,
                  display: 'grid', placeItems: 'center',
                  border: active ? `1.5px solid ${palette.fg}` : '0.5px solid var(--cs-border)',
                  background: active ? palette.bg : 'var(--cs-card)',
                }}
              >
                <Icon size={22} color={active ? palette.fg : 'var(--cs-text-sub)'} strokeWidth={2} />
              </button>
            )
          })}
        </Dialog>
      )}
    </div>
  )
}

export default GroupIconPicker
