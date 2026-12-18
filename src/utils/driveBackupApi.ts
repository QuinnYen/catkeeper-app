// 雲端備份的後端呼叫（functions/index.js 的 connectDrive、driveStatus、driveBackupNow、readDriveBackups、disconnectDrive）。
import { apiFetch } from './apiFetch'
import { auth } from '../config/firebase'

const base = (name: string) => import.meta.env.VITE_TOKEN_EXCHANGE_URL?.replace('/lineLogin', `/${name}`)
export const canUseDriveBackup = () => !!base('driveStatus')

export class DriveApiError extends Error {
  code: string
  status: number
  constructor(code: string, status: number) { super(code); this.code = code; this.status = status }
}

const call = async (name: string, body: Record<string, unknown> = {}) => {
  const url = base(name)
  if (!url) throw new DriveApiError('not_configured', 0)
  const idToken = await auth.currentUser!.getIdToken()
  const res = await apiFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new DriveApiError(json.error ?? 'internal_error', res.status)
  return json
}

export const driveStatus = () => call('driveStatus')
export const connectDrive = (code: string) => call('connectDrive', { code })
export const driveBackupNow = () => call('driveBackupNow')
export const disconnectDrive = () => call('disconnectDrive')
// 沒帶參數：設定檔；{ kind: 'transactions' }：帳目備份清單；再加 name：該檔 CSV 內容
export const readDriveBackups = (body: { kind?: string; name?: string } = {}) => call('readDriveBackups', body)
