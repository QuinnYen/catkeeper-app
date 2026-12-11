// Google Identity Services（accounts.google.com/gsi/client）載入後掛在 window.google 的部分。只列出本專案用到的。
interface GoogleCodeResponse {
  code?: string
  error?: string
}

interface GoogleCodeClient {
  requestCode(): void
}

interface GoogleIdCredentialResponse {
  credential?: string
}

interface GoogleGsi {
  accounts: {
    oauth2?: {
      initCodeClient(config: {
        client_id: string
        scope: string
        ux_mode: 'popup' | 'redirect'
        callback: (resp?: GoogleCodeResponse) => void
        error_callback: (err?: { type?: string }) => void
      }): GoogleCodeClient
    }
    id?: {
      initialize(config: { client_id: string; callback: (resp: GoogleIdCredentialResponse) => void; [key: string]: unknown }): void
      renderButton(parent: HTMLElement, options: Record<string, unknown>): void
      [key: string]: unknown
    }
  }
}

interface Window {
  google?: GoogleGsi
}
