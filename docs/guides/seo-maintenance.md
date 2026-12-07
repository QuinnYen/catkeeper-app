# 搜尋排名維護（SEO）

目標：讓搜尋「旅遊分帳」「多人分帳」「室友分攤」等通用詞的人有機會找到貓掌櫃，並讓現有使用者有地方查功能怎麼用。品牌詞本來就容易排前面，**要爭取的是通用詞**，這需要內容與時間，沒有任何方法能保證名次。

## 現況

- **說明網站 `public/learn/`**：中文 10 頁（總覽、情境教學 4 篇、功能說明 4 篇、常見問題）加英文版 `public/learn/en/` 10 頁。純 HTML 加共用 CSS（內嵌），不進 React。Hosting 會先提供 `public/` 內存在的檔案，所以新增頁面不用改 `firebase.json`。
- **生成器**：`scripts/learn/`（版型 `build.mjs`、語言檔 `langs/<code>.mjs`、語言清單 `langs/index.mjs`），用法見該資料夾的 `README.md`。**不要直接改 `public/learn/**`**，改語言檔後執行 `node scripts/learn/build.mjs`。
- **結構化資料**：首頁 `@graph`（`Organization`、`WebSite`、`WebApplication`）；教學與說明頁有 `Article`，各頁有 `BreadcrumbList`，常見問題有 `FAQPage`（內容必須和頁面可見文字一致）。
- **其他**：`public/sitemap.xml`（含語言對照）、`public/robots.txt`、`public/llms.txt`、分享圖 `public/og-image.png`（1200×630）、中英文頁互相加 `hreflang`。`/about.html`、`/about.en.html` 已刪除，`firebase.json` 做 301 轉址（`/about.html` → `/learn/`，`/about.en.html` → `/learn/en/`）。
- **入口**：頭像選單的「使用說明」、登入頁底部連結（`learnUrl(lang)`，`src/utils/learnUrl.js`）、`index.html` 靜態區、README。**`components/UserHeader.jsx` 不要動。**
- **`terms.html`、`privacy.html`**：不加 `noindex`（Google OAuth 驗證要求可被存取）。
- **首頁（登入頁）**是單頁應用，`canonical` 固定指向 `https://catkeeper.org/`，所有 App 路由（`/ledger` 等）共用它，爬蟲看到的是登入畫面，這是對的，不用改。

## 寫內容的原則（避免像 AI 寫的）

- 從真實操作寫起：實際截圖（`public/learn/img/`，先壓成 `.webp`，單張盡量 100 KB 以下）、按哪裡、看到什麼。截圖用 Firebase 模擬器加示範資料，確認沒有個人資料。
- 用具體例子與數字，結果頁的金額要和 App 實際算出來的一致（寫之前用 App 實測）。
- 不寫沒做的功能，功能改版時回頭檢查對應頁面。
- 禁用空話（「一次搞定」「輕鬆管理」「強大功能」）。標題直接說這頁解決什麼問題。
- 每頁鎖定一組關鍵字；唯一的 `<title>`（約 30 字內）與 `description`（約 70–100 字）、單一 `<h1>`、有 `canonical`、Open Graph、麵包屑；圖片要有 `alt` 與 `width`／`height`，非首屏圖片 `loading="lazy"`。教學頁內文 800 字以上才有排名機會。
- 英文版刻意不寫「最少轉帳次數」，用「少量轉帳，不會超過牽涉人數減 1」。要不要改回，另外決定。
- 刻意不做：買連結、關鍵字堆砌、複製別人的文章；把說明網站做成 React 路由；`ai-catalog.json`（給提供 MCP／A2A 的網站用的草案規格，我們沒有可列的資源）。

## 檢查清單（需要使用者操作）

**部署後**
- [ ] Search Console：重新提交 sitemap；對新網址逐頁「要求建立索引」，優先 `/learn/`、`/learn/en/`、兩種語言的旅遊分帳頁。
- [ ] 「網址檢查」看 `/learn/` 的渲染畫面，確認 Google 看到的是中文頁（沒被依瀏覽器語言自動導向英文版）。
- [ ] [Rich Results Test](https://search.google.com/test/rich-results) 驗證中英文 FAQ 與麵包屑沒有錯誤。
- [ ] 重跑 `/learn/` 手機版 PageSpeed，確認 Performance、Accessibility、SEO 都在 90 以上（2026-12-03 為 99）。
- [ ] Google OAuth 品牌驗證資料裡沒有舊的 `about` 網址（首頁登記的是 `https://catkeeper.org/`）。
- [ ] 在 LINE 內建瀏覽器確認頭像選單的「使用說明」另開分頁正常。

**上線 2–4 週後**
- [ ] Search Console「成效」看各頁曝光、點擊與實際搜尋詞，依詞調整標題與內文。新頁通常要數週才收錄、數月才有穩定名次，短期看不到名次是正常的。

## 可再做（依價值排序）

1. 新增情境教學頁（每頁對應一種搜尋意圖）：聚餐 AA、情侶／夫妻共同開銷、代墊款、團購分攤、日本旅遊刷卡匯率。
2. 日文版：`scripts/learn/langs/index.mjs` 已預留 `ja`（`soon`），複製 `langs/en.mjs` 翻譯並在 `src/utils/learnUrl.js` 加對應（步驟見 `scripts/learn/README.md`）。
3. 外部連結與品牌曝光（LINE 官方帳號、社群、旅遊與記帳討論版的自然分享；不買連結）。
4. 英文版要不要把「少量轉帳」改回「最少轉帳次數」（P23 已保證 16 人以內最少）。

## 效能備忘

- 首頁與登入頁的啟動流程見 [啟動速度](startup-performance.md)。
- 還沒做、也決定不做的小項目：`index.html` 對 LINE 主機的 `preconnect`（只有 LINE 內建瀏覽器需要，靜態寫入會讓一般瀏覽器多開連線）、logo 另做 96／192px 版本（原檔只有 8.6 KB）、「Sign in with LINE」按鈕白字對比不足（LINE 品牌規範限制按鈕顏色）。
