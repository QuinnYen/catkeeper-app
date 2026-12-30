// 二級頁資料讀到之前的整頁骨架：header 長得和載入後一樣（返回鍵可按），下面是高度接近實際卡片的閃爍方塊。
import type { ReactNode } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { BackButton } from '@/components/ui/icon-button'

interface Props {
  title: string
  onBack: () => void
  /** 標題列下方 header 內各列的高度（px），例如類型切換鈕 */
  headerRows?: number[]
  /** 內容區各張卡片的高度（px） */
  blocks: number[]
  /** 載入後有底部列的頁面，骨架也放同一條（格子不會事後才冒出來） */
  tabBar?: ReactNode
}

export const SkeletonBlock = ({ height, onHeader = false }: { height: number; onHeader?: boolean }) => (
  <span className="cs-sk" style={{ width: '100%', height, margin: 0, borderRadius: 6, flexShrink: 0, ...(onHeader && { opacity: 0.25 }) }} />
)

const PageSkeleton = ({ title, onBack, headerRows = [], blocks, tabBar }: Props) => {
  const { t } = useI18n()
  return (
    <div aria-busy="true" style={{ minHeight: '100vh', background: 'var(--cs-bg)' }}>
      <span className="sr-only" role="status">{t('common.loading')}</span>
      <div className="cs-header cs-header-static" style={{ background: 'var(--cs-rc-head)', position: 'relative' }}>
        <div className="cs-header-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <BackButton onClick={onBack} tone="onBrand" aria-label={t('common.back')}>‹</BackButton>
          <div style={{ color: '#fff', fontSize: 16, fontWeight: 500 }}>{title}</div>
        </div>
        {headerRows.map((height, i) => <div key={i} aria-hidden="true" style={{ marginTop: 12 }}><SkeletonBlock height={height} onHeader /></div>)}
      </div>
      <div className="cs-body" aria-hidden="true" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {blocks.map((height, i) => <SkeletonBlock key={i} height={height} />)}
      </div>
      {tabBar}
    </div>
  )
}

export default PageSkeleton
