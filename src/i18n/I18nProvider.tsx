import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import zhTW from './zh-TW'
import { CAT_LOGO } from '../utils/brand'
import { EN_READY, normalizeLang, pickLanguage, translate } from './core'
import type { Dict, Lang } from './core'
import { makeFormat } from './format'
import type { TFn } from '../types/i18n'

export interface I18nValue {
  lang: Lang
  setLang: (next: Lang) => void
  t: TFn
  fmt: ReturnType<typeof makeFormat>
  enReady: boolean
  applyAutoLanguage: (lang?: string | null) => void
}

const STORAGE_KEY = 'catsplit-lang'

const readStored = () => {
  try { return localStorage.getItem(STORAGE_KEY) } catch { return null }
}
const writeStored = (lang: string) => {
  try { localStorage.setItem(STORAGE_KEY, lang) } catch { /* 無痕模式等情況存不了，這次不記住即可 */ }
}

// 英文字典（約 66 KB）用到才下載，中文使用者不用付這份成本；zh-TW 一定在主程式裡（也是缺 key 時的退路）。
// 已知會用英文（存的選擇、網址參數、瀏覽器語言）就在模組載入時先開始下載，和 React 啟動同時進行
let enPromise: Promise<Dict> | null = null
const loadEn = (): Promise<Dict> => {
  enPromise ??= import('./en').then((m) => m.default).catch((e) => { enPromise = null; throw e })
  return enPromise
}
const likelyEnglish = () => {
  try {
    const chosen = normalizeLang(new URLSearchParams(window.location.search).get('lang')) || normalizeLang(readStored())
    return (chosen ?? normalizeLang(navigator.language)) === 'en'
  } catch { return false }
}
if (typeof window !== 'undefined' && likelyEnglish()) loadEn().catch(() => {})

// 測試用：網址帶 ?lang=en 時手動切換語言並記住（分享連結的預覽語言用的是 hl，不是這個參數）
const readInitialChoice = () => {
  const fromUrl = normalizeLang(new URLSearchParams(window.location.search).get('lang'))
  if (fromUrl) {
    writeStored(fromUrl)
    return fromUrl
  }
  return normalizeLang(readStored())
}

const I18nContext = createContext<I18nValue | null>(null)

export const I18nProvider = ({ children }: { children: ReactNode }) => {
  const [choice, setChoice] = useState(readInitialChoice)
  const [liffLang, setLiffLang] = useState<string | null | undefined>(null)

  const lang = pickLanguage({ urlLang: choice, liffLang, navLang: navigator.language })

  // 英文字典載入：lang 是 en 就載入，載入失敗就用中文（translate 缺 key 時本來就退回 zh-TW）。
  // booted：第一次畫面要不要等字典——一開始就是英文才等（等的時候顯示和開機畫面一樣的 logo，不出現中文再換英文）；中文開始的，之後才換英文時直接先用中文，載好再換
  const [enDict, setEnDict] = useState<Dict | null>(null)
  const [booted, setBooted] = useState(lang !== 'en')
  useEffect(() => {
    if (lang !== 'en' || enDict) return
    let cancelled = false
    loadEn()
      .then((d) => { if (!cancelled) { setEnDict(d); setBooted(true) } })
      .catch((e) => { console.error('Failed to load English dictionary', e); if (!cancelled) setBooted(true) })
    return () => { cancelled = true }
  }, [lang, enDict])
  const dicts = useMemo(() => ({ 'zh-TW': zhTW, en: enDict ?? undefined }), [enDict])

  const setLang = useCallback((next: Lang) => {
    writeStored(next)
    setChoice(next)
  }, [])

  const t = useCallback<TFn>(
    (key, params) => translate(dicts, lang, key, params, import.meta.env.DEV ? (k) => console.warn(`[i18n] missing key: ${k}`) : undefined),
    [dicts, lang],
  )
  const fmt = useMemo(() => makeFormat(lang), [lang])

  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-Hant'
  }, [lang])

  const value = useMemo(
    () => ({ lang, setLang, t, fmt, enReady: EN_READY, applyAutoLanguage: setLiffLang }),
    [lang, setLang, t, fmt],
  )
  // 一開始就是英文、字典還沒到：顯示同開機畫面的 logo（index.html 的 .boot），字典到了再顯示 App
  if (!booted && lang === 'en' && !enDict) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--cs-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <img src={CAT_LOGO} alt="" width="64" height="64" />
      </div>
    )
  }
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useI18n = () => {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider')
  return ctx
}
