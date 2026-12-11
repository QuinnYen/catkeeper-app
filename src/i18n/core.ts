// 語言判定與翻譯的純函式（不依賴瀏覽器或 Vite，方便用 node:test 直接測）
// true：沒手動選過語言時，依 LIFF／瀏覽器語言自動判定；false：自動判定一律是中文，只有手動選擇才會是英文（出問題時改回 false 即可）
export const EN_READY = true

export type Lang = 'zh-TW' | 'en'
export type Dict = Record<string, string | undefined>
export type TranslateParams = Record<string, string | number>


// zh 開頭 → 繁體中文；其他非空語言（ja、ko…）→ 英文；空值 → null
export const normalizeLang = (tag: unknown): Lang | null => {
  if (typeof tag !== 'string' || !tag.trim()) return null
  return /^zh/i.test(tag.trim()) ? 'zh-TW' : 'en'
}

// 優先順序：手動選擇（網址參數、儲存值）→（EN_READY 為 false 時固定中文）→ LIFF → 瀏覽器 → 中文
export const pickLanguage = ({ urlLang, stored, liffLang, navLang, enReady = EN_READY }: { urlLang?: unknown; stored?: unknown; liffLang?: unknown; navLang?: unknown; enReady?: boolean } = {}): Lang => {
  const manual = normalizeLang(urlLang) || normalizeLang(stored)
  if (manual) return manual
  if (!enReady) return 'zh-TW'
  return normalizeLang(liffLang) || normalizeLang(navLang) || 'zh-TW'
}

// 缺 key 時先退回 zh-TW，再退回 key 本身；缺 key 時呼叫 onMissing(key)
// 單數：params.n 剛好是 1，且字典有 `${key}.one` 時改用它（例如英文 '{n} expense'）；
// 沒有 .one 的語言（中文）與沒傳 n 的呼叫維持原樣
export const translate = (dicts: Partial<Record<Lang, Dict>>, lang: Lang, key: string, params?: TranslateParams, onMissing?: (key: string) => void): string => {
  let dict = dicts[lang]
  let text: string | undefined = dict?.[key]
  if (text === undefined) {
    onMissing?.(key)
    dict = dicts['zh-TW']
    text = dict?.[key] ?? key
  }
  if (params?.n === 1 && dict?.[`${key}.one`] !== undefined) text = dict[`${key}.one`]!
  return params ? text.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m)) : text
}
