// 帳目列左邊的圓形圖示（帳戶明細、旅程、記帳首頁、旅程明細共用）：支出與收入用類別圖示，轉帳用 ⇄。tone 是圖示顏色。
import { ArrowLeftRight } from 'lucide-react'
import { useLedger } from './LedgerContext'
import LedgerIcon from './LedgerIcon'
import { categoryIconKey } from './iconKeys'
import type { Transaction } from '../../types/ledger'

const TxBadge = ({ tx, tone }: { tx: Transaction; tone: string }) => {
  const { categories } = useLedger()
  return (
    <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: '50%', display: 'grid', placeItems: 'center', flexShrink: 0, background: 'var(--cs-soft)', color: tone }}>
      {tx.type === 'transfer' ? <ArrowLeftRight size={18} /> : <LedgerIcon name={categoryIconKey(categories, tx.type, tx.category)} size={18} />}
    </span>
  )
}

export default TxBadge
