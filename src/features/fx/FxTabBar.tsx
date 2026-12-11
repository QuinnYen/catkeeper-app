// 匯率各主頁（計算機、幣別、設定）的底部導覽列：匯率／明細（目前旅程的明細）／幣別／設定／分帳，五個樣式一致（沒有凸起鈕）。
// active：目前所在頁對應的格子（'fx' | 'detail' | 'currencies' | 'settings'），那一格標示起來、不能點，避免一層一層堆頁；預設 'fx'（計算機）。
// 訪客沒有旅程與設定：onDetail、onSettings 沒給就不顯示，剩下的平均分欄。
// 底部列的格子是同層分頁：切換用 replace（取代目前這一筆記錄），不往瀏覽記錄堆，手機返回鍵才不會在各分頁間來回；去「分帳」是離開匯率區，維持一般跳頁。
import type { CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeftRight, List, Users, Coins, Settings } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { useGoRoot } from '../../hooks/useGoRoot'
import { ROUTES } from '../../routes'

const cell: CSSProperties = { background: 'none', border: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '2px 0', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }

// 底部列實際高度（不含 safe-area，實測 55）：頁面用它預留貼齊的空間
export const FX_TABBAR_HEIGHT = 55

const FxTabBar = ({ active = 'fx', onDetail, onCurrencies, onSettings }: { active?: 'fx' | 'detail' | 'currencies' | 'settings'; onDetail?: () => void; onCurrencies: () => void; onSettings?: () => void }) => {
  const navigate = useNavigate()
  const goRoot = useGoRoot()
  const { t } = useI18n()
  const items = [
    { id: 'fx', Icon: ArrowLeftRight, label: 'tab.fx', onClick: () => navigate(ROUTES.fx, { replace: true }) },
    onDetail && { id: 'detail', Icon: List, label: 'fx.tab.detail', onClick: onDetail },
    { id: 'currencies', Icon: Coins, label: 'fx.tab.currencies', onClick: onCurrencies },
    onSettings && { id: 'settings', Icon: Settings, label: 'fx.tab.settings', onClick: onSettings },
    { id: 'split', Icon: Users, label: 'tab.split', onClick: () => goRoot(ROUTES.split) },
  ].filter((item): item is NonNullable<typeof item> => !!item)
  return (
    <nav
      className="cs-tabbar"
      style={{
        background: 'var(--cs-card)', borderTop: '0.5px solid var(--cs-border)', display: 'grid', gridTemplateColumns: `repeat(${items.length}, 1fr)`, alignItems: 'end',
        padding: '6px 0 calc(6px + env(safe-area-inset-bottom, 0px))', position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 10,
      }}
    >
      {items.map(({ id, Icon, label, onClick }) => id === active ? (
        <div key={label} aria-current="page" style={{ ...cell, cursor: 'default' }}>
          <Icon size={22} color="var(--cs-rc-stamp)" strokeWidth={2} />
          <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 600, color: 'var(--cs-rc-stamp)' }}>{t(label)}</span>
        </div>
      ) : (
        <button key={label} onClick={onClick} aria-label={t(label)} style={cell}>
          <Icon size={22} color="var(--cs-text-sub)" strokeWidth={1.8} />
          <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 500, color: 'var(--cs-text-sub)' }}>{t(label)}</span>
        </button>
      ))}
    </nav>
  )
}

export default FxTabBar
