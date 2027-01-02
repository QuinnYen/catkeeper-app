// 分帳支出明細頁首的「匯入記帳」：把這筆的「我的分攤」記進目前帳本的某個帳戶。
// 有帳本就出現；群組還沒連結時，按下先詢問要不要連結。走和同步、匯入帳戶同一條路：先同步這個群組，再匯入那一筆，之後跟著群組更新。
import { useEffect, useState } from 'react'
import { BookCheck, BookDown, X } from 'lucide-react'
import { collection, doc, getDoc, getDocs } from 'firebase/firestore'
import { db } from '../../config/firebase'
import { fetchExchangeRate, formatRate } from '../../config/currencies'
import { useI18n } from '../../i18n/I18nProvider'
import useOnlineStatus from '../../hooks/useOnlineStatus'
import useToast from '../../hooks/useToast'
import Toast from '../../components/Toast'
import Modal from '../../components/Modal'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { IconButton } from '@/components/ui/icon-button'
import { ledgersPath, accountsPath, transactionsPath, groupLinksPath, categoriesPath, snapshotAccountId, syncedTxId } from './paths'
import { pickActiveLedgerId, readActiveLedgerId, readLastUsed } from './prefs'
import { resolveCategories, categoryKeys } from './categories'
import { sortAccounts } from './accountOrder'
import { syncGroup, linkGroup, importGroupRows } from './groupSync'
import { confirmDialog } from '../../utils/dialogs'
import { isSnapshotTx } from './source'
import type { Account, CategoryDoc, GroupLink, Ledger, Transaction } from '../../types/ledger'

interface Props { uid: string; groupId: string; groupName: string; itemId: string }
interface State { ledger: Ledger; link: GroupLink | null; accounts: Account[]; tx: Transaction | null }

const load = async ({ uid, groupId, itemId }: Omit<Props, 'groupName'>): Promise<State | null> => {
  const ledgers = (await getDocs(collection(db, ...ledgersPath(uid)))).docs
    .map((d) => ({ id: d.id, ...d.data() }) as Ledger)
    .sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0))
  const ledgerId = pickActiveLedgerId(ledgers, readActiveLedgerId(localStorage, uid))
  const ledger = ledgers.find((l) => l.id === ledgerId)
  if (!ledger) return null
  const link = await getDoc(doc(db, ...groupLinksPath(uid, ledger.id), groupId))
  const [accounts, tx] = await Promise.all([
    getDocs(collection(db, ...accountsPath(uid, ledger.id))),
    getDoc(doc(db, ...transactionsPath(uid, ledger.id), syncedTxId(groupId, 'expense', itemId))),
  ])
  return {
    ledger,
    link: link.exists() ? ({ id: groupId, ...link.data() } as GroupLink) : null,
    accounts: sortAccounts(accounts.docs.map((d) => ({ id: d.id, ...d.data() }) as Account)),
    tx: tx.exists() ? ({ id: tx.id, ...tx.data() } as Transaction) : null,
  }
}

