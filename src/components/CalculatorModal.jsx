import { useState } from 'react'
import { Delete } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
import { getCurrency } from '../config/currencies'
import { pressKey, evaluateExpression, commitExpression, hasOperator } from './calculator/expression'

const OPS = ['+', '−', '×', '÷']

const KEYS = [
  ['C', '÷', '×', '⌫'],
  ['7', '8', '9', '−'],
  ['4', '5', '6', '+'],
  ['1', '2', '3', '='],
  ['0', '.', '00'],
]

// 算式規則（輸入、計算、取整）全站共用 components/calculator/expression.js；currency 決定結果取整到幾位小數
const CalculatorModal = ({ initial, currency, onConfirm, onClose }) => {
  const { t } = useI18n()
  const decimals = getCurrency(currency).decimals ?? 2
  const [expr, setExpr] = useState(initial ? String(initial) : '')
  const value = expr ? evaluateExpression(expr) : null // 除以 0 是 null
  const committed = commitExpression(expr, decimals) // 要填回金額欄的值；不是正數就是 ''

  const press = (k) => {
    if (k === 'C') return setExpr('')
    if (k === '=') return committed !== '' && hasOperator(expr) ? setExpr(committed) : undefined
    if (k === '00') return setExpr(pressKey(pressKey(expr, '0'), '0'))
    setExpr(pressKey(expr, k))
  }

  const confirm = () => {
    if (committed === '') return
    onConfirm(committed)
  }

  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'var(--cs-overlay)', zIndex: 100 }} />
      <div style={{
        position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 101, maxWidth: 480, margin: '0 auto',
        background: 'var(--cs-card)', borderRadius: '20px 20px 0 0', padding: 16, boxShadow: '0 -4px 20px rgba(255,140,66,0.2)',
      }}>
        <div style={{ background: 'var(--cs-bg)', border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '10px 14px', marginBottom: 12, textAlign: 'right' }}>
          <div style={{ minHeight: 22, fontSize: 15, color: 'var(--cs-text-sub)', wordBreak: 'break-all' }}>{expr || '0'}</div>
          <div style={{ minHeight: 30, fontSize: 24, fontWeight: 500, color: 'var(--cs-rc-owe)' }}>{value !== null && hasOperator(expr) ? `= ${value}` : ''}</div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
          {KEYS.flat().map(k => {
            const isOp = OPS.includes(k) || k === '='
            return (
              <button
                key={k}
                onClick={() => press(k)}
                style={{
                  height: 48, borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 18, fontWeight: 500,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: isOp ? 'var(--cs-rc-stamp)' : 'var(--cs-soft)', color: isOp ? 'var(--cs-rc-stamp-text)' : 'var(--cs-text)',
                }}
              >
                {k === '⌫' ? <Delete size={20} /> : k}
              </button>
            )
          })}
          <button
            onClick={confirm}
            disabled={committed === ''}
            style={{
              height: 48, borderRadius: 6, border: 'none', fontSize: 16, fontWeight: 500, color: 'var(--cs-rc-stamp-text)',
              background: committed !== '' ? 'var(--cs-rc-stamp)' : 'var(--cs-line-soft)',
              cursor: committed !== '' ? 'pointer' : 'not-allowed',
            }}
          >
            {t('common.confirm')}
          </button>
        </div>
      </div>
    </>
  )
}

export default CalculatorModal
