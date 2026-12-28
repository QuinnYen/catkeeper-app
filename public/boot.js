// 在畫面繪製前同步執行的兩段小腳本（從 index.html 的內嵌腳本搬出來，這樣 CSP 的 script-src 不需要 'unsafe-inline' 或雜湊）。
// 要同步（不能 defer、不能放進 module）：第一段在 App 載入前導向與換網址，第二段在第一次繪製前設好主題，深色使用者才不會閃白。
// index.html 引用時網址帶內容雜湊（vite.config.js 的 bootAssets），改這個檔案不用手動改版本號。

// 1) 舊網域 catsplit-app.web.app 的連結（LINE 聊天室裡舊的邀請連結）導到 catkeeper.org；
//    分享連結 /s/:id（含 LIFF 帶回來的 liff.state）在 App 載入前換回 /group/:id
;(function () {
  var l = location
  if (l.hostname === 'catsplit-app.web.app') {
    l.replace('https://catkeeper.org' + l.pathname + l.search + l.hash)
    return
  }
  var p = l.pathname
  var u = new URLSearchParams(l.search)
  var s = u.get('liff.state')
  var c = 0
  if (s && s.indexOf('/s/') === 0) { u.set('liff.state', '/group/' + s.slice(3)); c = 1 }
  if (p.indexOf('/s/') === 0) { p = '/group/' + p.slice(3); c = 1 }
  if (c) {
    var q = u.toString()
    history.replaceState(null, '', p + (q ? '?' + q : '') + l.hash)
  }
})()

// 2) 畫面繪製前先設好主題。邏輯同 src/theme/theme.js 的 resolveTheme，修改時兩處要同步
;(function () {
  var m = null
  try { m = localStorage.getItem('cs-theme') } catch { /* 無痕模式等讀不到，用系統設定 */ }
  var d = m === 'dark' || (m !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = d ? 'dark' : 'light'
})()

// 3) 開機畫面的文字語言：順序同 src/i18n/I18nProvider.tsx 的 likelyEnglish（網址 ?lang、儲存的選擇、瀏覽器語言；zh 開頭是中文，其餘英文）。
//    這支腳本在 <head> 執行，#root 還沒解析出來，所以只在 <html> 標記語言，由 boot.css 決定顯示哪一種文字（HTML 裡中英文都寫了，中文給不執行 JavaScript 的爬蟲看）。
//    LIFF 語言要等 App 啟動才知道，這裡不考慮。修改時兩處要同步
;(function () {
  var tag = null
  try { tag = new URLSearchParams(location.search).get('lang') || localStorage.getItem('catsplit-lang') } catch { /* 讀不到就看瀏覽器語言 */ }
  if (!tag) tag = navigator.language
  if (tag && !/^zh/i.test(tag)) document.documentElement.dataset.bootLang = 'en'
})()

// 4) LINE 內建瀏覽器：標記在 <html>，由 index.css 把整體略縮小（LINE 會套用自己的文字縮放，字會偏大）。
//    判斷式同 src/utils/swRegister.ts 的 isLineBrowser
;(function () {
  if (/\bLine\//i.test(navigator.userAgent)) document.documentElement.dataset.line = '1'
})()