const ImportToLedgerButton = ({ uid, groupId, groupName, itemId }: Props) => {
  const { t, fmt } = useI18n()
  const online = useOnlineStatus()
  const { toast, showToast } = useToast()
  const [state, setState] = useState<State | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [targetId, setTargetId] = useState('')
  const [row, setRow] = useState<Transaction | null>(null) // 同步後要匯入的那一筆
  const [rateText, setRateText] = useState('')

  useEffect(() => {
    if (!online) return
    let cancelled = false
    load({ uid, groupId, itemId })
      .then((s) => { if (!cancelled) setState(s) })
      .catch((e) => console.error('Failed to load ledger for import', e))
    return () => { cancelled = true }
  }, [uid, groupId, itemId, online])

  const targets = state?.accounts.filter((a) => a.kind !== 'group' && !a.archived) ?? []
  const target = targets.find((a) => a.id === targetId)
  const imported = !!state?.tx && !isSnapshotTx(state.tx)
  const foreign = !!row && !!target && row.currency !== target.currency
  const targetCurrency = target?.currency

  useEffect(() => {
    setRateText('')
    if (!foreign || !targetCurrency) return
    let cancelled = false
    fetchExchangeRate(row!.currency as string, targetCurrency)
      .then((r) => { if (!cancelled) setRateText(String(formatRate(r))) })
      .catch((e) => console.error('Failed to fetch rate for import', e)) // 抓不到就讓使用者自己填
    return () => { cancelled = true }
  }, [foreign, row, targetCurrency])

  if (!state) return null

  const start = async () => {
    let current = state
    if (!current.link) {
      if (!await confirmDialog(t('ledger.toLedger.linkConfirm', { name: groupName }))) return
      try {
        await linkGroup(uid, current.ledger, { id: groupId, name: groupName })
        current = (await load({ uid, groupId, itemId }))!
        setState(current)
      } catch (e) {
        console.error('Failed to link group before import', e)
        showToast(t('ledger.sync.failed'))
        return
      }
    }
    const { ledger, link, accounts } = current
    const targets = accounts.filter((a) => a.kind !== 'group' && !a.archived)
    const last = readLastUsed(localStorage, uid, ledger.id).accountId
    setTargetId(targets.find((a) => a.id === last)?.id ?? targets[0]?.id ?? '')
    setRow(null)
    setOpen(true)
    try {
      const categories = categoryKeys(resolveCategories((await getDocs(collection(db, ...categoriesPath(uid, ledger.id)))).docs.map((d) => ({ id: d.id, ...d.data() }) as CategoryDoc)))
      const r = await syncGroup({ uid, ledger, link: link!, snapshotAccount: accounts.find((a) => a.id === snapshotAccountId(groupId)), categories })
      const snap = await getDoc(doc(db, ...transactionsPath(uid, ledger.id), syncedTxId(groupId, 'expense', itemId)))
      if (r.status !== 'ok' || !snap.exists()) throw new Error('group entry not synced')
      setRow({ id: snap.id, ...snap.data() } as Transaction)
    } catch (e) {
      console.error('Failed to prepare import', e)
      setOpen(false)
      showToast(t('ledger.import.failed'))
    }
  }

  const rate = Number(rateText)
  const canRun = !!row && !!target && !busy && (!foreign || rate > 0)
  const run = async () => {
    if (!canRun) return
    setBusy(true)
    try {
      await importGroupRows({ uid, ledgerId: state.ledger.id, groupId, rows: [row!], target: target!, rates: foreign ? { [row!.currency as string]: rate } : {} })
      setState({ ...state, tx: { ...row!, source: { ...row!.source!, detached: true } } })
      setOpen(false)
      showToast(t('ledger.toLedger.ok'))
    } catch (e) {
      console.error('Failed to import group entry', e)
      showToast(t('ledger.import.failed'))
    }
    setBusy(false)
  }

  const Icon = imported ? BookCheck : BookDown
  return (
    <>
      <button
        className="cs-homebtn" onClick={start} disabled={imported || !online}
        style={{ color: 'var(--cs-rc-head-text)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: imported ? 'default' : 'pointer', opacity: imported ? 0.6 : 1, flexShrink: 0, WebkitTapHighlightColor: 'transparent' }}
      >
        <span style={{ display: 'grid', placeItems: 'center', width: 36, height: 36, border: '1.5px solid currentColor', borderRadius: 9, boxSizing: 'border-box' }}><Icon size={22} strokeWidth={2} aria-hidden="true" /></span>
        <span style={{ fontSize: 11, lineHeight: '14px', fontWeight: 500 }}>{t(imported ? 'ledger.toLedger.done' : 'ledger.toLedger.btn')}</span>
      </button>
      {open && (
        <Modal onClose={() => setOpen(false)} busy={busy} label={t('ledger.toLedger.title')} style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: 'calc(100% - 32px)', maxWidth: 400, zIndex: 201, background: 'var(--cs-bg)', color: 'var(--cs-text)', borderRadius: 12, padding: 16, boxShadow: '0 8px 32px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column', gap: 12, boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: 16, fontWeight: 600 }}>{t('ledger.toLedger.title')}</div>
            <IconButton onClick={() => setOpen(false)} disabled={busy} aria-label={t('ledger.entry.close')}><X size={20} /></IconButton>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 14 }}>
            <span style={{ color: 'var(--cs-text-sub)' }}>{t('ledger.toLedger.share')}</span>
            <span style={{ fontSize: 22, fontWeight: 600 }}>{row ? fmt.money(row.amount, row.currency as string) : t('common.loading')}</span>
          </div>
          <label style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>
            {t('ledger.toLedger.account')}
            <NativeSelect style={{ marginTop: 6 }} value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              {targets.map((a) => <option key={a.id} value={a.id}>{`${a.name} (${a.currency})`}</option>)}
            </NativeSelect>
          </label>
          {foreign && (
            <label style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>
              {t('ledger.import.rate', { from: row!.currency as string, to: target!.currency })}
              <Input style={{ marginTop: 6 }} value={rateText} onChange={(e) => setRateText(e.target.value)} inputMode="decimal" />
            </label>
          )}
          <Button size="lg" onClick={run} disabled={!canRun} style={{ width: '100%' }}>
            {busy ? t('common.processing') : t('ledger.toLedger.run')}
          </Button>
        </Modal>
      )}
      <Toast message={toast} />
    </>
  )
}

export default ImportToLedgerButton
