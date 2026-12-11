// 內容安全政策（CSP）的唯一來源：firebase.json 的標頭、sharePage 函式的回應都用這份（scripts/tests/utils/hostingHeaders.test.ts 會比對兩邊一致）。
// 目前是 Report-Only：只回報違規、不攔截；收集一陣子確認 Google 登入、LINE 登入（含 LINE 內建瀏覽器）、App Check、匯率、假日、收據圖片
// 都沒有違規，再把標頭名稱改成 Content-Security-Policy（說明見私有文件 project-notes）。
export const CSP_REPORT_URI = 'https://asia-east1-catsplit-app.cloudfunctions.net/cspReport'

const SELF = "'self'"
const GOOGLE_GSI = 'https://accounts.google.com/gsi/'
const RECAPTCHA = ['https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/']

export const DIRECTIVES: Record<string, string[]> = {
  'default-src': [SELF],
  // 內嵌腳本已全部搬成外部檔（public/boot.js），所以不需要 'unsafe-inline'
  'script-src': [SELF, `${GOOGLE_GSI}client`, ...RECAPTCHA, 'https://*.line-scdn.net'],
  // 樣式：編譯後的 CSS 檔、Google 登入按鈕的樣式。要放行 'unsafe-inline'：Google 登入的腳本（accounts.google.com/gsi/client）
  // 會自己插入內嵌的 <style> 與 style 屬性（實測有 style-src-elem、style-src-attr 的違規，全部來自它），不放行按鈕會壞。
  // 我們自己的程式沒有這個需求（React 用 CSSOM 設定 style，不受限制）；內嵌樣式的風險遠低於內嵌腳本，script-src 維持嚴格
  'style-src': [SELF, "'unsafe-inline'", `${GOOGLE_GSI}style`],
  // 頭像來自 LINE、Google、dicebear 等任意 https 網址，沒辦法列死
  'img-src': [SELF, 'data:', 'blob:', 'https:'],
  'font-src': [SELF],
  'connect-src': [
    SELF,
    'https://firestore.googleapis.com',
    'https://firebasestorage.googleapis.com',
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
    'https://firebaseinstallations.googleapis.com',
    'https://content-firebaseappcheck.googleapis.com',
    'https://asia-east1-catsplit-app.cloudfunctions.net',
    'https://open.er-api.com',
    'https://cdn.jsdelivr.net',
    'https://raw.githubusercontent.com',
    'https://*.line.me',
    'https://*.line-scdn.net',
    GOOGLE_GSI,
    ...RECAPTCHA,
  ],
  'frame-src': [GOOGLE_GSI, ...RECAPTCHA],
  // 圖片壓縮（browser-image-compression）用 blob 網址開 Web Worker
  'worker-src': [SELF, 'blob:'],
  'object-src': ["'none'"],
  'base-uri': [SELF],
  'form-action': [SELF],
  'frame-ancestors': ["'none'"],
}

export const buildCsp = ({ reportUri = CSP_REPORT_URI }: { reportUri?: string } = {}) =>
  [...Object.entries(DIRECTIVES).map(([name, sources]) => `${name} ${sources.join(' ')}`), ...(reportUri ? [`report-uri ${reportUri}`] : [])].join('; ')

// Report-Only 與正式的標頭名稱；改成正式只要換這個常數（並重新產生 firebase.json 的標頭，測試會提醒）
export const CSP_HEADER_NAME = 'Content-Security-Policy-Report-Only'
