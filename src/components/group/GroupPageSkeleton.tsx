// 群組頁在群組文件讀到之前的骨架：header（返回鍵可按、頭像列、總金額卡）與支出列表，位置和 GroupPage 一致。
import { useI18n } from '../../i18n/I18nProvider'
import { SkeletonBlock } from '../PageSkeleton'
import RowsSkeleton from '../RowsSkeleton'
import GroupTabBar from '../GroupTabBar'
import { BackButton } from '@/components/ui/icon-button'

const GroupPageSkeleton = ({ groupId, onBack }: { groupId: string; onBack: () => void }) => {
  const { t } = useI18n()
  return (
    <div aria-busy="true" style={{ minHeight: '100vh', background: 'var(--cs-bg)' }}>
      <span className="sr-only" role="status">{t('common.loading')}</span>
      <div className="cs-header cs-header-static" style={{ background: 'var(--cs-rc-head)', padding: '16px 16px 24px', position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <BackButton tone="onBrand" onClick={onBack} aria-label={t('common.back')} style={{ flexShrink: 0 }}>‹</BackButton>
          <div aria-hidden="true" style={{ width: '45%' }}><SkeletonBlock height={20} onHeader /></div>
        </div>
        <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ width: '40%' }}><SkeletonBlock height={28} onHeader /></div>
          <SkeletonBlock height={96} onHeader />
        </div>
      </div>
      <div className="cs-body" aria-hidden="true" style={{ padding: '10px 16px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ width: '30%' }}><SkeletonBlock height={20} /></div>
        <RowsSkeleton rows={6} height={62} />
      </div>
      <GroupTabBar groupId={groupId} active="book" />
    </div>
  )
}

export default GroupPageSkeleton
