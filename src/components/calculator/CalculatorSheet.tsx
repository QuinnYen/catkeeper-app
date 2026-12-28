// 計算機底部彈窗（分帳記帳表單的金額欄用）：上面是算式與結果，中間是共用的 Keypad（sheet 排列），底下「確認」把結果填回金額欄。
// 算式規則（輸入、計算、取整）全站共用 expression.ts；currency 決定結果取整到幾位小數。
import { useRef, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { getCurrency } from '../../config/currencies'
import { applyKey, evaluateExpression, commitExpression, hasOperator } from './expression'
import { useCalcKeyboard } from './useCalcKeyboard'
import Keypad from './Keypad'
import BackClose from '../BackClose'

const CalculatorSheet = ({ initial, currency, onConfirm, onClose }: { initial?: string | number; currency: string; onConfirm: (value: string) => void; onClose: () => void }) => {
  const { t } = useI18n()
  const decimals = getCurrency(currency).decimals ?? 2
  const [expr, setExpr] = useState(initial ? String(initial) : '')
  const value = expr ? evaluateExpression(expr) : null // 除以 0 是 null
  const committed = commitExpression(expr, decimals) // 要填回金額欄的值；不是正數就是 ''

  const press = (k: string) => setExpr((prev) => applyKey(prev, k, decimals))
  const sheetRef = useRef<HTMLDivElement>(null)
  useCalcKeyboard(press, { owner: sheetRef, clearKeys: ['Delete'] }) // 實體鍵盤；Esc 不用來清除

  const ready = committed !== ''
  return (
    <>
      <BackClose onClose={onClose} />
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'var(--cs-overlay)', zIndex: 100 }} />
      <div
        ref={sheetRef} className="cs-sheet" role="dialog" aria-modal="true" aria-label={t('form.calculator')}
        style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 101, maxWidth: 480, margin: '0 auto', background: 'var(--cs-soft)', borderRadius: '16px 16px 0 0', padding: '12px 12px calc(12px + env(safe-area-inset-bottom, 0px))', boxShadow: '0 -4px 20px rgba(255,140,66,0.2)' }}
      >
        <div style={{ background: 'var(--cs-bg)', border: '0.5px solid var(--cs-border)', borderRadius: 10, padding: '10px 14px', marginBottom: 10, textAlign: 'right' }}>
          <div style={{ minHeight: 22, fontSize: 15, color: 'var(--cs-text-sub)', wordBreak: 'break-all' }}>{expr || '0'}</div>
          <div style={{ minHeight: 30, fontSize: 24, fontWeight: 500, color: 'var(--cs-rc-owe)' }}>{value !== null && hasOperator(expr) ? `= ${value}` : ''}</div>
        </div>

        <Keypad layout="sheet" onKey={press} />

        <button
          type="button" onClick={() => ready && onConfirm(committed)} disabled={!ready}
          style={{ width: '100%', marginTop: 8, height: 46, borderRadius: 10, border: 'none', fontSize: 16, fontWeight: 600, color: 'var(--cs-rc-stamp-text)', background: ready ? 'var(--cs-rc-stamp)' : 'var(--cs-line-soft)', cursor: ready ? 'pointer' : 'not-allowed' }}
        >
          {t('common.confirm')}
        </button>
      </div>
    </>
  )
}

export default CalculatorSheet
