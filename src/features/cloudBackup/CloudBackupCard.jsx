// 「設定 → 帳號」的雲端備份卡片（免費）：把帳本設定備份到使用者自己 Google 雲端硬碟的隱藏資料夾（appDataFolder）。
// 連接 = Google 授權彈窗（只要求 drive.appdata）；之後每天自動備份，也可立即備份；還原只把缺的設定補進目前帳本，不覆蓋。
import { useEffect, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import BackClose from '../../components/BackClose'
import PaidSection from '../../components/PaidSection'
import { useApp } from '../../context/AppContext'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from '../ledger/LedgerContext'
import { canUseDriveBackup, driveStatus, connectDrive, driveBackupNow, disconnectDrive, readDriveBackups } from '../../utils/driveBackupApi'
import { requestDriveCode, driveErrorKey } from './googleCode'
import { parseSettingsBackup, planSettingsMerge, hasAnythingToAdd } from './settingsBackup'
import { loadCurrentSettings, writeSettingsMerge } from './write'
import { sendToImport } from '../fx/tripCsv/importBridge'

const hint = { fontSize: 12, color: 'var(--cs-text-sub)', lineHeight: 1.6 }
const outline = (disabled) => ({ flex: 1, padding: '10px 4px', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'transparent', color: 'var(--cs-text)', fontSize: 14, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1 })
const primary = (disabled) => ({ flex: 1, padding: '11px 0', borderRadius: 6, border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontSize: 14, fontWeight: 600, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1 })

// 三個按鈕並排：等寬三欄，字小一點、允許換行，窄手機（約 320px）每顆約 95px 放得下兩個字到四個字
const triple = { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }
const tripleBtn = (disabled, extra) => ({ padding: '10px 4px', borderRadius: 6, fontSize: 13, lineHeight: 1.3, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1, ...extra })
const selectStyle = { border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '8px 10px', fontSize: 14, background: 'var(--cs-bg)', color: 'var(--cs-text)' }

const fmt = (ms) => (ms ? new Date(ms).toLocaleString() : null)

const CloudBackupCard = () => {
  const { t } = useI18n()
  const { liffInstance } = useApp()
  const { uid, ledger, ledgers, setActiveLedger, showToast } = useLedger()
  const inLine = !!liffInstance?.isInClient?.() // LINE 內建瀏覽器擋 Google 授權彈窗
  const [status, setStatus] = useState(null) // null 載入中；{ connected, enabled, lastBackupAt, lastError }
  const [busy, setBusy] = useState(null) // 'connect' | 'now' | 'disconnect' | 'restore' | 'apply'
  const [error, setError] = useState('')
  const [files, setFiles] = useState(null) // 還原：[{ name, summary, settings }]
  const [pick, setPick] = useState('')
  const [preview, setPreview] = useState(null) // { plan }
  const [kind, setKind] = useState('settings') // 還原彈窗：'settings' 設定備份｜'transactions' 帳目備份
  const [txFiles, setTxFiles] = useState(null) // [{ name, size, modifiedTime }]
  const [txPick, setTxPick] = useState('')

  const refresh = async () => {
    try { setStatus(await driveStatus()) } catch { setStatus({ connected: false, failed: true }) }
  }
  useEffect(() => {
    if (!canUseDriveBackup()) return undefined
    let alive = true
    driveStatus().then((r) => alive && setStatus(r)).catch(() => alive && setStatus({ connected: false, failed: true }))
    return () => { alive = false }
  }, [])

  const run = async (name, fn) => {
    setBusy(name); setError('')
    try { await fn() } catch (e) { setError(t(driveErrorKey(e.code ?? e.message))) } finally { setBusy(null) }
  }

  const onConnect = () => run('connect', async () => {
    const code = await requestDriveCode()
    const r = await connectDrive(code)
    if (r.error) setError(t(driveErrorKey(r.error)))
    await refresh()
  })
  const onNow = () => run('now', async () => {
    const r = await driveBackupNow()
    showToast?.(t(r.throttled ? 'cloudBackup.justDone' : 'cloudBackup.done'))
    await refresh()
  })
  const onDisconnect = () => {
    if (!window.confirm(t('cloudBackup.disconnectConfirm'))) return
    run('disconnect', async () => { await disconnectDrive(); setFiles(null); setPreview(null); await refresh() })
  }

  // 還原備份：開彈窗並讀回雲端的備份檔；錯誤顯示在彈窗內
  const [restoreOpen, setRestoreOpen] = useState(false)
  const [modalError, setModalError] = useState('')
  const closeRestore = () => { setRestoreOpen(false); setFiles(null); setTxFiles(null); setPreview(null); setModalError('') }
  const onRestore = async () => {
    setRestoreOpen(true); setBusy('restore'); setModalError(''); setFiles(null); setPreview(null); setTxFiles(null); setKind('settings')
    try {
      const [{ files: raw }, tx] = await Promise.all([readDriveBackups(), readDriveBackups({ kind: 'transactions' })])
      const parsed = raw.map((f) => ({ name: f.name, ...parseSettingsBackup(f.json) })).filter((f) => f.ok)
      setFiles(parsed)
      setPick((parsed.find((f) => f.name === `settings-${ledger.id}.json`) ?? parsed[0])?.name ?? '')
      setTxFiles(tx.files)
      const own = tx.files.find((f) => f.name.startsWith(`transactions-${ledger.id}-`)) ?? tx.files[0]
      setTxPick(own?.name ?? '')
      if (parsed.length === 0 && tx.files.length === 0) setModalError(t('cloudBackup.noFiles'))
      else if (parsed.length === 0) setKind('transactions')
    } catch (e) { setModalError(t(driveErrorKey(e.code ?? e.message))) } finally { setBusy(null) }
  }

  const inModal = async (fn) => {
    setBusy('apply'); setModalError('')
    try { await fn() } catch (e) { setModalError(t(driveErrorKey(e.code ?? e.message))) } finally { setBusy(null) }
  }
  // 帳目備份：把選好的 CSV 讀回來，交給匯入預覽（與自己選檔相同：預覽、對應、已存在的帳目略過）
  const onTxToImport = () => inModal(async () => {
    const { name, csv } = await readDriveBackups({ kind: 'transactions', name: txPick })
    closeRestore()
    if (!sendToImport(name, csv)) setError(t('cloudBackup.noImportPanel'))
  })
  const txLabel = (f) => {
    const m = /^transactions-(.+)-(\d{4})(\d{2})(\d{2})\.csv$/.exec(f.name)
    if (!m) return f.name
    return `${ledgers.find((l) => l.id === m[1])?.name ?? m[1]} · ${m[2]}-${m[3]}-${m[4]} · ${Math.max(1, Math.round(f.size / 1024))} KB`
  }

  const chosen = useMemo(() => files?.find((f) => f.name === pick) ?? null, [files, pick])

  const onPreview = () => inModal(async () => {
    const current = await loadCurrentSettings(uid, ledger.id)
    setPreview({ plan: planSettingsMerge(chosen.settings, current) })
  })
  const onApply = () => inModal(async () => {
    const n = await writeSettingsMerge(uid, ledger.id, preview.plan)
    showToast?.(t('cloudBackup.restored', { n }))
    closeRestore()
  })

  if (!canUseDriveBackup()) return null
  const needReauth = status?.connected && (status.enabled === false || status.lastError === 'revoked')
  const connected = status?.connected && !needReauth
  const lastErr = connected && status.lastError ? t(driveErrorKey(status.lastError)) : ''

  return (
    <PaidSection title={t('cloudBackup.title')} status="free">
      <div style={hint}>{t('cloudBackup.desc')}</div>
      {inLine && <div style={{ ...hint, color: 'var(--cs-danger)' }}>{t('cloudBackup.lineBlocked')}</div>}

      {status === null && <div style={hint}>{t('cloudBackup.loading')}</div>}
      {status?.failed && <div style={{ ...hint, color: 'var(--cs-danger)' }}>{t('cloudBackup.statusFailed')}</div>}

      {status && !connected && (
        <>
          {needReauth && <div style={{ ...hint, color: 'var(--cs-danger)' }}>{t('cloudBackup.needReauth')}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={inLine || busy !== null} onClick={onConnect} style={primary(inLine || busy !== null)}>
              {busy === 'connect' ? t('cloudBackup.connecting') : t(needReauth ? 'cloudBackup.reconnect' : 'cloudBackup.connect')}
            </button>
          </div>
          <div style={hint}>{t('cloudBackup.privacy')}</div>
        </>
      )}

      {connected && (
        <>
          <div style={{ fontSize: 13, color: 'var(--cs-text)' }}>
            {status.lastBackupAt ? t('cloudBackup.last', { time: fmt(status.lastBackupAt) }) : t('cloudBackup.never')}
          </div>
          {lastErr && <div style={{ ...hint, color: 'var(--cs-danger)' }}>{lastErr}</div>}
          <div style={hint}>{status.lastTxBackupAt ? t('cloudBackup.txLast', { time: fmt(status.lastTxBackupAt) }) : t('cloudBackup.txNever')}</div>
          {status.lastTxError && <div style={{ ...hint, color: 'var(--cs-danger)' }}>{status.lastTxError === 'tx_truncated' ? t('cloudBackup.txTruncated') : t('cloudBackup.txError', { code: status.lastTxError })}</div>}
          <div style={triple}>
            <button type="button" disabled={busy !== null} onClick={onNow} style={tripleBtn(busy !== null, { border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontWeight: 600 })}>{busy === 'now' ? t('cloudBackup.backing') : t('cloudBackup.now')}</button>
            <button type="button" disabled={busy !== null} onClick={onRestore} style={tripleBtn(busy !== null, { border: '1px solid var(--cs-border)', background: 'transparent', color: 'var(--cs-text)' })}>{t('cloudBackup.restore')}</button>
            <button type="button" disabled={busy !== null} onClick={onDisconnect} style={tripleBtn(busy !== null, { border: '1px solid var(--cs-danger-border)', background: 'transparent', color: 'var(--cs-danger)' })}>{t('cloudBackup.disconnect')}</button>
          </div>
        </>
      )}
      {error && <div role="alert" style={{ ...hint, color: 'var(--cs-danger)' }}>{error}</div>}

      {restoreOpen && (
        <>
          <BackClose onClose={closeRestore} />
          <div onClick={busy ? undefined : closeRestore} style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'var(--cs-overlay)' }} />
          <div role="dialog" aria-modal="true" aria-label={t('cloudBackup.restore')} style={{ position: 'fixed', left: 12, right: 12, top: '50%', transform: 'translateY(-50%)', margin: '0 auto', maxWidth: 480, maxHeight: '88vh', zIndex: 201, background: 'var(--cs-bg)', borderRadius: 12, boxShadow: '0 8px 32px rgba(0,0,0,0.35)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px 10px', borderBottom: '0.5px solid var(--cs-border)' }}>
              <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--cs-text)' }}>{t('cloudBackup.restore')}</div>
              <button type="button" onClick={closeRestore} disabled={busy !== null} aria-label={t('common.cancel')} style={{ background: 'none', border: 'none', color: 'var(--cs-text-sub)', padding: 4, display: 'flex', cursor: busy ? 'not-allowed' : 'pointer' }}><X size={20} /></button>
            </div>
            <div style={{ overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {!files && !txFiles && !modalError && <div style={hint}>{t('cloudBackup.loading')}</div>}
              {files && txFiles && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {[['settings', 'cloudBackup.kindSettings', files.length], ['transactions', 'cloudBackup.kindTx', txFiles.length]].map(([k, label, n]) => (
                    <button key={k} type="button" disabled={busy !== null || n === 0} onClick={() => { setKind(k); setPreview(null) }} aria-pressed={kind === k}
                      style={{ padding: '9px 4px', borderRadius: 6, fontSize: 13, border: `1px solid ${kind === k ? 'var(--cs-text)' : 'var(--cs-border)'}`, background: kind === k ? 'var(--cs-card)' : 'transparent', color: 'var(--cs-text)', fontWeight: kind === k ? 600 : 400, opacity: n === 0 ? 0.4 : 1 }}>{t(label)}</button>
                  ))}
                </div>
              )}
              {txFiles && kind === 'transactions' && (
                <>
                  <label style={{ ...hint, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {t('cloudBackup.pickFile')}
                    <select value={txPick} onChange={(e) => setTxPick(e.target.value)} style={selectStyle}>
                      {txFiles.map((f) => <option key={f.name} value={f.name}>{txLabel(f)}</option>)}
                    </select>
                  </label>
                  <label style={{ ...hint, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {t('cloudBackup.pickTarget')}
                    <select value={ledger.id} onChange={(e) => setActiveLedger(e.target.value)} style={selectStyle}>
                      {ledgers.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.baseCurrency})</option>)}
                    </select>
                  </label>
                  <div style={hint}>{t('cloudBackup.txRestoreHint')}</div>
                </>
              )}
              {files && kind === 'settings' && (
                <>
                  <label style={{ ...hint, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {t('cloudBackup.pickFile')}
                    <select value={pick} onChange={(e) => { setPick(e.target.value); setPreview(null) }} style={selectStyle}>
                      {files.map((f) => <option key={f.name} value={f.name}>{f.summary.name}{f.summary.exportedAt ? ` · ${fmt(f.summary.exportedAt)}` : ''}</option>)}
                    </select>
                  </label>
                  <label style={{ ...hint, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {t('cloudBackup.pickTarget')}
                    <select value={ledger.id} onChange={(e) => { setActiveLedger(e.target.value); setPreview(null) }} style={selectStyle}>
                      {ledgers.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.baseCurrency})</option>)}
                    </select>
                  </label>
                  {preview && (
                    <>
                      <div style={{ fontSize: 13, color: 'var(--cs-text)', lineHeight: 1.7 }}>
                        {hasAnythingToAdd(preview.plan)
                          ? t('cloudBackup.willAdd', { a: preview.plan.accounts.length, c: preview.plan.categories.length, tr: preview.plan.trips.length, r: preview.plan.recurring.length })
                          : t('cloudBackup.nothingToAdd')}
                      </div>
                      <div style={hint}>{t('cloudBackup.noOverwrite')}</div>
                    </>
                  )}
                </>
              )}
              {modalError && <div role="alert" style={{ ...hint, color: 'var(--cs-danger)' }}>{modalError}</div>}
            </div>
            <div style={{ display: 'flex', gap: 8, padding: '10px 16px 14px', borderTop: '0.5px solid var(--cs-border)' }}>
              <button type="button" disabled={busy !== null} onClick={closeRestore} style={outline(busy !== null)}>{t('common.cancel')}</button>
              {kind === 'settings' && files && !preview && <button type="button" disabled={busy !== null || !chosen} onClick={onPreview} style={primary(busy !== null || !chosen)}>{t('cloudBackup.preview')}</button>}
              {kind === 'transactions' && txFiles && <button type="button" disabled={busy !== null || !txPick} onClick={onTxToImport} style={primary(busy !== null || !txPick)}>{t('cloudBackup.toImport')}</button>}
              {kind === 'settings' && preview && hasAnythingToAdd(preview.plan) && <button type="button" disabled={busy !== null} onClick={onApply} style={primary(busy !== null)}>{t('cloudBackup.apply')}</button>}
            </div>
          </div>
        </>
      )}
    </PaidSection>
  )
}

export default CloudBackupCard
