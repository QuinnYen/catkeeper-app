// 右上角的「功能切換」鈕（框住的 2×2 方塊圖示、右下角箭頭徽章，下方「菜單」字樣）：點開小面板，列出首頁、記帳、分帳、目標、匯率，點選就切到該功能；分隔線下面是「帳號設定」（P30，原本是直接回首頁）。
// 匯率、記帳各頁用它當離開功能區的出口，底部列不放首頁，不會誤點跳出去；訪客的記帳與目標灰色，點了提示。
// 換頁用 useGoRoot 換掉整個瀏覽記錄，返回鍵不會繞回原本的功能。
// 面板用 portal 放在 body：.cs-header 的 mask 會裁掉 header 範圍外的內容。
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { useEscClose } from '../hooks/useEscClose'
import { useApp } from '../context/AppContext'
import { useI18n } from '../i18n/I18nProvider'
import { useGoRoot } from '../hooks/useGoRoot'
import { navSectionOf } from '../utils/navSection'
import { prefetchHandlers } from '../features/home/prefetch.ts'
import { NAV_ITEMS } from './navItems'
import { useAccountMenu } from './useAccountMenu'
import type { CSSProperties } from 'react'

const itemStyle: CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '12px 4px', background: 'none', border: 'none', borderTop: '0.5px solid var(--cs-rc-rule)', display: 'flex', alignItems: 'center', gap: 12, fontSize: 15, fontWeight: 500, color: 'var(--cs-rc-ink)', cursor: 'pointer', textAlign: 'left', WebkitTapHighlightColor: 'transparent' }

const HomeButton = () => {
  const goRoot = useGoRoot()
  const { user } = useApp()
  const { t } = useI18n()
  const { pathname } = useLocation()
  const btn = useRef<HTMLButtonElement>(null)
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null) // null | { top, right }
  const [hint, setHint] = useState(false)
  const current = navSectionOf(pathname)

  const close = () => { setPos(null); setHint(false) }
  const { settings } = useAccountMenu(close)
  useEscClose(close, !!pos)

  const toggle = () => {
    if (pos) return close()
    const r = btn.current!.getBoundingClientRect()
    setPos({ top: r.bottom + 10, right: Math.max(12, window.innerWidth - r.right) })
  }
  const pick = ({ path, needsAccount }: { path: string; needsAccount?: boolean }) => {
    if (user?.guest && needsAccount) return setHint(true)
    close()
    if (path !== pathname) goRoot(path)
  }

  return (
    <>
      <button
        ref={btn}
        className="cs-homebtn"
        onClick={toggle} aria-label={t('tab.switch')} aria-haspopup="menu" aria-expanded={!!pos}
        style={{ color: 'var(--cs-rc-head-text)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: 'pointer', flexShrink: 0, WebkitTapHighlightColor: 'transparent' }}
      >
        {/* 框住的 2×2 方塊＝切換功能；右下角的橘色小箭頭徽章提示這裡會展開選單 */}
        <span style={{ position: 'relative', display: 'block', width: 36, height: 36 }}>
          <span style={{ display: 'grid', placeItems: 'center', width: 36, height: 36, border: '1.5px solid currentColor', borderRadius: 9, boxSizing: 'border-box' }}>
            <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden="true" style={{ display: 'block' }}>
              <rect x="3.5" y="3.5" width="7" height="7" rx="1.8" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.8" />
              <rect x="3.5" y="13.5" width="7" height="7" rx="1.8" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.8" />
            </svg>
          </span>
          <span aria-hidden="true" style={{ position: 'absolute', right: -6, bottom: -5, width: 16, height: 16, borderRadius: '50%', background: 'var(--cs-rc-stamp)', border: '1.5px solid var(--cs-rc-head)', display: 'grid', placeItems: 'center' }}>
            <svg width={9} height={9} viewBox="0 0 24 24" fill="none" stroke="var(--cs-rc-stamp-text)" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
          </span>
        </span>
        <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 500 }}>{t('tab.switch')}</span>
      </button>
      {pos && createPortal(
        <>
          <div onClick={close} style={{ position: 'fixed', inset: 0, zIndex: 100 }} />
          <div role="menu" style={{ position: 'fixed', top: pos.top, right: pos.right, zIndex: 101, width: 200, maxWidth: 'calc(100vw - 24px)', background: 'var(--cs-rc-card)', borderRadius: 6, border: '0.5px solid var(--cs-rc-rule)', boxShadow: '0 8px 24px rgba(0,0,0,0.18)', padding: '4px 8px' }}>
            {NAV_ITEMS.map(({ id, path, Icon, label, needsAccount }, i) => {
              const locked = !!user?.guest && !!needsAccount
              const here = id === current
              return (
                <button
                  key={id}
                  role="menuitem"
                  aria-current={here ? 'page' : undefined}
                  aria-disabled={locked || undefined}
                  {...prefetchHandlers(id, locked, user)}
                  onClick={() => pick({ path, needsAccount })}
                  style={{ ...itemStyle, ...(i === 0 && { borderTop: 'none' }), ...(here && { fontWeight: 700, color: 'var(--cs-rc-stamp)' }), opacity: locked ? 0.5 : 1 }}
                >
                  <Icon size={20} strokeWidth={1.8} color={here ? 'var(--cs-rc-stamp)' : 'var(--cs-rc-sub)'} />
                  {t(label)}
                </button>
              )
            })}
            <button role="menuitem" onClick={settings.onClick} style={{ ...itemStyle, borderTop: '2px solid var(--cs-rc-rule)' }}>
              <settings.Icon size={20} color="var(--cs-rc-sub)" />{settings.label}
            </button>
            {hint && <div role="status" style={{ borderTop: '0.5px solid var(--cs-rc-rule)', padding: '8px 4px 6px', fontSize: 12, color: 'var(--cs-rc-sub)' }}>{t('tab.guestLocked')}</div>}
          </div>
        </>,
        document.body,
      )}
    </>
  )
}

export default HomeButton
