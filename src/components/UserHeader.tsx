// 全站唯一的頁首（群組內頁除外，它們有自己的封面／返回列）。捲動時固定在最上方。
// 第一列：頭像（38px）＋招呼語＋姓名＋小箭頭（點了展開帳號選單：設定、官方帳號、登出），右側是「菜單」鈕；extra 放在「菜單」左邊（例如記帳頁的發票、搜尋）。
// 第二列（有 title／onBack／actions 才出現）：返回鍵、標題、該頁的按鈕。children 接在下面（月份切換、餘額等）。
// 第二列高 16px、上距 7px，按鈕用負邊距放大可點範圍，和匯率計算機的旅程連結列同高，互切不跳動。
import { useRef, useState, type ReactNode } from 'react'
import { ChevronDown, CloudOff } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import Avatar from './Avatar'
import HomeButton from './HomeButton'
import { BackButton } from '@/components/ui/icon-button'
import { getGreeting } from '../utils/greeting'
import { useAccountMenu, menuItemStyle } from './useAccountMenu'
import useOnlineStatus from '../hooks/useOnlineStatus'
import { usePendingCount } from '../hooks/useOutbox'
import { useEscClose } from '../hooks/useEscClose'

interface Props {
  extra?: ReactNode
  title?: ReactNode
  onBack?: () => void
  backLabel?: string
  actions?: ReactNode
  children?: ReactNode
}

const UserHeader = ({ extra, title, onBack, backLabel, actions, children }: Props) => {
  const { user } = useApp()
  const { t } = useI18n()
  const [{ Icon: GreetingIcon, key: greetingKey }] = useState(getGreeting)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const items = useAccountMenu(() => setPos(null))
  useEscClose(() => setPos(null), !!pos)
  const online = useOnlineStatus()
  const pending = usePendingCount() // 離線期間排隊、還沒送到伺服器的寫入筆數

  const toggle = () => {
    if (pos) return setPos(null)
    const r = btn.current!.getBoundingClientRect()
    setPos({ top: r.bottom + 10, left: Math.max(12, r.left) })
  }

  return (
    <>
    <div className="cs-header" style={{ background: 'var(--cs-rc-head)', color: 'var(--cs-rc-head-text)' }}>
      <div className="cs-header-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <button
          ref={btn}
          onClick={toggle}
          aria-label={t('group.settings')}
          aria-haspopup="menu"
          aria-expanded={!!pos}
          style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', minWidth: 0, WebkitTapHighlightColor: 'transparent' }}
        >
          <Avatar src={user?.avatar} name={user?.name} size={38} style={{ background: 'var(--cs-soft-2)', border: '2px solid var(--cs-rc-stamp)' }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ color: 'var(--cs-rc-head-text)', opacity: 0.75, fontSize: 11, display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}>
              {online
                ? <GreetingIcon size={12} color="var(--cs-rc-stamp)" style={{ flexShrink: 0 }} />
                : <CloudOff size={12} color="var(--cs-rc-head-text)" style={{ flexShrink: 0 }} />}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{online ? t(greetingKey) : t('offline.syncNote') + (pending > 0 ? t('offline.pendingCount', { n: pending }) : '')}</span>
            </div>
            <div style={{ color: 'var(--cs-rc-head-text)', fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 2, minWidth: 0 }}>
              {!online && <span style={{ flexShrink: 0, fontSize: 12, fontWeight: 700, marginRight: 4 }}>[{t('offline.mode')}]</span>}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user?.name}</span>
              <ChevronDown size={16} color="var(--cs-rc-head-text)" style={{ opacity: 0.8, flexShrink: 0, transform: pos ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
            </div>
          </div>
        </button>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          {extra}
          <HomeButton />
        </div>
      </div>
      {(title || onBack || actions) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 16, marginTop: 7 }}>
          {onBack && <BackButton onClick={onBack} aria-label={backLabel ?? t('common.back')} style={{ width: 32, height: 36, margin: '-10px 0 -10px -6px' }}>‹</BackButton>}
          <div style={{ flex: 1, minWidth: 0, fontSize: 16, lineHeight: '16px', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
          {actions}
        </div>
      )}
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