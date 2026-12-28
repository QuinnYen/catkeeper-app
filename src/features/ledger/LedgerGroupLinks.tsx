// 設定頁「分帳」分頁：頂部三個按鈕（新增分帳、匯入帳戶、重新整理），下面是已連結群組清單。
// 新增分帳＝彈窗選群組後儲存，把連結之後「我的分攤」同步進快照帳戶；清單每列的「解除」會刪除快照帳戶與還沒匯入的帳目。
import { useState, type CSSProperties } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import useMyGroups from '../../hooks/useMyGroups'
import { useLedger } from './LedgerContext'
import { linkGroup, unlinkGroup } from './groupSync'
import { snapshotAccountId } from './paths'
import GroupImportDialog from './GroupImportDialog'
import BackClose from '../../components/BackClose'
import type { GroupLink } from '../../types/ledger'

const selectStyle: CSSProperties = { flex: 1, minWidth: 0, border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '9px 10px', fontSize: 14, color: 'var(--cs-text)', background: 'var(--cs-bg)', outline: 'none' }

const LedgerGroupLinks = () => {
  const { uid, ledger, accounts, links, sync, showToast } = useLedger()
  const { t } = useI18n()
  const { groups, groupsLoaded } = useMyGroups()
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(false)
  const [adding, setAdding] = useState(false)

  const linkedIds = new Set(links.map((l) => l.id))
  const available = groups.filter((g) => !linkedIds.has(g.id))
  const countOf = (groupId: string) => accounts.find((a) => a.id === snapshotAccountId(groupId))?.syncedCount ?? 0
  const unreadable = new Set(sync.unreadable.map((l) => l.id))

  // 同步 0 筆時說明原因：群組裡有帳目但都沒有「我的分攤」，或群組裡根本還沒有帳目
  const syncedText = (l: GroupLink) => {
    const n = countOf(l.id)
    const scanned = sync.scanned[l.id]
    if (n === 0 && scanned > 0) return t('ledger.link.noShare', { n: scanned })
    if (n === 0 && scanned === 0) return t('ledger.link.noEntries')
    return t('ledger.link.synced', { n })
  }

  const run = async (fn: () => Promise<void>, errorKey = 'ledger.sync.failed') => {
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      console.error('Group link operation failed', e)
      showToast(t(errorKey))
    }
    setBusy(false)
  }

  const turnOn = () => {
    const group = available.find((g) => g.id === pick)
    if (!group) return showToast(t('ledger.link.pickFirst'))
    run(async () => {
      await linkGroup(uid, ledger, { id: group.id, name: group.name })
      sync.forget(group.id)
      setPick('')
      setAdding(false)
      showToast(t('ledger.link.linked', { name: group.name }))
    })
  }

  const turnOff = (link: GroupLink) => {
    if (!window.confirm(t('ledger.link.unlinkConfirm', { name: link.groupName as string }))) return
    run(async () => {
      await unlinkGroup(uid, ledger.id, link.id)
      sync.forget(link.id)
      showToast(t('ledger.link.unlinked'))
    })
  }

  const toolBtn = (disabled: boolean, primary = false): CSSProperties => ({ flex: 1, padding: '9px 6px', borderRadius: 6, border: primary ? 'none' : '1px solid var(--cs-border)', background: primary ? 'var(--cs-rc-stamp)' : 'transparent', color: primary ? 'var(--cs-rc-stamp-text)' : 'var(--cs-text)', fontSize: 13.5, fontWeight: primary ? 600 : 400, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.4 : 1, whiteSpace: 'nowrap' })
  const noLinks = links.length === 0

  return (
    <div style={{ background: 'var(--cs-card)', borderRadius: 6, border: '0.5px solid var(--cs-border)', padding: 14 }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--cs-text)' }}>{t('ledger.link.title')}</div>
      <div style={{ fontSize: 11.5, color: 'var(--cs-text-mute)', lineHeight: 1.6, margin: '4px 0 12px' }}>{t('ledger.link.desc')}</div>

      {/* 頂部三個按鈕：新增分帳（彈窗選群組）、匯入帳戶（彈窗）、重新整理 */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button onClick={() => setAdding(true)} disabled={busy || (groupsLoaded && available.length === 0)} style={toolBtn(busy || (groupsLoaded && available.length === 0), true)}>{t('ledger.link.add')}</button>
        <button onClick={() => setImporting(true)} disabled={noLinks} style={toolBtn(noLinks)}>{t('ledger.import.btn')}</button>
        <button onClick={sync.refresh} disabled={sync.syncing || noLinks} style={toolBtn(sync.syncing || noLinks)}>{sync.syncing ? t('ledger.link.syncing') : t('ledger.link.refresh')}</button>
      </div>

      {noLinks ? (
        <div style={{ textAlign: 'center', padding: '16px 0', fontSize: 13, color: 'var(--cs-text-mute)' }}>{t('ledger.link.empty')}</div>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 5 * 52, overflowY: 'auto', border: '0.5px solid var(--cs-border)', borderRadius: 6 }}>
          {links.map((l, i) => (
            <li key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', minHeight: 36, borderTop: i === 0 ? 'none' : '0.5px solid var(--cs-border)' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, color: 'var(--cs-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.groupName}</div>
                <div style={{ fontSize: 11.5, marginTop: 2, color: unreadable.has(l.id) ? 'var(--cs-danger)' : 'var(--cs-text-sub)' }}>
                  {unreadable.has(l.id) ? t('ledger.link.unreadable') : syncedText(l)}
                </div>
              </div>
              <button onClick={() => turnOff(l)} disabled={busy} aria-label={t('ledger.link.unlinkAria', { name: l.groupName as string })} style={{ flexShrink: 0, padding: '5px 12px', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'transparent', color: 'var(--cs-text-sub)', fontSize: 12.5, cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? 0.5 : 1 }}>
                {t('ledger.link.unlink')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {sync.ratePending && <div style={{ fontSize: 11.5, color: 'var(--cs-danger)', marginTop: 8 }}>{t('ledger.link.ratePending')}</div>}

      {adding && (
        <>
          <BackClose onClose={() => setAdding(false)} />
          <div onClick={() => !busy && setAdding(false)} style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'var(--cs-overlay)' }} />
          <div role="dialog" aria-modal="true" aria-label={t('ledger.link.addTitle')} style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: 'calc(100% - 32px)', maxWidth: 400, zIndex: 201, background: 'var(--cs-bg)', borderRadius: 12, padding: 16, boxShadow: '0 8px 32px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column', gap: 12, boxSizing: 'border-box' }}>
            <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)' }}>{t('ledger.link.addTitle')}</div>
            <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label={t('ledger.link.group')} disabled={busy} style={{ ...selectStyle, flex: 'none', padding: '11px 10px' }}>
              <option value="">{t('ledger.link.choose')}</option>
              {available.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => setAdding(false)} disabled={busy} style={toolBtn(busy)}>{t('common.cancel')}</button>
              <button onClick={turnOn} disabled={busy || !pick} style={toolBtn(busy || !pick, true)}>{t('common.save')}</button>
            </div>
          </div>
        </>
      )}

      {importing && <GroupImportDialog onClose={() => setImporting(false)} />}
    </div>
  )
}

export default LedgerGroupLinks
