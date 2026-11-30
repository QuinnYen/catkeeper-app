// 目標區的底部導覽列：目標（根頁 /savings）／記帳／新增目標（中間凸起）／分帳／匯率。首頁在各頁右上角（components/HomeButton.jsx）。
// active：目前頁對應的格子（'goals'）。中間凸起鈕由呼叫端給 onCreate：列表頁是「新增目標」（開彈出視窗），目標明細頁是「新增紀錄」（createLabel 換掉文字）。
// 其他格都是別的功能根頁，用 goRoot 換掉整個瀏覽記錄，返回鍵才不會繞回目標區。
import { PiggyBank, BookOpen, Plus, Users, ArrowLeftRight } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
import { useGoRoot } from '../hooks/useGoRoot'
import { ROUTES } from '../routes'

const TABS = [
  { id: 'goals', Icon: PiggyBank, label: 'tab.goals', to: ROUTES.savings },
  { id: 'ledger', Icon: BookOpen, label: 'tab.ledger', to: ROUTES.ledger },
  { id: 'add' },
  { id: 'split', Icon: Users, label: 'tab.split', to: ROUTES.split },
  { id: 'fx', Icon: ArrowLeftRight, label: 'tab.fx', to: ROUTES.fx },
]

const cell = { background: 'none', border: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '2px 0', WebkitTapHighlightColor: 'transparent' }

const GoalsTabBar = ({ active = 'goals', createLabel = 'tab.addGoal', onCreate }) => {
  const goRoot = useGoRoot()
  const { t } = useI18n()

  return (
    <nav
      className="cs-tabbar"
      style={{
        background: 'var(--cs-card)', borderTop: '0.5px solid var(--cs-border)', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', alignItems: 'end',
        padding: '6px 0 calc(6px + env(safe-area-inset-bottom, 0px))', position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 10,
      }}
    >
      {TABS.map((tab) => {
        if (tab.id === 'add') {
          return (
            <button key={tab.id} onClick={onCreate} aria-label={t(createLabel)} style={{ ...cell, cursor: 'pointer', marginTop: -22 }}>
              <span style={{ width: 48, height: 48, borderRadius: '50%', background: 'var(--cs-rc-stamp)', display: 'grid', placeItems: 'center', boxShadow: '0 3px 10px rgba(0,0,0,0.25)' }}>
                <Plus size={26} color="var(--cs-rc-stamp-text)" strokeWidth={2.4} />
              </span>
              <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 600, color: 'var(--cs-rc-stamp)' }}>{t(createLabel)}</span>
            </button>
          )
        }
        const isActive = tab.id === active
        const color = isActive ? 'var(--cs-rc-owe)' : 'var(--cs-text-sub)'
        return (
          <button
            key={tab.id} onClick={() => !isActive && goRoot(tab.to)} aria-label={t(tab.label)} aria-current={isActive ? 'page' : undefined}
            style={{ ...cell, cursor: isActive ? 'default' : 'pointer' }}
          >
            <tab.Icon size={22} color={color} strokeWidth={isActive ? 2.4 : 1.8} />
            <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: isActive ? 700 : 500, color }}>{t(tab.label)}</span>
          </button>
        )
      })}
    </nav>
  )
}

export default GoalsTabBar
