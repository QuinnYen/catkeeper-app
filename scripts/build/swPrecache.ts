// 離線外殼（public/sw-app.js）的預快取清單與版本號：建置後掃 dist/，挑出 App 本體需要的檔案（約 2.4 MB）。
// 純函式（不碰檔案系統），vite.config.js 的 swPrecache 外掛負責讀檔與寫回；說明見 project-notes 的 guides/offline.md。

// 不預快取：說明網站與靜態頁（給搜尋引擎，App 用不到）、驗證與 SEO 檔、Service Worker 自己
const EXCLUDE = [
  /^learn\//, /^\.well-known\//, /^sw(-app)?\.js$/, /^privacy\.html$/, /^terms\.html$/, /^google[\w-]+\.html$/,
  /^robots\.txt$/, /^flags\/(LICENSE|README\.txt)$/, /^sitemap\.xml$/, /^llms\.txt$/, /^og-image\.png$/, /\.map$/,
]

/** files：dist 內的相對路徑（用 /）。回傳要預快取的網址路徑（開頭 /，index.html 另外用 /index.html），排序固定 */
export const selectPrecache = (files: string[]): string[] =>
  files.filter((f) => !EXCLUDE.some((re) => re.test(f))).map((f) => `/${f}`).sort()

/** 版本號：整份清單加上每個檔案內容雜湊的雜湊；任何一個檔案變了就變，所以每次有改動的部署都會是新的 Service Worker */
export const precacheVersion = (entries: { path: string; hash: string }[]): string => {
  const text = [...entries].sort((a, b) => (a.path < b.path ? -1 : 1)).map((e) => `${e.path}:${e.hash}`).join('\n')
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0
  return h.toString(16).padStart(8, '0')
}

const VERSION_LINE = "const VERSION = '__SW_VERSION__'"
const PRECACHE_LINE = 'const PRECACHE = __PRECACHE_URLS__'

/** 把範本裡的兩行占位符換成版本與清單；占位符不見了就丟錯（避免建置出沒有清單的 Service Worker） */
export const renderSw = (template: string, version: string, urls: string[]): string => {
  if (!template.includes(VERSION_LINE) || !template.includes(PRECACHE_LINE)) throw new Error('sw-app.js 範本缺少占位符')
  return template.replace(VERSION_LINE, `const VERSION = '${version}'`).replace(PRECACHE_LINE, `const PRECACHE = ${JSON.stringify(urls)}`)
}
