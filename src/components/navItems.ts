// 五個大功能（側欄 AppNav 與右上角功能切換面板 HomeButton 共用）。needsAccount：訪客用不到（灰色）。
import { House, BookOpen, Users, PiggyBank, ArrowLeftRight, type LucideIcon } from 'lucide-react'
import { ROUTES } from '../routes.ts'

export interface NavItem { id: string; path: string; Icon: LucideIcon; label: string; needsAccount?: boolean }

export const NAV_ITEMS: NavItem[] = [
  { id: 'home', path: ROUTES.home, Icon: House, label: 'tab.home' },
  { id: 'ledger', path: ROUTES.ledger, Icon: BookOpen, label: 'tab.ledger', needsAccount: true },
  { id: 'split', path: ROUTES.split, Icon: Users, label: 'tab.split' },
  { id: 'goals', path: ROUTES.savings, Icon: PiggyBank, label: 'tab.goals', needsAccount: true },
  { id: 'fx', path: ROUTES.fx, Icon: ArrowLeftRight, label: 'tab.fx' },
]
