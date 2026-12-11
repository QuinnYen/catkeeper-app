// 記帳表單（ExpenseForm、PayerSplitFields）共用的樣式
import type { CSSProperties } from 'react'

export const inputStyle: CSSProperties = {
  width: '100%', border: '0.5px solid var(--cs-border)', borderRadius: 6,
  padding: '10px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'var(--cs-bg)',
}
export const cardStyle: CSSProperties = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }
export const labelStyle: CSSProperties = { fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }
export const chipActiveStyle: CSSProperties = { background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontWeight: 500 }
export const chipIdleStyle: CSSProperties = { background: 'var(--cs-soft)', color: 'var(--cs-text-sub)', fontWeight: 400 }
