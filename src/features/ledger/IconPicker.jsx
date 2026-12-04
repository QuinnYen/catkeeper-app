// 選圖示的格子（類別、帳戶共用）：value 是目前的圖示 key，onChange(key)。
import { useI18n } from '../../i18n/I18nProvider'
import LedgerIcon from './LedgerIcon'
import { ICON_KEYS } from './iconKeys'

const IconPicker = ({ value, onChange, disabled = false }) => {
  const { t } = useI18n()
  return (
    <div role="radiogroup" aria-label={t('ledger.icon.pick')} style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
      {ICON_KEYS.map((key) => {
        const on = key === value
        return (
          <button
            key={key} type="button" role="radio" aria-checked={on} aria-label={t(`ledger.icon.${key}`)} disabled={disabled} onClick={() => onChange(key)}
            style={{ height: 40, display: 'grid', placeItems: 'center', borderRadius: 8, border: on ? '1px solid var(--cs-rc-stamp)' : '0.5px solid var(--cs-border)', background: on ? 'var(--cs-rc-stamp)' : 'var(--cs-card)', color: on ? 'var(--cs-rc-stamp-text)' : 'var(--cs-text)', cursor: disabled ? 'not-allowed' : 'pointer', padding: 0 }}
          >
            <LedgerIcon name={key} size={20} />
          </button>
        )
      })}
    </div>
  )
}

export default IconPicker
