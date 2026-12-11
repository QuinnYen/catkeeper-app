// 顯示一個精選圖示（類別、帳戶共用）。name 不在清單裡（舊資料、以後被移除的 key）退回通用圖示。裝飾用，不唸出來。
import type { ComponentProps } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ICON_COMPONENTS } from './iconComponents'
import { DEFAULT_ICON } from './iconKeys'

const ICONS: Record<string, LucideIcon> = ICON_COMPONENTS

const LedgerIcon = ({ name, size = 18, ...rest }: { name: string; size?: number } & Omit<ComponentProps<LucideIcon>, 'name' | 'size'>) => {
  const Icon = ICONS[name] ?? ICONS[DEFAULT_ICON]
  return <Icon size={size} aria-hidden="true" {...rest} />
}

export default LedgerIcon
