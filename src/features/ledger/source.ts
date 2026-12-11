import type { TFn } from '../../types/i18n.ts'
import type { TxSource } from '../../types/ledger.ts'

type WithSource = { source?: TxSource } | null | undefined
// 帳目來源（transactions.source）的判斷
// 快照帳目：從群組同步來、尚未匯入帳戶的帳目。它不影響任何帳戶餘額，匯入後（detached）才變成一般帳目
export const isSnapshotTx = (tx: WithSource) => tx?.source?.type === 'group' && tx.source.detached !== true

// 帳目列上的分群標籤：群組同步來的帳目標「分帳」，還沒匯入帳戶的快照再註明「未入帳」（不影響帳戶餘額）；其他回傳 null。t 是 i18n 的 t
export const groupTag = (tx: WithSource, t: TFn) => (tx?.source?.type !== 'group' ? null : t(isSnapshotTx(tx) ? 'ledger.row.groupSnapshot' : 'ledger.row.groupImported'))
