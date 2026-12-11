// 目標、匯率共用的簡單底部導覽列：首頁（回入口頁 /home）／可選的中間凸起動作鈕。
// 格子固定落在 5 欄的第 1、3 欄，和其他底部列的首頁、中間凸起鈕位置一致。
// action：{ label（i18n key）, to } 或 { label, onClick }（不跳頁、開面板時用）。
// start：最左邊（第 1 欄）的項目 { Icon, label, onClick }，沒給就是「首頁」（回 /home）；匯率各頁用它換成「匯率」。
// second／fourth：第 2、4 欄的一般項目 { Icon, label, onClick }（旅程明細頁用：旅程總覽、編輯）。
// end：最右下角（第 5 欄）的一般項目 { Icon, label, onClick }，例如旅程管理頁的垃圾桶。第 5 欄可加 danger: true 用警示色（刪除）。
import { useNavigate } from 'react-router-dom'
import { House, Plus } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
import { useGoRoot } from '../hooks/useGoRoot'
import TabBarFab from './TabBarFab'
import { ROUTES } from '../routes'
import type { CSSProperties } from 'react'
import type { TabBarItem } from './tabBar'

const FeatureTabBar = ({ action, start, end, second, fourth }: { action?: { label: string; to?: string; onClick?: () => void }; start?: TabBarItem; end?: TabBarItem; second?: TabBarItem; fourth?: TabBarItem }) => {
  const navigate = useNavigate()
  const goRoot = useGoRoot()
  const { t } = useI18n()
  const cell: CSSProperties = { background: 'none', border: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '2px 0', WebkitTapHighlightColor: 'transparent' }

  return (
    <nav
      className="cs-tabbar"
      style={{
        background: 'var(--cs-card)', borderTop: '0.5px solid var(--cs-border)', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', alignItems: 'end',
        padding: '6px 0 calc(6px + env(safe-area-inset-bottom, 0px))', position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 10,
      }}
    >
      {(() => {
        const first = start ?? { Icon: House, label: 'tab.home', onClick: () => goRoot(ROUTES.home) }
        return (
          <button onClick={first.onClick} aria-label={t(first.label)} style={{ ...cell, gridColumn: 1, cursor: 'pointer' }}>
            <first.Icon size={22} color="var(--cs-text-sub)" strokeWidth={1.8} />
            <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 500, color: 'var(--cs-text-sub)' }}>{t(first.label)}</span>
          </button>
        )
      })()}
      {second && (
        <button onClick={second.onClick} aria-label={t(second.label)} style={{ ...cell, gridColumn: 2, cursor: 'pointer' }}>
          <second.Icon size={22} color="var(--cs-text-sub)" strokeWidth={1.8} />
          <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 500, color: 'var(--cs-text-sub)' }}>{t(second.label)}</span>
        </button>
      )}
      {action && (
        <TabBarFab Icon={Plus} label={t(action.label)} onClick={() => (action.onClick ? action.onClick() : navigate(action.to!))} style={{ gridColumn: 3 }} />
      )}
      {fourth && (
        <button onClick={fourth.onClick} aria-label={t(fourth.label)} style={{ ...cell, gridColumn: 4, cursor: 'pointer' }}>
          <fourth.Icon size={22} color="var(--cs-text-sub)" strokeWidth={1.8} />
          <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 500, color: 'var(--cs-text-sub)' }}>{t(fourth.label)}</span>
        </button>
      )}
      {end && (
        <button onClick={end.onClick} aria-label={t(end.label)} style={{ ...cell, gridColumn: 5, cursor: 'pointer' }}>
          <end.Icon size={22} color={end.danger ? 'var(--cs-danger)' : 'var(--cs-text-sub)'} strokeWidth={1.8} />
          <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 500, color: end.danger ? 'var(--cs-danger)' : 'var(--cs-text-sub)' }}>{t(end.label)}</span>
        </button>
      )}
    </nav>
  )
}

export default FeatureTabBar
