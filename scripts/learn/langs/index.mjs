// 說明網站（/learn/）的語言清單。順序就是目錄底下語言切換的順序，第一個是預設語言（網址不加語言前綴，hreflang 的 x-default 也指向它）。
// 新增語言的步驟見 scripts/learn/README.md：複製 en.mjs 翻譯、在這裡加一行、把 soon 拿掉。
export const LANGS = [
  { code: 'zh-Hant', label: '中文', ogLocale: 'zh_TW', prefix: '/learn/', load: () => import('./zh-Hant.mjs') },
  { code: 'en', label: 'ENG', ogLocale: 'en_US', prefix: '/learn/en/', load: () => import('./en.mjs') },
  // soon: 只在目錄顯示灰色「即將推出」，不產生頁面、不進 hreflang 與 sitemap
  { code: 'ja', label: 'JP', ogLocale: 'ja_JP', prefix: '/learn/ja/', soon: true },
]
