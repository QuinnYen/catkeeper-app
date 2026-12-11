// 個人帳本的資料提供者：載入帳本與帳戶，提供 LedgerContext，並放記帳面板與提示。
// /ledger/*（LedgerShell）與 /fx/*（匯率頁，旅程記帳）共用同一份（PersonalArea.tsx 的 PersonalLayout 放一個實例，切換時不卸載），沒有任何帳本時先問統計幣別再建立預設帳本（DefaultLedgerDialog）。
// embedded：嵌在別的頁面裡（設定 → 帳號的 CSV 區塊）：載入中只顯示一行字、沒有帳本時只提示（不彈出建立帳本的對話框、不佔滿整頁）。
// lite：匯率頁用，不訂閱群組連結與固定收支，也不跑群組同步與固定收支補入（那是個人記帳的事，在 /ledger 開啟時才做）。
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useApp } from '../../context/AppContext'
import { useI18n } from '../../i18n/I18nProvider'
import useToast from '../../hooks/useToast'
import Toast from '../../components/Toast'
import LoadingScreen from '../../components/LoadingScreen'
import { LedgerContext } from './LedgerContext'
import { useLedgers, useAccounts, useGroupLinks, useCategoryDocs, useRecurringRules, useTrips, useActiveLedger } from './hooks'
import { resolveCategories, categoryKeys, categoryName } from './categories'
import { hiddenTripIds, excludedTripIds } from './summary'
import { useLedgerSync } from './useLedgerSync'
import { useRecurringRun } from './useRecurringRun'
import { todayStr } from './dates'
import { subscribeLedgerId } from './prefs'
import DefaultLedgerDialog from './DefaultLedgerDialog'
import LedgerEntrySheet from './LedgerEntrySheet'
import SnapshotTxSheet from './SnapshotTxSheet'
import { isSnapshotTx } from './source'
import type { GroupLink, Transaction } from '../../types/ledger'
import type { EntryPreset } from './entryDraft'
import type { LedgerContextValue } from './LedgerContext'

const LedgerProvider = ({ lite = false, embedded = false, fallback = null, children }: { lite?: boolean; embedded?: boolean; fallback?: ReactNode; children?: ReactNode }) => {
  const { user } = useApp()
  const { t } = useI18n()
  const uid = user!.uid
  const ledgers = useLedgers(uid)
  const [ledger, setActiveLedger, savedLedgerId] = useActiveLedger(uid, ledgers)
  // 子集合不等帳本清單：清單還沒回來就先用本機記的上次帳本 id 訂閱，兩段等待變一段（見 prefs.ts 的 subscribeLedgerId）
  const ledgerId = subscribeLedgerId(ledger, savedLedgerId)
  const accounts = useAccounts(uid, ledgerId)
  // lite 不給帳本 id：hook 不訂閱，回傳 null；下面的同步與固定收支補入看到 null 就不動作
  const links = useGroupLinks(uid, lite ? undefined : ledgerId)
  const categoryDocs = useCategoryDocs(uid, ledgerId)
  const recurringRules = useRecurringRules(uid, lite ? undefined : ledgerId)
  const trips = useTrips(uid, ledgerId)
  // hiddenTrips：看不到的旅程 id（帳目列表與月曆排除）；excludedTrips：不計入統計的旅程 id（收支結餘、圖表、預算排除，含 hiddenTrips）。
  // 旅程載入前都是 null（月曆與統計顯示載入中）
  const hiddenTrips = useMemo(() => (trips ? hiddenTripIds(trips) : null), [trips])
  const excludedTrips = useMemo(() => (trips ? excludedTripIds(trips) : null), [trips])
  const categories = useMemo(() => resolveCategories(categoryDocs ?? []), [categoryDocs])
  const catName = useCallback((kind: string, key: string | undefined) => categoryName(categories, kind, key, t), [categories, t])
  const [selectedDate, setSelectedDate] = useState(() => todayStr())
  const [entry, setEntry] = useState<{ tx?: Transaction; preset?: EntryPreset } | null>(null) // null | { tx?: 編輯中的帳目 }
  const { toast, showToast } = useToast()

  const onUnreadable = useCallback((list: GroupLink[]) => showToast(t('ledger.sync.unreadable', { name: list.map((l) => l.groupName).join(', ') })), [showToast, t])
  const sync = useLedgerSync({ uid, ledger, links, accounts, categories: categoryKeys(categories), onUnreadable })

  const onRecurringDone = useCallback(({ added, capped }: { added: number; capped: boolean }) => {
    if (added > 0) showToast(t(capped ? 'ledger.recurring.addedMore' : 'ledger.recurring.added', { n: added }))
  }, [showToast, t])
  const { runNow: runRecurringNow } = useRecurringRun({ uid, ledger, rules: recurringRules, accounts, onDone: onRecurringDone })

  // openEntry(tx)：編輯；openEntry(undefined, preset)：新增並預填（匯率頁帶 tripId、currency 等，見 LedgerEntrySheet 的 initialDraft）
  const openEntry = useCallback((tx?: Transaction, preset?: EntryPreset) => setEntry({ tx, preset }), [])
  // lite：不訂閱群組連結（匯率頁），groupLinks 是 null；沒有 lite 時 groupLinks 載入前也是 null、載入後是陣列
  const ctx = useMemo(
    () => ({ uid, lite, groupLinks: links, ledger, ledgers, accounts, links: links ?? [], sync, categories, categoryDocs: categoryDocs ?? [], catName, recurringRules: recurringRules ?? [], trips: trips ?? [], tripsReady: trips !== null, hiddenTrips, excludedTrips, runRecurringNow, setActiveLedger, selectedDate, setSelectedDate, openEntry, showToast } as LedgerContextValue),
    [uid, lite, ledger, ledgers, accounts, links, sync, categories, categoryDocs, catName, recurringRules, trips, hiddenTrips, excludedTrips, runRecurringNow, setActiveLedger, selectedDate, openEntry, showToast],
  )

  // 這個帳號還沒有任何帳本：先讓使用者確認統計幣別（建立後不能改），確認後才建立預設帳本
  if (ledgers !== null && ledgers.length === 0) return embedded ? <div style={{ fontSize: 12.5, color: 'var(--cs-text-sub)', lineHeight: 1.6 }}>{t('ledger.embedded.noLedger')}</div> : <DefaultLedgerDialog uid={uid} />

  if (!ledger || !accounts) {
    if (embedded) return fallback ?? <div style={{ fontSize: 12.5, color: 'var(--cs-text-mute)' }}>{t('common.loading')}</div>
    return <LoadingScreen />
  }

  return (
    <LedgerContext.Provider value={ctx}>
      {children}
      {entry && (entry.tx && isSnapshotTx(entry.tx)
        ? <SnapshotTxSheet key={`${ledger.id}/${entry.tx.id}`} tx={entry.tx} onClose={() => setEntry(null)} />
        : <LedgerEntrySheet key={`${ledger.id}/${entry.tx?.id ?? 'new'}`} editing={entry.tx} preset={entry.preset} onClose={() => setEntry(null)} />)}
      <Toast message={toast} />
    </LedgerContext.Provider>
  )
}

export default LedgerProvider
