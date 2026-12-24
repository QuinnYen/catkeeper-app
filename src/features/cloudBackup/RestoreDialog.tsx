// 「還原備份」彈窗：自帶一份輕量帳本資料（LedgerProvider lite embedded），所以只有彈窗打開時才訂閱帳本，卡片本身不依賴帳本載入。
// ★維護者內部資訊（不對使用者顯示）：帳目可由每週 CSV 備份還原。
//   目前畫面上只提供設定備份的還原；帳目備份的還原（程式與後端 readDriveBackups 的 kind: 'transactions' 都在）被 SHOW_TX_RESTORE 關著。
//   要協助使用者還原帳目：把 SHOW_TX_RESTORE 改成 true 並部署 → 請使用者在「設定 → 帳號 → 雲端備份 → 還原」選「帳目備份」→ 按「帶入匯入預覽」
//   （會關掉彈窗並開啟 CSV 匯入預覽，確認後才寫入，已存在的帳目自動略過）→ 完成後改回 false 再部署。
//   備份檔在使用者自己 Google 雲端硬碟的隱藏資料夾，只有本人授權後才讀得到，維護者無法代為讀取。完整步驟見私有文件（project-notes）。
import { useMemo, useState, useEffect, type CSSProperties } from 'react'
import { X } from 'lucide-react'
import BackClose from '../../components/BackClose'
import { useI18n } from '../../i18n/I18nProvider'
import LedgerProvider from '../ledger/LedgerProvider'
import { useLedger } from '../ledger/LedgerContext'
import { readDriveBackups } from '../../utils/driveBackupApi'
import { driveErrorKey, type DriveErr } from './googleCode'
import type { ParseBackupResult } from './settingsBackup'
import { parseSettingsBackup, planSettingsMerge, hasAnythingToAdd } from './settingsBackup'
import { loadCurrentSettings, writeSettingsMerge } from './write'
import { sendToImport } from '../fx/tripCsv/importBridge'

const SHOW_TX_RESTORE = false

type OkFile = { name: string } & Extract<ParseBackupResult, { ok: true }>
type TxFile = { name: string; size: number }

const hint: CSSProperties = { fontSize: 12, color: 'var(--cs-text-sub)', lineHeight: 1.6 }
const outline = (disabled: boolean): CSSProperties => ({ flex: 1, padding: '10px 4px', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'transparent', color: 'var(--cs-text)', fontSize: 14, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1 })
const primary = (disabled: boolean): CSSProperties => ({ flex: 1, padding: '11px 0', borderRadius: 6, border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontSize: 14, fontWeight: 600, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1 })
const selectStyle: CSSProperties = { border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '8px 10px', fontSize: 14, background: 'var(--cs-bg)', color: 'var(--cs-text)' }
const fmt = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleString() : null)

