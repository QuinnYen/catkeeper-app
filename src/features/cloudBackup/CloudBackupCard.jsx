// 「設定 → 帳號」的雲端備份卡片（免費）：把帳本設定備份到使用者自己 Google 雲端硬碟的隱藏資料夾（appDataFolder）。
// 連接 = Google 授權彈窗（只要求 drive.appdata）；之後每天自動備份，也可立即備份；還原只把缺的設定補進目前帳本，不覆蓋。
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useApp } from '../../context/AppContext'
import { useI18n } from '../../i18n/I18nProvider'
import { useLedger } from '../ledger/LedgerContext'
import { canUseDriveBackup, driveStatus, connectDrive, driveBackupNow, disconnectDrive, readDriveBackups } from '../../utils/driveBackupApi'
import { requestDriveCode, driveErrorKey } from './googleCode'
import { parseSettingsBackup, planSettingsMerge, hasAnythingToAdd } from './settingsBackup'
import { loadCurrentSettings, writeSettingsMerge } from './write'

const card = { background: 'var(--cs-card)', border: '0.5px solid var(--cs-border)', borderRadius: 8, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }
const hint = { fontSize: 12, color: 'var(--cs-text-sub)', lineHeight: 1.6 }
const outline = (disabled) => ({ flex: 1, padding: '10px 0', borderRadius: 6, border: '1px solid var(--cs-border)', background: 'transparent', color: 'var(--cs-text)', fontSize: 14, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1 })
const primary = (disabled) => ({ flex: 1, padding: '11px 0', borderRadius: 6, border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontSize: 14, fontWeight: 600, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1 })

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

  const refresh = useCallback(async () => {
    try { setStatus(await driveStatus()) } catch { setStatus({ connected: false, failed: true }) }
  }, [])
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

  const onRestore = () => run('restore', async () => {
    const { files: raw } = await readDriveBackups()
    const parsed = raw.map((f) => ({ name: f.name, ...parseSettingsBackup(f.json) })).filter((f) => f.ok)
    if (parsed.length === 0) { setError(t('cloudBackup.noFiles')); return }
    setFiles(parsed)
    const own = parsed.find((f) => f.name === `settings-${ledger.id}.json`)
    setPick((own ?? parsed[0]).name)
    setPreview(null)
  })

  const chosen = useMemo(() => files?.find((f) => f.name === pick) ?? null, [files, pick])

  const onPreview = () => run('apply', async () => {
    const current = await loadCurrentSettings(uid, ledger.id)
    setPreview({ plan: planSettingsMerge(chosen.settings, current) })
  })
  const onApply = () => run('apply', async () => {
    const n = await writeSettingsMerge(uid, ledger.id, preview.plan)
    showToast?.(t('cloudBackup.restored', { n }))
    setPreview(null); setFiles(null)
  })

  if (!canUseDriveBackup()) return null
  const needReauth = status?.connected && (status.enabled === false || status.lastError === 'revoked')
  const connected = status?.connected && !needReauth
  const lastErr = connected && status.lastError ? t(driveErrorKey(status.lastError)) : ''

  return (
    <div style={card}>
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--cs-text)' }}>{t('cloudBackup.title')}</div>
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
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={busy !== null} onClick={onNow} style={primary(busy !== null)}>{busy === 'now' ? t('cloudBackup.backing') : t('cloudBackup.now')}</button>
            <button type="button" disabled={busy !== null} onClick={onRestore} style={outline(busy !== null)}>{t('cloudBackup.restore')}</button>
          </div>
          <button type="button" disabled={busy !== null} onClick={onDisconnect} style={{ ...outline(busy !== null), flex: 'none', fontSize: 13 }}>{t('cloudBackup.disconnect')}</button>
        </>
      )}

      {files && (
        <div style={{ borderTop: '0.5px solid var(--cs-border)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label style={{ ...hint, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {t('cloudBackup.pickFile')}
            <select value={pick} onChange={(e) => { setPick(e.target.value); setPreview(null) }} style={{ border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '8px 10px', fontSize: 14, background: 'var(--cs-bg)', color: 'var(--cs-text)' }}>
              {files.map((f) => <option key={f.name} value={f.name}>{f.summary.name}{f.summary.exportedAt ? ` · ${fmt(f.summary.exportedAt)}` : ''}</option>)}
            </select>
          </label>
          <label style={{ ...hint, display: 'flex', flexDirection: 'column', gap: 4 }}>
            {t('cloudBackup.pickTarget')}
            <select value={ledger.id} onChange={(e) => { setActiveLedger(e.target.value); setPreview(null) }} style={{ border: '0.5px solid var(--cs-border)', borderRadius: 6, padding: '8px 10px', fontSize: 14, background: 'var(--cs-bg)', color: 'var(--cs-text)' }}>
              {ledgers.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.baseCurrency})</option>)}
            </select>
          </label>
          {!preview && <button type="button" disabled={busy !== null || !chosen} onClick={onPreview} style={primary(busy !== null || !chosen)}>{t('cloudBackup.preview')}</button>}
          {preview && (
            <>
              <div style={{ fontSize: 13, color: 'var(--cs-text)', lineHeight: 1.7 }}>
                {hasAnythingToAdd(preview.plan)
                  ? t('cloudBackup.willAdd', { a: preview.plan.accounts.length, c: preview.plan.categories.length, tr: preview.plan.trips.length, r: preview.plan.recurring.length })
                  : t('cloudBackup.nothingToAdd')}
              </div>
              <div style={hint}>{t('cloudBackup.noOverwrite')}</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" disabled={busy !== null} onClick={() => { setFiles(null); setPreview(null) }} style={outline(busy !== null)}>{t('common.cancel')}</button>
                {hasAnythingToAdd(preview.plan) && <button type="button" disabled={busy !== null} onClick={onApply} style={primary(busy !== null)}>{t('cloudBackup.apply')}</button>}
              </div>
            </>
          )}
        </div>
      )}
      {error && <div role="alert" style={{ ...hint, color: 'var(--cs-danger)' }}>{error}</div>}
    </div>
  )
}

export default CloudBackupCard
