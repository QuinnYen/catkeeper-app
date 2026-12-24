// 版本檢查：單頁應用只在第一次載入時抓程式碼，PWA 或一直開著的分頁會停在舊版。
// 做法：背景請求 /（index.html，不快取），比對裡面入口 JS 的檔名（檔名帶雜湊，每次建置都不同）和目前載入的是否一樣。
const ENTRY_RE = /\/assets\/index-[A-Za-z0-9_-]+\.js/

// 從 HTML 文字找入口 JS 的路徑；找不到回傳 null
export const entryScriptOf = (html: string | null | undefined) => html?.match(ENTRY_RE)?.[0] ?? null

// 目前載入的入口 JS 路徑；開發模式（沒有雜湊檔名）回傳 null，代表不做檢查
export const currentEntryScript = (doc: { scripts?: Iterable<{ src?: string }> } | undefined = globalThis.document) =>
  [...(doc?.scripts ?? [])].map((s) => s.src?.match(ENTRY_RE)?.[0]).find(Boolean) ?? null

// index.html 的 <meta name="build"> 裡的提交代碼；沒有回傳 null
export const buildCommitOf = (html: string | null | undefined) => html?.match(/<meta name="build" content="([0-9a-f]*)"/)?.[1] || null

// 線上最新版的入口路徑與提交代碼；拿不到資料、失敗或找不到入口都回傳 null（失敗不打擾使用者）
export const fetchLatestBuild = async (fetchFn: typeof fetch = globalThis.fetch) => {
  try {
    const res = await fetchFn('/', { cache: 'no-store' })
    if (!res.ok) return null
    const html = await res.text()
    const entry = entryScriptOf(html)
    return entry ? { entry, commit: buildCommitOf(html) } : null
  } catch {
    return null
  }
}

// 有新版回傳 { 新的入口路徑, 提交代碼 }，沒有新版、拿不到資料或失敗都回傳 null
export const findNewVersion = async (current: string | null, fetchFn: typeof fetch = globalThis.fetch) => {
  if (!current) return null
  const latest = await fetchLatestBuild(fetchFn)
  return latest && latest.entry !== current ? latest : null
}

// 目前跑的版本和線上最新版是同一個提交（兩邊代碼都拿得到且相同）：程式一樣，不用提示更新。
// 拿不到代碼（本機建置、讀取失敗）時一律回 false，維持原本「有新版就提示」的行為
export const isSameBuild = (current: string | null | undefined, latest: string | null | undefined) => !!current && !!latest && current === latest