const Body = ({ onClose, onNotice }: { onClose: () => void; onNotice: (message: string) => void }) => {
  const { t } = useI18n()
  const { uid, ledger, ledgers, setActiveLedger, showToast } = useLedger()
  const [busy, setBusy] = useState<string | null>('load')
  const [error, setError] = useState('')
  const [files, setFiles] = useState<OkFile[] | null>(null)
  const [pick, setPick] = useState('')
  const [preview, setPreview] = useState<{ plan: ReturnType<typeof planSettingsMerge> } | null>(null)
  const [kind, setKind] = useState('settings')
  const [txFiles, setTxFiles] = useState<TxFile[] | null>(null)
  const [txPick, setTxPick] = useState('')
  const ledgerId = ledger.id

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [{ files: raw }, tx] = await Promise.all([readDriveBackups(), SHOW_TX_RESTORE ? readDriveBackups({ kind: 'transactions' }) : { files: [] }])
        if (!alive) return
        const parsed: OkFile[] = raw.map((f: { name: string; json: unknown }) => ({ name: f.name, ...parseSettingsBackup(f.json) })).filter((f: { ok: boolean }): f is OkFile => f.ok)
        setFiles(parsed)
        setPick((parsed.find((f) => f.name === `settings-${ledgerId}.json`) ?? parsed[0])?.name ?? '')
        setTxFiles(tx.files)
        setTxPick((tx.files.find((f: TxFile) => f.name.startsWith(`transactions-${ledgerId}-`)) ?? tx.files[0])?.name ?? '')
        if (parsed.length === 0 && tx.files.length === 0) setError(t('cloudBackup.noFiles'))
        else if (parsed.length === 0) setKind('transactions')
      } catch (e) { if (alive) setError(t(driveErrorKey((e as DriveErr).code ?? (e as DriveErr).message))) } finally { if (alive) setBusy(null) }
    })()
    return () => { alive = false }
    // 只在開啟時讀一次；切換目標帳本不需要重讀備份檔
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const chosen = useMemo(() => files?.find((f) => f.name === pick) ?? null, [files, pick])
  const act = async (fn: () => Promise<void>) => {
    setBusy('apply'); setError('')
    try { await fn() } catch (e) { setError(t(driveErrorKey((e as DriveErr).code ?? (e as DriveErr).message))) } finally { setBusy(null) }
  }
  const onPreview = () => act(async () => setPreview({ plan: planSettingsMerge(chosen!.settings, await loadCurrentSettings(uid, ledgerId)) }))
  const onApply = () => act(async () => {
    const n = await writeSettingsMerge(uid, ledgerId, preview!.plan)
    showToast?.(t('cloudBackup.restored', { n }))
    onClose()
  })
  const onTxToImport = () => act(async () => {
    const { name, csv } = await readDriveBackups({ kind: 'transactions', name: txPick })
    onClose()
    if (!sendToImport(name, csv)) onNotice(t('cloudBackup.noImportPanel'))
  })
  const txLabel = (f: TxFile) => {
    const m = /^transactions-(.+)-(\d{4})(\d{2})(\d{2})\.csv$/.exec(f.name)
    if (!m) return f.name
    return `${ledgers!.find((l) => l.id === m[1])?.name ?? m[1]} · ${m[2]}-${m[3]}-${m[4]} · ${Math.max(1, Math.round(f.size / 1024))} KB`
  }
  const loading = busy === 'load'
  const targetSelect = (
    <label style={{ ...hint, display: 'flex', flexDirection: 'column', gap: 4 }}>
      {t('cloudBackup.pickTarget')}
      <select value={ledgerId} onChange={(e) => { setActiveLedger(e.target.value); setPreview(null) }} style={selectStyle}>
        {ledgers!.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.baseCurrency})</option>)}
      </select>
    </label>
  )

  return (
    <>
      <div style={{ overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {loading && <div style={hint}>{t('cloudBackup.loading')}</div>}
        {SHOW_TX_RESTORE && files && txFiles && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {([['settings', 'cloudBackup.kindSettings', files.length], ['transactions', 'cloudBackup.kindTx', txFiles.length]] as [string, string, number][]).map(([k, label, n]) => (
              <button key={k} type="button" disabled={busy !== null || n === 0} onClick={() => { setKind(k); setPreview(null) }} aria-pressed={kind === k}
                style={{ padding: '9px 4px', borderRadius: 6, fontSize: 13, border: `1px solid ${kind === k ? 'var(--cs-text)' : 'var(--cs-border)'}`, background: kind === k ? 'var(--cs-card)' : 'transparent', color: 'var(--cs-text)', fontWeight: kind === k ? 600 : 400, opacity: n === 0 ? 0.4 : 1 }}>{t(label)}</button>
            ))}
          </div>
        )}
        {SHOW_TX_RESTORE && txFiles && kind === 'transactions' && (
          <>
            <label style={{ ...hint, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {t('cloudBackup.pickFile')}
              <select value={txPick} onChange={(e) => setTxPick(e.target.value)} style={selectStyle}>{txFiles.map((f) => <option key={f.name} value={f.name}>{txLabel(f)}</option>)}</select>
            </label>
            {targetSelect}
            <div style={hint}>{t('cloudBackup.txRestoreHint')}</div>
          </>
        )}
        {files && files.length > 0 && kind === 'settings' && (
          <>
            <label style={{ ...hint, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {t('cloudBackup.pickFile')}
              <select value={pick} onChange={(e) => { setPick(e.target.value); setPreview(null) }} style={selectStyle}>
                {files.map((f) => <option key={f.name} value={f.name}>{f.summary.name}{f.summary.exportedAt ? ` · ${fmt(f.summary.exportedAt)}` : ''}</option>)}
              </select>
            </label>
            {targetSelect}
            {preview && (
              <>
                <div style={{ fontSize: 13, color: 'var(--cs-text)', lineHeight: 1.7 }}>
                  {hasAnythingToAdd(preview.plan)
                    ? t('cloudBackup.willAdd', { a: preview.plan.accounts.length, c: preview.plan.categories.length, tr: preview.plan.trips.length, r: preview.plan.recurring.length })
                    : t('cloudBackup.nothingToAdd')}
                </div>
                {(preview.plan.fx || preview.plan.spendMethods.length > 0 || preview.plan.savingsGoals.length > 0) && (
                  <div style={{ fontSize: 13, color: 'var(--cs-text)', lineHeight: 1.7 }}>
                    {t('cloudBackup.willAddUser', { fx: preview.plan.fx ? 1 : 0, m: preview.plan.spendMethods.length, g: preview.plan.savingsGoals.filter((x) => !x.existingId).length, e: preview.plan.savingsGoals.reduce((n, x) => n + x.entries.length, 0) })}
                  </div>
                )}
                {chosen?.settings.user?.entriesOmitted && <div style={hint}>{t('cloudBackup.entriesOmitted')}</div>}
                <div style={hint}>{t('cloudBackup.noOverwrite')}</div>
              </>
            )}
          </>
        )}
        {error && <div role="alert" style={{ ...hint, color: 'var(--cs-danger)' }}>{error}</div>}
      </div>
      <div style={{ display: 'flex', gap: 8, padding: '10px 16px 14px', borderTop: '0.5px solid var(--cs-border)' }}>
        <button type="button" disabled={busy !== null} onClick={onClose} style={outline(busy !== null)}>{t('common.cancel')}</button>
        {kind === 'settings' && (files?.length ?? 0) > 0 && !preview && <button type="button" disabled={busy !== null || !chosen} onClick={onPreview} style={primary(busy !== null || !chosen)}>{t('cloudBackup.preview')}</button>}
        {SHOW_TX_RESTORE && kind === 'transactions' && txFiles && <button type="button" disabled={busy !== null || !txPick} onClick={onTxToImport} style={primary(busy !== null || !txPick)}>{t('cloudBackup.toImport')}</button>}
        {kind === 'settings' && preview && hasAnythingToAdd(preview.plan) && <button type="button" disabled={busy !== null} onClick={onApply} style={primary(busy !== null)}>{t('cloudBackup.apply')}</button>}
      </div>
    </>
  )
}

const RestoreDialog = ({ onClose, onNotice }: { onClose: () => void; onNotice: (message: string) => void }) => {
  const { t } = useI18n()
  return (
    <>
      <BackClose onClose={onClose} />
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'var(--cs-overlay)' }} />
      <div role="dialog" aria-modal="true" aria-label={t('cloudBackup.restoreTitle')} style={{ position: 'fixed', left: 12, right: 12, top: '50%', transform: 'translateY(-50%)', margin: '0 auto', maxWidth: 480, maxHeight: '88vh', zIndex: 201, background: 'var(--cs-bg)', borderRadius: 12, boxShadow: '0 8px 32px rgba(0,0,0,0.35)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px 10px', borderBottom: '0.5px solid var(--cs-border)' }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)' }}>{t('cloudBackup.restoreTitle')}</div>
          <button type="button" onClick={onClose} aria-label={t('common.cancel')} style={{ background: 'none', border: 'none', color: 'var(--cs-text-sub)', padding: 4, display: 'flex', cursor: 'pointer' }}><X size={20} /></button>
        </div>
        <LedgerProvider lite embedded>
          <Body onClose={onClose} onNotice={onNotice} />
        </LedgerProvider>
      </div>
    </>
  )
}

export default RestoreDialog
