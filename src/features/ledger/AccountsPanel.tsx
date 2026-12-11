// 帳戶清單（淨資產、帳戶、快照帳戶、封存區、新增與編輯面板）。個人記帳的「帳戶」分頁與匯率設定的「帳戶」分頁共用，讀寫同一份帳本資料。
// inlineAdd：true 時在清單上方放「新增帳戶」按鈕（匯率頁沒有帳本底部列）；否則把底部列中間鈕換成「新增帳戶」（LedgerFabContext，離開時登記回 null）。
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ChevronRight, Pencil, Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../../i18n/I18nProvider'
import { fetchExchangeRate } from '../../config/currencies'
import { useLedger } from './LedgerContext'
import { computeNetWorth, netWorthCurrencies } from './netWorth'
import { MAX_ACCOUNTS } from './constants'
import AccountSheet from './AccountSheet'
import { ROUTES } from '../../routes'
import { LedgerFabContext } from './LedgerFabContext'
import LedgerIcon from './LedgerIcon'
import { accountIconKey } from './iconKeys'
import type { Account } from '../../types/ledger'

const card: CSSProperties = { background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)' }
const sectionTitle: CSSProperties = { fontSize: 12, color: 'var(--cs-text-sub)', margin: '4px 2px 0' }

// 外幣帳戶換成統計幣別用的匯率；抓不到的幣別不放進結果（淨資產會標註）
const useBaseRates = (currencies: string[], base: string) => {
  const key = `${base}:${currencies.join(',')}`
  const [state, setState] = useState<{ key: string | null; rates: Record<string, number> }>({ key: null, rates: {} })
  useEffect(() => {
    if (currencies.length === 0) return
    let cancelled = false
    Promise.all(currencies.map((c) => fetchExchangeRate(c, base).then((r): [string, number] => [c, r]).catch(() => null)))
      .then((pairs) => { if (!cancelled) setState({ key, rates: Object.fromEntries(pairs.filter((p): p is [string, number] => !!p)) }) })
    return () => { cancelled = true }
  }, [key, base]) // eslint-disable-line react-hooks/exhaustive-deps
  return { rates: state.key === key ? state.rates : {}, loading: currencies.length > 0 && state.key !== key }
}

const AccountRow = ({ account, base, rate, onOpen, onEdit }: { account: Account; base: string; rate?: number; onOpen: () => void; onEdit: () => void }) => {
  const { t, fmt } = useI18n()
  const foreign = account.currency !== base
  // 整列點下去進明細；右邊的鉛筆直接開編輯面板（兩個獨立的按鈕，不能巢狀）
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', borderTop: '0.5px solid var(--cs-border)' }}>
    <button onClick={onOpen} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '12px 4px 12px 14px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', color: 'var(--cs-text)' }}>
      <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: '50%', display: 'grid', placeItems: 'center', flexShrink: 0, background: 'var(--cs-soft)', color: 'var(--cs-text-sub)' }}><LedgerIcon name={accountIconKey(account)} size={18} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{account.name}</span>
        <span style={{ display: 'block', fontSize: 11.5, color: 'var(--cs-text-sub)', marginTop: 2 }}>{t(`ledger.accountType.${account.type}`)}</span>
      </span>
      <span style={{ textAlign: 'right' }}>
        <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: (account.balance ?? 0) < 0 ? 'var(--cs-danger)' : 'var(--cs-text)' }}>{fmt.money(account.balance ?? 0, account.currency)}</span>
        {foreign && rate && <span style={{ display: 'block', fontSize: 11.5, color: 'var(--cs-text-sub)', marginTop: 2 }}>≈ {fmt.money((account.balance ?? 0) * rate, base)}</span>}
      </span>
      <ChevronRight size={16} color="var(--cs-text-mute)" />
    </button>
    <button onClick={onEdit} aria-label={t('ledger.account.detail.edit')} style={{ background: 'none', border: 'none', padding: '0 14px 0 8px', display: 'flex', alignItems: 'center', color: 'var(--cs-text-sub)', cursor: 'pointer' }}>
      <Pencil size={16} />
    </button>
    </div>
  )
}

