// 「設定 → 帳號」的雲端備份卡片（免費，預設折疊）：把帳本設定備份到使用者自己 Google 雲端硬碟的隱藏資料夾（appDataFolder）。
// 區塊固定：標題、條列「帳本設定」、時間行與按鈕列一直在，只有時間行與按鈕依連線狀態更新，不因載入而整塊消失或重畫。
// 卡片上只有兩行字（條列項目與時間）；帳目備份（每週，見 functions/driveBackup.js）刻意不在畫面上提及。
// ★維護者內部資訊：帳目可由每週 CSV 備份還原，入口由 RestoreDialog.tsx 的 SHOW_TX_RESTORE 控制（預設關），步驟寫在該檔註解與私有文件（project-notes）。
// 連接 = Google 授權彈窗（只要求 drive.appdata）；之後每天自動備份；還原只把缺的設定補進所選帳本，不覆蓋（RestoreDialog）。
import { useEffect, useState, type CSSProperties } from 'react'
import PaidSection from '../../components/PaidSection'
import { useApp } from '../../context/AppContext'
import { useI18n } from '../../i18n/I18nProvider'
import { canUseDriveBackup, driveStatus, connectDrive, driveBackupNow, disconnectDrive } from '../../utils/driveBackupApi'
import { requestDriveCode, driveErrorKey, type DriveErr } from './googleCode'
import RestoreDialog from './RestoreDialog'
import { isOfflineError } from '../../utils/apiFetch'
import { confirmDialog } from '../../utils/dialogs'

const hint: CSSProperties = { fontSize: 12, color: 'var(--cs-text-sub)', lineHeight: 1.6 }
// 三個按鈕並排：等寬三欄、字小一點、允許換行（窄手機約 95px 一顆）
const triple: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }
const btn = (disabled: boolean, extra: CSSProperties): CSSProperties => ({ padding: '10px 4px', borderRadius: 6, fontSize: 13, lineHeight: 1.3, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1, ...extra })
const fmt = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleString() : null)

interface DriveStatus { connected: boolean; enabled?: boolean; lastBackupAt?: number | null; lastError?: string | null; failed?: boolean }

const CloudBackupCard = () => {
  const { t } = useI18n()
  const { liffInstance } = useApp()
  const inLine = !!liffInstance?.isInClient?.() // LINE 內建瀏覽器擋 Google 授權彈窗
  const [status, setStatus] = useState<DriveStatus | null>(null) // null 載入中；{ connected, enabled, lastBackupAt, lastError, failed? }
  const [busy, setBusy] = useState<string | null>(null) // 'connect' | 'now' | 'disconnect'
  const [error, setError] = useState('')
  const [restoreOpen, setRestoreOpen] = useState(false)

  const refresh = async () => {
    try { setStatus(await driveStatus()) } catch { setStatus({ connected: false, failed: true }) }
  }
  useEffect(() => {
    if (!canUseDriveBackup()) return undefined
    let alive = true
    driveStatus().then((r) => alive && setStatus(r)).catch(() => alive && setStatus({ connected: false, failed: true }))
    return () => { alive = false }
  }, [])

  const run = async (name: string, fn: () => Promise<void>) => {
    if (!navigator.onLine) { setError(t('offline.needNetwork')); return } // 雲端備份要連線
    setBusy(name); setError('')
    try { await fn() } catch (e) { setError(isOfflineError(e) ? t('offline.needNetwork') : t(driveErrorKey((e as DriveErr).code ?? (e as DriveErr).message))) } finally { setBusy(null) }
  }
  const onConnect = () => run('connect', async () => {
    const r = await connectDrive(await requestDriveCode())
    if (r.error) setError(t(driveErrorKey(r.error)))
    await refresh()
  })
  const onSync = () => run('now', async () => { await driveBackupNow(); await refresh() })
  const onDisconnect = async () => {
    if (!await confirmDialog(t('cloudBackup.disconnectConfirm'), { danger: true })) return
    run('disconnect', async () => { await disconnectDrive(); await refresh() })
  }

  if (!canUseDriveBackup()) return null
  const loading = status === null
  const needReauth = !!status?.connected && (status.enabled === false || status.lastError === 'revoked')
  const connected = !!status?.connected && !needReauth
  const idle = busy !== null
  const timeLine = loading ? t('cloudBackup.loading')
    : status.failed ? t('cloudBackup.statusFailed')
      : needReauth ? t('cloudBackup.needReauth')
        : !connected ? t('cloudBackup.notConnected')
          : status.lastBackupAt ? fmt(status.lastBackupAt) : t('cloudBackup.never')
  const lastErr = connected && status.lastError ? t(driveErrorKey(status.lastError)) : ''
  const danger = needReauth || !!status?.failed

  return (
    <PaidSection title={t('cloudBackup.title')} status="free">
      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--cs-text)', lineHeight: 1.7 }}>
        <li>{t('cloudBackup.itemSettings')}</li>
      </ul>
      <div style={{ ...hint, color: danger ? 'var(--cs-danger)' : 'var(--cs-text-sub)' }}>{timeLine}</div>
      {lastErr && <div style={{ ...hint, color: 'var(--cs-danger)' }}>{lastErr}</div>}
      {inLine && !connected && <div style={{ ...hint, color: 'var(--cs-danger)' }}>{t('cloudBackup.lineBlocked')}</div>}

      <div style={triple}>
        {connected || loading ? (
          <>
            <button type="button" disabled={loading || idle} onClick={onSync} style={btn(loading || idle, { border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontWeight: 600 })}>{busy === 'now' ? t('cloudBackup.backing') : t('cloudBackup.now')}</button>
            <button type="button" disabled={loading || idle} onClick={() => setRestoreOpen(true)} style={btn(loading || idle, { border: '1px solid var(--cs-border)', background: 'transparent', color: 'var(--cs-text)' })}>{t('cloudBackup.restore')}</button>
            <button type="button" disabled={loading || idle} onClick={onDisconnect} style={btn(loading || idle, { border: '1px solid var(--cs-danger-border)', background: 'transparent', color: 'var(--cs-danger)' })}>{t('cloudBackup.disconnect')}</button>
          </>
        ) : (
          <button type="button" disabled={inLine || idle} onClick={onConnect} style={btn(inLine || idle, { gridColumn: '1 / -1', border: 'none', background: 'var(--cs-rc-stamp)', color: 'var(--cs-rc-stamp-text)', fontWeight: 600, padding: '11px 4px', fontSize: 14 })}>
            {busy === 'connect' ? t('cloudBackup.connecting') : t(needReauth ? 'cloudBackup.reconnect' : 'cloudBackup.connect')}
          </button>
        )}
      </div>
      {error && <div role="alert" style={{ ...hint, color: 'var(--cs-danger)' }}>{error}</div>}
      {restoreOpen && <RestoreDialog onClose={() => setRestoreOpen(false)} onNotice={setError} />}
    </PaidSection>
  )
}

export default CloudBackupCard
