// 帳號選單的項目（設定、官方帳號、登出），分兩處：settings（帳號設定）放在右上角「菜單」面板（HomeButton），items（說明、官方帳號、贊助、登出）是頂部使用者列的頭像選單。close：選了項目後要收起選單。
import { useNavigate } from 'react-router-dom'
import { Settings, BookOpen, Heart, LogOut } from 'lucide-react'
import { OFFICIAL_ACCOUNT_URL } from '../config/liff'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import LineIcon from './LineIcon'
import { learnUrl } from '../utils/learnUrl'
import { ROUTES } from '../routes'
import type { ComponentType, CSSProperties } from 'react'
import { confirmDialog } from '../utils/dialogs'

export interface AccountMenuItem {
  Icon: ComponentType<{ size?: number; color?: string }>
  label: string
  onClick?: () => void
  href?: string
}

export const useAccountMenu = (close: () => void): { settings: AccountMenuItem; items: AccountMenuItem[] } => {
  const { user, logout } = useApp()
  const { t, lang } = useI18n()
  const navigate = useNavigate()
  const handleLogout = async () => {
    close()
    if (await confirmDialog(user?.guest ? t('home.logoutConfirmGuest') : t('home.logoutConfirm'))) logout()
  }
  const settings: AccountMenuItem = { Icon: Settings, label: t('account.settings'), onClick: () => { close(); navigate(ROUTES.settings) } }
  const items: AccountMenuItem[] = [
    // 說明網站是 public/learn/ 的靜態頁，不在 SPA 路由內；另開分頁，使用者不會離開正在記的帳。選單項目用 onClick 而不是 href，才能指定另開分頁
    { Icon: BookOpen, label: t('group.menu.help'), onClick: () => { close(); window.open(learnUrl(lang), '_blank', 'noopener,noreferrer') } },
    { Icon: LineIcon, label: t('group.menu.official'), href: OFFICIAL_ACCOUNT_URL },
    // 贊助與付費方案：訪客沒有帳號可以升級，不顯示
    ...(user?.guest ? [] : [{ Icon: Heart, label: t('support.menu'), onClick: () => { close(); navigate(ROUTES.support) } }]),
    { Icon: LogOut, label: t('home.menu.logout'), onClick: handleLogout },
  ]
  return { settings, items }
}

export const menuItemStyle = (i: number): CSSProperties => ({ width: '100%', padding: '14px 4px', background: 'none', border: 'none', borderTop: i === 0 ? 'none' : '0.5px solid var(--cs-rc-rule)', display: 'flex', alignItems: 'center', gap: 12, fontSize: 14, color: 'var(--cs-rc-ink)', cursor: 'pointer', textAlign: 'left', textDecoration: 'none', boxSizing: 'border-box' })
