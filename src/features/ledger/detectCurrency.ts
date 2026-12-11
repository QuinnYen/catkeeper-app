// 依裝置語言的地區（zh-HK）、時區（Asia/Taipei）推測使用者的預設統計幣別；都判斷不出來時中文用 TWD、其他用 USD。
// 只是「預選」：新使用者建立第一個帳本前會讓他確認（DefaultLedgerDialog），訪客直接用推測值當匯率頁的基準幣。
import { validCode } from '../fx/fxMath.ts'

// 地區 → 幣別（只收 config/currencies.js 有的幣別）；歐元區國家都對 EUR
const EURO = ['DE', 'FR', 'IT', 'ES', 'NL', 'BE', 'AT', 'PT', 'IE', 'FI', 'GR', 'LU', 'SK', 'SI', 'EE', 'LV', 'LT', 'MT', 'CY', 'HR']
const REGION_CURRENCY: Record<string, string> = {
  TW: 'TWD', JP: 'JPY', US: 'USD', CN: 'CNY', HK: 'HKD', MO: 'MOP', KR: 'KRW', GB: 'GBP', AU: 'AUD', CA: 'CAD', SG: 'SGD', TH: 'THB',
  VN: 'VND', MY: 'MYR', PH: 'PHP', ID: 'IDR', IN: 'INR', NZ: 'NZD', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', TR: 'TRY', AE: 'AED',
  PL: 'PLN', CZ: 'CZK', MX: 'MXN', BR: 'BRL',
  ...Object.fromEntries(EURO.map((r) => [r, 'EUR'])),
}

// 時區 → 幣別（沒有地區時的第二線）
const TIMEZONE_CURRENCY: Record<string, string> = {
  'Asia/Taipei': 'TWD', 'Asia/Tokyo': 'JPY', 'Asia/Shanghai': 'CNY', 'Asia/Hong_Kong': 'HKD', 'Asia/Macau': 'MOP', 'Asia/Seoul': 'KRW',
  'Europe/London': 'GBP', 'Australia/Sydney': 'AUD', 'Australia/Melbourne': 'AUD', 'Asia/Singapore': 'SGD', 'Asia/Bangkok': 'THB',
  'Asia/Ho_Chi_Minh': 'VND', 'Asia/Kuala_Lumpur': 'MYR', 'Asia/Manila': 'PHP', 'Asia/Jakarta': 'IDR', 'Asia/Kolkata': 'INR',
  'Pacific/Auckland': 'NZD', 'Europe/Zurich': 'CHF', 'Europe/Stockholm': 'SEK', 'Europe/Oslo': 'NOK', 'Europe/Copenhagen': 'DKK',
  'Europe/Istanbul': 'TRY', 'Asia/Dubai': 'AED', 'Europe/Warsaw': 'PLN', 'Europe/Prague': 'CZK', 'America/Mexico_City': 'MXN',
  'America/Sao_Paulo': 'BRL', 'America/Toronto': 'CAD', 'America/Vancouver': 'CAD',
  'America/New_York': 'USD', 'America/Chicago': 'USD', 'America/Denver': 'USD', 'America/Los_Angeles': 'USD',
  'Europe/Berlin': 'EUR', 'Europe/Paris': 'EUR', 'Europe/Rome': 'EUR', 'Europe/Madrid': 'EUR', 'Europe/Amsterdam': 'EUR',
}

/** 語言標籤（'zh-Hant-TW'、'en_US'）裡的地區碼：兩個英文字母（或三個數字）的那一段；沒有回 null */
export const regionOf = (tag: unknown) => {
  const m = String(tag ?? '').split(/[-_]/).slice(1).find((p) => /^[A-Za-z]{2}$/.test(p))
  return m ? m.toUpperCase() : null
}

/**
 * @param {{ languages?: string[], timeZone?: string }} env  languages 依優先順序（navigator.languages），timeZone 是 IANA 時區
 * @returns {string} 一定是 config/currencies.js 有的幣別代碼
 */
export const detectCurrency = ({ languages = [], timeZone = '' }: { languages?: string[]; timeZone?: string } = {}) => {
  for (const tag of languages) {
    const region = regionOf(tag)
    const c = region ? REGION_CURRENCY[region] : undefined
    const ok = validCode(c)
    if (ok) return ok
  }
  const byZone = TIMEZONE_CURRENCY[timeZone]
  const zoneOk = validCode(byZone)
  if (zoneOk) return zoneOk
  return /^zh/i.test(languages[0] ?? '') ? 'TWD' : 'USD'
}

/** 讀瀏覽器環境（不能用就退回空環境） */
export const detectCurrencyHere = () => {
  let timeZone = ''
  try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '' } catch { /* 沒有 Intl 就略過時區 */ }
  const languages = typeof navigator === 'undefined' ? [] : (navigator.languages?.length ? [...navigator.languages] : [navigator.language].filter(Boolean))
  return detectCurrency({ languages, timeZone })
}
