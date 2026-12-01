// 全站共用的計算機鍵盤：一種視覺（圓角分開的按鍵、跟著螢幕高度伸縮），排列由 layout 決定。
// 按鍵規則在 expression.js 的 pressKey；這裡只負責畫出按鍵，並把按下的鍵（'7'、'÷'、'⌫'、'C'、'00'、'='…）交給 onKey。
//   calc：匯率計算機，5 列，有 C、00、＝；第一格是 leading（可放「記帳」鍵，沒給就是空格）
//   entry：記帳面板，4 列，沒有 C 與＝（面板的主按鈕兼當＝，高度有限）
// leading：{ icon, label, onPress, disabled? }，disabled 只是灰色並標示 aria-disabled，仍可按（由呼叫端提示原因）。
import { useI18n } from '../../i18n/I18nProvider'
import { OPERATORS } from './expression'
import { KEYPAD_LAYOUTS } from './keypadLayouts'

const ARIA = { C: 'fx.pad.clear', '⌫': 'ledger.pad.backspace', '÷': 'ledger.pad.divide', '×': 'ledger.pad.times', '−': 'ledger.pad.minus', '+': 'ledger.pad.plus', '=': 'fx.pad.equals' }

const base = { border: '0.5px solid var(--cs-border)', borderRadius: 10, height: 'clamp(38px, 5.4vh, 46px)', fontSize: 22, fontVariantNumeric: 'tabular-nums', cursor: 'pointer', WebkitTapHighlightColor: 'transparent', display: 'grid', placeItems: 'center', padding: 0 }

const styleOf = (k) => {
  if (k === '=') return { ...base, background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', border: 'none', fontWeight: 700 }
  if (OPERATORS.includes(k) || k === 'C' || k === '⌫') return { ...base, background: 'var(--cs-soft-2)', color: 'var(--cs-text)', fontWeight: 600 }
  return { ...base, background: 'var(--cs-card)', color: 'var(--cs-text)', fontWeight: 600 }
}

const Keypad = ({ layout = 'calc', onKey, leading }) => {
  const { t } = useI18n()
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
      {KEYPAD_LAYOUTS[layout].flat().map((k, i) => {
        if (k === 'lead') {
          if (!leading) return <span key={`lead${i}`} aria-hidden="true" />
          return (
            <button
              key="lead" type="button" onClick={leading.onPress} aria-label={leading.label} aria-disabled={leading.disabled ? true : undefined}
              style={{ ...base, background: 'var(--cs-soft-2)', color: 'var(--cs-rc-stamp)', opacity: leading.disabled ? 0.45 : 1 }}
            >
              {leading.icon}
            </button>
          )
        }
        return (
          <button key={k} type="button" onClick={() => onKey(k)} aria-label={ARIA[k] ? t(ARIA[k]) : k} style={styleOf(k)}>
            {k}
          </button>
        )
      })}
    </div>
  )
}

export default Keypad
