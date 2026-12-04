// 帳戶明細頁與旅程分頁共用的一列帳目：點一下開記帳面板編輯（快照帳目開唯讀面板，見 LedgerProvider）。
// perspective（選填）：從某個帳戶的角度看，金額顯示成「這個帳戶的增減」（帳戶幣別，和餘額對得上）；沒給就顯示帳目本身的金額與幣別。
import { ArrowLeftRight } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from './LedgerContext'
import { entryHeadline } from './entryDraft'
import { balanceDeltas } from './balance'
import { groupTag } from './source'
import LedgerIcon from './LedgerIcon'
import { categoryIconKey } from './iconKeys'

const TxRow = ({ tx, perspective }) => {
  const { ledger, accounts, trips, excludedTrips, categories, catName, openEntry } = useLedger()
  const { t, fmt } = useI18n()
  const base = ledger.baseCurrency
  const transfer = tx.type === 'transfer'
  const category = catName(tx.type, tx.category)
  const account = accounts.find((a) => a.id === tx.accountId)
  const to = transfer ? accounts.find((a) => a.id === tx.toAccountId) : null
  // 旅程帳目看 tripId；群組同步來的帳目看它的群組綁在哪一趟旅程（垃圾桶中的旅程不算）
  const trip = tx.tripId ? trips.find((x) => x.id === tx.tripId) : tx.source?.groupId ? trips.find((x) => !x.deletedAt && x.groupId === tx.source.groupId) : null

  let amountText
  let tone = transfer ? 'var(--cs-text-sub)' : tx.type === 'income' ? 'var(--cs-rc-get)' : 'var(--cs-rc-owe)'
  const delta = perspective ? balanceDeltas(tx)[perspective.id] : undefined
  if (perspective && delta !== undefined) {
    amountText = `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${fmt.money(Math.abs(delta), perspective.currency)}`
    tone = delta > 0 ? 'var(--cs-rc-get)' : 'var(--cs-rc-owe)'
  } else if (perspective) {
    // 快照帳目不影響餘額
    amountText = fmt.money(tx.amount, tx.currency)
  } else {
    amountText = transfer ? fmt.money(tx.amount, tx.currency) : `${tx.type === 'income' ? '+' : '−'}${fmt.money(tx.amount, tx.currency)}`
  }

  const sub = [
    transfer ? `${account?.name ?? ''} → ${to?.name ?? ''}` : perspective ? null : account?.name,
    !transfer && (tx.title || tx.note) ? category : null,
    trip ? t('ledger.row.tripTag', { name: trip.name }) : null,
    groupTag(tx, t),
    trip && excludedTrips?.has(trip.id) ? t('ledger.row.uncounted') : null,
    !transfer && tx.currency !== base ? `≈ ${fmt.money(tx.baseAmount, base)}` : null,
  ].filter(Boolean).join(' · ')
  const headline = transfer ? (tx.note || t('ledger.kind.transfer')) : entryHeadline(tx, () => category)
  const iconName = transfer ? null : categoryIconKey(categories, tx.type, tx.category)

  return (
    <button
      onClick={() => openEntry(tx)}
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', background: 'none', border: 'none', borderBottom: '0.5px solid var(--cs-border)', textAlign: 'left', cursor: 'pointer' }}
    >
      <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: '50%', display: 'grid', placeItems: 'center', flexShrink: 0, background: 'var(--cs-soft)', color: tone }}>{iconName ? <LedgerIcon name={iconName} size={18} /> : <ArrowLeftRight size={18} aria-hidden="true" />}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 500, color: 'var(--cs-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{headline}</span>
        {sub && <span style={{ display: 'block', fontSize: 11.5, color: 'var(--cs-text-sub)', marginTop: 2 }}>{sub}</span>}
      </span>
      <span style={{ fontSize: 15, fontWeight: 600, color: tone, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{amountText}</span>
    </button>
  )
}

export default TxRow
