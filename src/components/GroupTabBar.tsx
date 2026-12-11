// 群組內頁共用底部導覽列：群組（回分帳根頁 /split）／帳目／新增（中間凸起）／結算／匯率。樣式比照個人記帳的 LedgerTabBar。
// 首頁不在這裡：從群組回「群組」（分帳根頁），首頁圓鈕在那一頁的右上角。
// active：目前頁對應的格子（'book' | 'add' | 'settle'），編輯頁等不屬於任何一格時傳 null。
// action：中間凸起格子的動作鈕 { label, onClick, disabled, busy, Icon?, tone? }；有傳時換成圓形鈕，預設是綠色打勾（新增／編輯頁的送出），
//   明細頁傳 Icon（鉛筆）與 tone: 'stamp' 變成橘色「編輯」。
import { useNavigate } from 'react-router-dom'
import { Users, BookOpen, Plus, Scale, ArrowLeftRight, Check } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
import { useGoRoot } from '../hooks/useGoRoot'
import TabBarFab from './TabBarFab'
import { ROUTES } from '../routes'
import type { TabBarAction } from './tabBar'

const GroupTabBar = ({ groupId, active = null, action = null }: { groupId: string; active?: string | null; action?: TabBarAction | null }) => {
  const navigate = useNavigate()
  const goRoot = useGoRoot()
  const { t } = useI18n()
  const tabs = [
    { id: 'groups', Icon: Users, label: 'tab.group', to: ROUTES.split },
    { id: 'book', Icon: BookOpen, label: 'tab.groupBook', to: ROUTES.group(groupId) },
    { id: 'add', Icon: Plus, label: 'tab.add', to: ROUTES.groupAdd(groupId) },
    { id: 'settle', Icon: Scale, label: 'tab.settle', to: ROUTES.groupSettle(groupId) },
    { id: 'fx', Icon: ArrowLeftRight, label: 'tab.fx', to: ROUTES.fx },
  ]

  return (
    <nav
      className="cs-tabbar"
      style={{
        background: 'var(--cs-card)', borderTop: '0.5px solid var(--cs-border)', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', alignItems: 'end',
        padding: '6px 0 calc(6px + env(safe-area-inset-bottom, 0px))', position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 10,
      }}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === active
        // 群組（分帳根頁）、匯率是別的根頁：用 goRoot 換掉整個記錄，返回鍵才不會繞回群組內頁
        const go = () => !isActive && (tab.id === 'groups' || tab.id === 'fx' ? goRoot(tab.to) : navigate(tab.to))
        if (tab.id === 'add' && action) {
          return <TabBarFab key={tab.id} Icon={action.Icon || Check} tone={action.tone || 'success'} strokeWidth={action.Icon ? 2.4 : 2.8} label={action.label} onClick={action.onClick} disabled={action.disabled} busy={action.busy} />
        }
        if (tab.id === 'add') {
          // 已在新增頁就不再顯示凸起的新增鈕（留空格維持其他分頁的位置）
          if (isActive) return <span key={tab.id} aria-hidden="true" />
          return <TabBarFab key={tab.id} Icon={Plus} label={t(tab.label)} onClick={go} />
        }
        const color = isActive ? 'var(--cs-rc-owe)' : 'var(--cs-text-sub)'
        return (
          <button
            key={tab.id}
            onClick={go}
            aria-label={t(tab.label)}
            aria-current={isActive ? 'page' : undefined}
            style={{ background: 'none', border: 'none', cursor: isActive ? 'default' : 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '2px 0', WebkitTapHighlightColor: 'transparent' }}
          >
            <tab.Icon size={22} color={color} strokeWidth={isActive ? 2.4 : 1.8} />
            <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: isActive ? 700 : 500, color }}>{t(tab.label)}</span>
          </button>
        )
      })}
    </nav>
  )
}

export default GroupTabBar