const AccountsPanel = ({ inlineAdd = false }) => {
  const { ledger, accounts, showToast } = useLedger()
  const { t, fmt } = useI18n()
  const base = ledger.baseCurrency
  const navigate = useNavigate()
  const [sheet, setSheet] = useState<{ account?: Account } | null>(null) // 新增或編輯帳戶：null＝關閉、{}＝新增、{ account }＝編輯
  const [showArchived, setShowArchived] = useState(false)

  const normal = useMemo(() => accounts.filter((a) => a.kind !== 'group'), [accounts])
  const active = normal.filter((a) => !a.archived)
  const archived = normal.filter((a) => a.archived)
  const snapshots = accounts.filter((a) => a.kind === 'group')

  const currencies = useMemo(() => netWorthCurrencies(accounts, base), [accounts, base])
  const { rates, loading } = useBaseRates(currencies, base)
  const worth = computeNetWorth({ accounts, baseCurrency: base, rates })

  const add = () => {
    if (normal.length >= MAX_ACCOUNTS) return showToast(t('ledger.account.limit', { n: MAX_ACCOUNTS }))
    setSheet({})
  }
  // 底部列（LedgerShell 渲染）的中間鈕換成「新增帳戶」。用 ref 拿最新的 add，登記的函式才不會每次渲染都變（否則登記 → Shell 重繪 → 再登記會無限循環）；
  // 用 useLayoutEffect 在繪製前登記，不會先閃一下「記帳」
  const setFab = useContext(LedgerFabContext)
  const addRef = useRef(add)
  useLayoutEffect(() => { addRef.current = add })
  useLayoutEffect(() => {
    if (inlineAdd) return
    setFab({ onAdd: () => addRef.current(), addLabel: 'ledger.account.newTitle' })
    return () => setFab(null)
  }, [inlineAdd, setFab])

  return (
    <>
      <div style={{ ...card, padding: '16px 14px', textAlign: 'center' }}>
        <div style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{t('ledger.accounts.netWorth')}</div>
        <div style={{ fontSize: 28, fontWeight: 700, color: worth.total < 0 ? 'var(--cs-danger)' : 'var(--cs-text)', margin: '6px 0 4px', opacity: loading ? 0.5 : 1 }}>{fmt.money(worth.total, base)}</div>
        <div style={{ fontSize: 11.5, color: 'var(--cs-text-sub)', lineHeight: 1.5 }}>
          {t('ledger.baseCaption', { currency: base })}
          {worth.estimated && ` · ${t('ledger.accounts.estimated')}`}
        </div>
        {worth.missing.length > 0 && !loading && (
          <div role="status" style={{ fontSize: 11.5, color: 'var(--cs-danger)', marginTop: 6 }}>{t('ledger.accounts.missingRate', { currencies: worth.missing.join(', ') })}</div>
        )}
      </div>

      {inlineAdd && (
        <button onClick={add} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px 0', borderRadius: 6, border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
          <Plus size={16} />{t('ledger.account.newTitle')}
        </button>
      )}
      <div style={sectionTitle}>{t('ledger.accounts.list')}</div>
      <div style={{ ...card, overflow: 'hidden' }}>
        {active.length === 0 && <div style={{ padding: 16, fontSize: 13, color: 'var(--cs-text-mute)', textAlign: 'center' }}>{t('ledger.accounts.empty')}</div>}
        {active.map((a, i) => (
          <div key={a.id} style={i === 0 ? { marginTop: -0.5 } : undefined}>
            <AccountRow account={a} base={base} rate={rates[a.currency]} onOpen={() => navigate(ROUTES.ledgerAccount(a.id))} onEdit={() => setSheet({ account: a })} />
          </div>
        ))}
      </div>

      {snapshots.length > 0 && (
        <>
          <div style={sectionTitle}>{t('ledger.accounts.snapshots')}</div>
          <div style={{ ...card, overflow: 'hidden' }}>
            {snapshots.map((a) => (
              <div key={a.id} style={{ padding: '12px 14px', borderTop: '0.5px solid var(--cs-border)', display: 'flex', justifyContent: 'space-between', gap: 10, color: 'var(--cs-text)' }}>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
                  <span style={{ display: 'block', fontSize: 11.5, color: 'var(--cs-text-sub)', marginTop: 2 }}>{t('ledger.accounts.snapshotNote', { n: a.syncedCount ?? 0 })}</span>
                </span>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{fmt.money(a.syncedNet ?? 0, a.currency)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {archived.length > 0 && (
        <>
          <button onClick={() => setShowArchived((v) => !v)} style={{ ...sectionTitle, background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', padding: 0 }}>
            {showArchived ? '▾' : '▸'} {t('ledger.accounts.archived', { n: archived.length })}
          </button>
          {showArchived && (
            <div style={{ ...card, overflow: 'hidden' }}>
              {archived.map((a) => <AccountRow key={a.id} account={a} base={base} rate={rates[a.currency]} onOpen={() => navigate(ROUTES.ledgerAccount(a.id))} onEdit={() => setSheet({ account: a })} />)}
            </div>
          )}
        </>
      )}

      {sheet && <AccountSheet key={sheet.account?.id ?? 'new'} account={sheet.account} activeNormalCount={active.length} onClose={() => setSheet(null)} />}
    </>
  )
}

export default AccountsPanel
