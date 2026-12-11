// Google Identity Services 的授權碼流程（彈窗）：只要求 drive.appdata，換回一次性 code 交給後端換 refresh token。
// 登入用的是 ID token（google.accounts.id），沒有 Drive 權限，所以這裡是另一次獨立授權。
import { GOOGLE_CLIENT_ID, GSI_SCRIPT_SRC } from '../../config/google'

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'

let gsiPromise: Promise<GoogleGsi | undefined> | null = null
const loadGsi = (): Promise<GoogleGsi | undefined> => {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google)
  if (!gsiPromise) {
    gsiPromise = new Promise<GoogleGsi | undefined>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = GSI_SCRIPT_SRC
      script.async = true
      script.onload = () => resolve(window.google)
      script.onerror = () => { gsiPromise = null; script.remove(); reject(new Error('gsi_load_failed')) }
      document.head.appendChild(script)
    })
  }
  return gsiPromise
}

// 錯誤代碼：gsi_load_failed（腳本被擋）、popup_failed_to_open（彈窗被擋）、popup_closed（使用者關掉）、access_denied（使用者拒絕）、unknown
export const requestDriveCode = async () => {
  const google = await loadGsi()
  const oauth2 = google?.accounts?.oauth2
  if (!oauth2?.initCodeClient) throw new Error('gsi_load_failed')
  return new Promise<string>((resolve, reject) => {
    const client = oauth2.initCodeClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: DRIVE_SCOPE,
      ux_mode: 'popup',
      callback: (resp) => (resp?.code ? resolve(resp.code) : reject(new Error(resp?.error === 'access_denied' ? 'access_denied' : 'unknown'))),
      error_callback: (err) => reject(new Error(err?.type === 'popup_failed_to_open' || err?.type === 'popup_closed' ? err.type : 'unknown')),
    })
    client.requestCode()
  })
}

// 錯誤代碼 → 多語系鍵（連接與還原共用）
/** 備份相關呼叫丟出的錯誤（DriveApiError 或一般 Error） */
export type DriveErr = { code?: string; message: string }

export const driveErrorKey = (code: string) => {
  const known = ['gsi_load_failed', 'popup_failed_to_open', 'popup_closed', 'access_denied', 'code_invalid', 'no_refresh_token', 'scope_missing', 'redirect_uri_mismatch', 'invalid_client', 'exchange_failed', 'revoked', 'drive_denied', 'drive_failed', 'not_connected', 'refresh_failed']
  return `cloudBackup.err.${known.includes(code) ? code : 'unknown'}`
}
