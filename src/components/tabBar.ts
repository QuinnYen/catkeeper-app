import type { LucideIcon } from 'lucide-react'

/** 底部列上一個一般項目（FeatureTabBar 的 start、second、fourth、end） */
export interface TabBarItem {
  Icon: LucideIcon
  /** i18n key */
  label: string
  onClick: () => void
  /** 用警示色（刪除） */
  danger?: boolean
}

/** 中間凸起鈕的動作（GroupTabBar 的 action） */
export interface TabBarAction {
  label: string
  onClick?: () => void
  disabled?: boolean
  busy?: boolean
  Icon?: LucideIcon
  tone?: 'stamp' | 'success'
}
