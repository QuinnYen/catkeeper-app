// 全站唯一的頁首（群組內頁除外，它們有自己的封面／返回列）。捲動時固定在最上方。
// 一列三欄：左側「返回」鈕（有 onBack）或「首頁」鈕（功能根頁；入口頁 /home 與分帳根頁不放），leftExtra 接在旁邊；中間是 title（可加一行 subtitle），在左右按鈕之間置中；右側是 extra（該頁的按鈕）和「菜單」鈕。
// 左右按鈕同一款外框＋文字，一看就知道可以點。children 接在下面（例如帳本的收支、旅程總額）。
// 入口頁與分帳根頁不放標題，改在左側顯示頭像＋招呼語＋姓名，點了展開帳號選單（說明、官方帳號、贊助、登出；帳號設定在「菜單」裡）。
// 其他頁離線時在中間欄顯示離線說明。
import { useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronLeft, CloudOff, House } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useGoRoot } from '../hooks/useGoRoot'
import { ROUTES } from '../routes'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import Avatar from './Avatar'
import HomeButton from './HomeButton'
import { getGreeting } from '../utils/greeting'
import { useAccountMenu, menuItemStyle } from './useAccountMenu'
import { useEscClose } from '../hooks/useEscClose'
import useOnlineStatus from '../hooks/useOnlineStatus'
import { usePendingCount } from '../hooks/useOutbox'

interface Props {
  leftExtra?: ReactNode
  extra?: ReactNode
  title?: ReactNode
  subtitle?: ReactNode
  onBack?: () => void
  children?: ReactNode
}

const UserHeader = ({ leftExtra, extra, title, subtitle, onBack, children }: Props) => {
  const { user } = useApp()
  const { t } = useI18n()
  const goRoot = useGoRoot()
  const { pathname } = useLocation()
  const nav = onBack
    ? { Icon: ChevronLeft, label: t('common.back'), onClick: onBack }
    : pathname === ROUTES.home || pathname === ROUTES.split ? null : { Icon: House, label: t('tab.home'), onClick: () => goRoot(ROUTES.home) }
  const [{ Icon: GreetingIcon, key: greetingKey }] = useState(getGreeting)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const { items } = useAccountMenu(() => setPos(null))
  useEscClose(() => setPos(null), !!pos)
  const online = useOnlineStatus()
  const pending = usePendingCount() // 離線期間排隊、還沒送到伺服器的寫入筆數

  const toggle = () => {
    if (pos) return setPos(null)
    const r = btn.current!.getBoundingClientRect()
    setPos({ top: r.bottom + 10, left: Math.max(12, r.left) })
  }
  const showUser = pathname === ROUTES.home || pathname === ROUTES.split
  const offlineNote = t('offline.syncNote') + (pending > 0 ? t('offline.pendingCount', { n: pending }) : '')

  return (
    <>
    <div className="cs-header" style={{ background: 'var(--cs-rc-head)', color: 'var(--cs-rc-head-text)' }}>
      <div className="cs-header-row" style={{ display: 'grid', gridTemplateColumns: showUser ? 'minmax(0, 1fr) auto' : 'auto minmax(0, 1fr) auto', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        {nav && (
          <button
            className="cs-homebtn"
            onClick={nav.onClick}
            style={{ color: 'var(--cs-rc-head-text)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: 'pointer', flexShrink: 0, alignSelf: 'flex-start', WebkitTapHighlightColor: 'transparent' }}
          >
            <span style={{ display: 'grid', placeItems: 'center', width: 36, height: 36, border: '1.5px solid currentColor', borderRadius: 9, boxSizing: 'border-box' }}><nav.Icon size={22} strokeWidth={2} aria-hidden="true" /></span>
            <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 500 }}>{nav.label}</span>
          </button>
        )}
        {leftExtra}
        {showUser && (
          <button
            ref={btn}
            onClick={toggle}
            aria-haspopup="menu"
            aria-expanded={!!pos}
            style={{ background: 'none', border: 'none', padding: 0, color: 'inherit', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', minWidth: 0, WebkitTapHighlightColor: 'transparent' }}
          >
            <Avatar src={user?.avatar} name={user?.name} size={38} style={{ background: 'var(--cs-soft-2)', border: '2px solid var(--cs-rc-stamp)' }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ opacity: 0.75, fontSize: 11, display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
                {online
                  ? <GreetingIcon size={12} color="var(--cs-rc-stamp)" style={{ flexShrink: 0 }} />
                  : <CloudOff size={12} style={{ flexShrink: 0 }} />}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{online ? t(greetingKey) : offlineNote}</span>
              </div>
              <div style={{ fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                {!online && <span style={{ flexShrink: 0, fontSize: 12, fontWeight: 700 }}>[{t('offline.mode')}]</span>}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user?.name}</span>
                <ChevronDown size={16} style={{ opacity: 0.8, flexShrink: 0, transform: pos ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
              </div>
            </div>
          </button>
        )}
        </div>
        {!showUser && (
          <div style={{ minWidth: 0, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
            {title && <div style={{ maxWidth: '100%', fontSize: 16, lineHeight: '20px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>}
            {subtitle && <div style={{ fontSize: 11, lineHeight: '14px', opacity: 0.85 }}>{subtitle}</div>}
            {!online && (
              <div style={{ fontSize: 11, lineHeight: '14px' }}><CloudOff size={12} aria-hidden="true" style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} /><b>[{t('offline.mode')}]</b> {offlineNote}</div>
            )}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12 }}>
          {extra}
          <HomeButton />
        </div>
      </div>
      {children}
    </div>

    {/* 選單放在 header 外：.cs-header 的 mask 會裁掉範圍外（含 fixed）的內容 */}
      {pos && (
        <>
          <div onClick={() => setPos(null)} style={{ position: 'fixed', inset: 0, zIndex: 100 }} />
          <div role="menu" style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 101, width: 220, background: 'var(--cs-rc-card)', borderRadius: 6, border: '0.5px solid var(--cs-rc-rule)', boxShadow: '0 6px 24px rgba(0,0,0,0.18)', padding: '2px 14px' }}>
            {items.map(({ Icon, label, href, onClick }, i) => {
              const content = <><Icon size={18} color="var(--cs-rc-sub)" />{label}</>
              return href
                ? <a key={label} role="menuitem" href={href} style={menuItemStyle(i)}>{content}</a>
                : <button key={label} role="menuitem" onClick={onClick} style={menuItemStyle(i)}>{content}</button>
            })}
          </div>
        </>
      )}
    </>
  )
}

export default UserHeader
