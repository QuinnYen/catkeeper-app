// /ledger/accounts?tab=group — 分帳同步分頁：每個快照帳戶一列（同步筆數、已導入筆數、淨額），不計入淨資產。
// 每頁 PAGE_SIZE 筆，頁碼在網址 ?page=；不足一頁的最後一頁留空補滿，按鈕位置不跳動。
import { useSearchParams } from 'react-router-dom'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from './LedgerContext'
import Pager, { PAGE_SIZE } from './Pager'
import { useImportedCounts } from './useImportedCounts'
import { snapshotAccountId } from './paths'
import { Card } from '@/components/ui/card'

const ROW_H = 64

const AccountGroupTab = () => {
  const { accounts, links } = useLedger()
  const { t, fmt } = useI18n()
  const imported = useImportedCounts(links.map((l) => l.id))
  const importedOf = (accountId: string) => imported[links.find((l) => snapshotAccountId(l.id) === accountId)?.id ?? '']
  const [params, setParams] = useSearchParams()
  const list = accounts.filter((a) => a.kind === 'group')
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE))
  const page = Math.min(Math.max(1, Number(params.get('page')) || 1), pages)
  const goPage = (n: number) => { setParams({ tab: 'group', ...(n > 1 ? { page: String(n) } : {}) }, { replace: true }); window.scrollTo({ top: 0 }) }
  const shown = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  if (list.length === 0) {
    return <Card className="block flex-row gap-0 py-0" style={{ padding: 16, fontSize: 13, color: 'var(--cs-text-mute)', textAlign: 'center' }}>{t('ledger.accounts.group.empty')}</Card>
  }

  return (
    <>
      <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', margin: '4px 2px 0' }}>{t('ledger.accounts.snapshots')}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {shown.map((a) => (
          <Card className="block flex-row gap-0 py-0" style={{ height: ROW_H, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '0 14px', color: 'var(--cs-text)' }} key={a.id}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
              <span style={{ display: 'block', fontSize: 11.5, color: 'var(--cs-text-sub)', marginTop: 2 }}>{importedOf(a.id) > 0 && `${t('ledger.link.imported', { n: importedOf(a.id) })} · `}{t('ledger.accounts.snapshotNote', { n: a.syncedCount ?? 0 })}</span>
            </span>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{fmt.money(a.syncedNet ?? 0, a.currency)}</span>
          </Card>
        ))}
        {pages > 1 && Array.from({ length: PAGE_SIZE - shown.length }, (_, i) => <div key={`pad${i}`} aria-hidden="true" style={{ height: ROW_H }} />)}
      </div>
      {pages > 1 && <Pager page={page} pages={pages} onChange={goPage} />}
    </>
  )
}

export default AccountGroupTab
