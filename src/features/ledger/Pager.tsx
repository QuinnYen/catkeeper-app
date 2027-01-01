// 清單分頁按鈕（‹ 1 2 3 ›）。帳戶頁的「旅程」與「群組同步」分頁共用，每頁 PAGE_SIZE 筆。
import { useI18n } from '../../i18n/I18nProvider'
import { Button } from '@/components/ui/button'

export const PAGE_SIZE = 5

const Pager = ({ page, pages, onChange }: { page: number; pages: number; onChange: (n: number) => void }) => {
  const { t } = useI18n()
  return (
    <nav aria-label={t('ledger.trips.page', { n: page })} style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 14 }}>
      <Button variant="outline" size="icon-sm" onClick={() => onChange(page - 1)} disabled={page === 1} aria-label={t('ledger.trips.prevPage')}>‹</Button>
      {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
        <Button key={n} variant={n === page ? 'default' : 'outline'} size="icon-sm" onClick={() => onChange(n)} aria-current={n === page ? 'page' : undefined} aria-label={t('ledger.trips.page', { n })}>{n}</Button>
      ))}
      <Button variant="outline" size="icon-sm" onClick={() => onChange(page + 1)} disabled={page === pages} aria-label={t('ledger.trips.nextPage')}>›</Button>
    </nav>
  )
}

export default Pager
