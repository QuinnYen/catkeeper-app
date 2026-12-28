// 記帳表單（ExpenseForm、PayerSplitFields）共用的樣式
import type { CSSProperties } from 'react'

// 長得像 shadcn Input 的樣式：只給「不是 input 元素但要和輸入框並排、同高」的東西用（幣別選單按鈕、唯讀欄位）。
// 真正的輸入框一律用 components/ui/input.tsx（Input）、ui/native-select.tsx（NativeSelect）
export const inputStyle: CSSProperties = {
  width: '100%', height: 36, border: '1px solid var(--cs-border)', borderRadius: 6, boxSizing: 'border-box',
  padding: '4px 12px', fontSize: 14, color: 'var(--cs-text)', outline: 'none', background: 'transparent', boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
}
// 長得像 shadcn Card 的樣式：給接收 wrapStyle 的元件用；一般卡片請用 components/ui/card.tsx（Card）
export const cardStyle: CSSProperties = { background: 'var(--cs-card)', borderRadius: 12, border: '1px solid var(--cs-border)', padding: 14, boxShadow: '0 1px 2px rgba(0,0,0,0.05)' }
export const labelStyle: CSSProperties = { fontSize: 12, fontWeight: 500, color: 'var(--cs-text-sub)', marginBottom: 8 }
export const chipActiveStyle: CSSProperties = { background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontWeight: 500 }
export const chipIdleStyle: CSSProperties = { background: 'var(--cs-soft)', color: 'var(--cs-text-sub)', fontWeight: 400 }
