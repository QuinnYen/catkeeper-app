// 選圖示（類別、帳戶共用）：顯示目前圖示的按鈕，點了跳出畫面中央的框，框裡是全部精選圖示，點一個就選好並關閉。
// value：目前的圖示 key；onChange(key)。variant：'badge' 圓形（列表裡）、'field' 方框（表單裡，高度跟輸入框一樣）。
import { useEffect, useState, type CSSProperties } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import BackClose from '../../components/BackClose'
import LedgerIcon from './LedgerIcon'
import { ICON_KEYS } from './iconKeys'

const TRIGGER: Record<'badge' | 'field', CSSProperties> = {
  badge: { width: 34, height: 34, borderRadius: '50%', border: 'none', background: 'var(--cs-soft)' },
  field: { width: 44, height: 44, borderRadius: 6, border: '0.5px solid var(--cs-border)', background: 'var(--cs-card)' },
}

const IconDialog = ({ value, onPick, onClose }: { value: string; onPick: (key: string) => void; onClose: () => void }) => {
  const { t } = useI18n()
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
        role="dialog" aria-modal="true" aria-label={t('ledger.icon.pick')}
        style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: 'min(320px, calc(100vw - 48px))', zIndex: 301, boxSizing: 'border-box', background: 'var(--cs-bg)', borderRadius: 14, padding: 16, boxShadow: '0 8px 32px rgba(0,0,0,0.35)' }}
      >
        <div role="radiogroup" aria-label={t('ledger.icon.pick')} style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
          {ICON_KEYS.map((key) => {
            const on = key === value
            return (
              <button
                key={key} type="button" role="radio" aria-checked={on} aria-label={t(`ledger.icon.${key}`)} onClick={() => onPick(key)}
                style={{ aspectRatio: '1', display: 'grid', placeItems: 'center', borderRadius: 10, border: on ? '1px solid var(--cs-rc-stamp)' : '0.5px solid var(--cs-border)', background: on ? 'var(--cs-rc-stamp)' : 'var(--cs-card)', color: on ? 'var(--cs-rc-stamp-text)' : 'var(--cs-text)', cursor: 'pointer', padding: 0 }}
              >
                <LedgerIcon name={key} size={22} />
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}

const IconPicker = ({ value, onChange, disabled = false, variant = 'badge' }: { value: string; onChange: (key: string) => void; disabled?: boolean; variant?: 'badge' | 'field' }) => {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button" onClick={() => setOpen(true)} disabled={disabled} aria-label={t('ledger.icon.pick')} aria-haspopup="dialog"
        style={{ ...TRIGGER[variant], display: 'grid', placeItems: 'center', flexShrink: 0, padding: 0, color: 'var(--cs-text-sub)', cursor: disabled ? 'not-allowed' : 'pointer' }}
      >
        <LedgerIcon name={value} size={variant === 'field' ? 22 : 18} />
      </button>
      {open && <IconDialog value={value} onPick={(key) => { setOpen(false); onChange(key) }} onClose={() => setOpen(false)} />}
    </>
  )
}

export default IconPicker
