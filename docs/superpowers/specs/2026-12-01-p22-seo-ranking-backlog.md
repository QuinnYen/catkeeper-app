# P22 強化搜尋排名（SEO）：靜態教學頁與效能

日期：2026-12-01　狀態：**[ ] 未開始**（只有規劃，尚未動手；由使用者控制進度）

目標：讓搜尋「旅遊分帳」「多人分帳」「室友分攤」等通用詞的人，有機會在 Google 找到貓掌櫃。品牌詞（「貓掌櫃」「CatKeeper」）本來就容易排前面，**真正要爭取的是通用詞**；這需要內容與時間，沒有任何方法能保證名次。

## 現況（2026-12-01 盤點）

- 已有：`title`、`description`、`canonical`、Open Graph、`WebApplication` 結構化資料、`robots.txt`、`sitemap.xml`、中英文 `about` 頁與 hreflang（P21 完成）。
- Google Search Console 已設定完成（使用者確認）。
- 首頁是 SPA（React + Vite），`#root` 內有靜態文字，但可被索引的**實質內容只有** `about.html`、`about.en.html`、`terms.html`、`privacy.html`。搜尋者會用的關鍵字，目前沒有任何頁面對應。
- Firebase Hosting 會先提供 `public/` 內存在的檔案，再套用 `**` → `index.html` 的 rewrite，所以新增靜態 HTML 到 `public/` **不需要改 `firebase.json`**（除非要設快取標頭）。
- 使用者已跑過 PageSpeed Insights，但**結果尚未提供**（見最後「回傳 PageSpeed 結果」）。

## 已決定

- 先做**靜態教學頁**，放 `public/guides/`，純 HTML + 內嵌 CSS（沿用 `about.html` 的樣式與 header／footer），不進 React，不增加 JS。
- 每頁鎖定**一組**關鍵字，不要一頁塞多個主題。
- 外部連結與品牌曝光（Product Hunt、PTT、Dcard、Threads 等）**之後再說**，不在本 spec 範圍。

## 第一批頁面（暫定，開工前再確認題目）

| 檔名 | 主要關鍵字 | 內容重點 |
|---|---|---|
| `guides/travel-split.html` | 旅遊分帳、旅行分帳 App | 出國多人花費怎麼記、誰先墊款、最後怎麼結算 |
| `guides/roommate-split.html` | 室友分攤、合租記帳 | 房租水電網路怎麼分、固定支出怎麼記 |
| `guides/multi-currency.html` | 多幣別記帳、旅遊匯率換算 | 外幣支出、匯率計算機、實付（含手續費）怎麼處理 |
| `guides/min-transfers.html` | 最少轉帳次數、分帳怎麼算 | 結算建議的原理，用小例子說明 |

每頁都要有：

1. 唯一的 `<title>`（約 30 字內）與 `description`（約 70–100 字），內含主要關鍵字。
2. 單一 `<h1>`，其下用 `<h2>` 分段；內文 800 字以上，寫給人看，**不堆砌關鍵字**。
3. 真實的例子與數字（例如「3 人旅遊，A 墊了 3000」），用的是 App 實際做得到的功能；**不寫沒做的功能**。
4. 「開始使用」按鈕連回 `/`，並在頁尾連到其他教學頁與 `about.html`（內部連結）。
5. `canonical`、Open Graph、`BreadcrumbList` 結構化資料；有問答段落的頁面加 `FAQPage`（內容必須與頁面可見文字一致）。
6. 截圖用 `docs/images/readme/*.webp` 或另外轉出的圖，加上有意義的 `alt` 與 `width`／`height`（避免版面位移）。

## 整體改動清單

| 位置 | 做什麼 |
|---|---|
| `public/guides/*.html` | 新增教學頁（第一批 4 頁） |
| `public/guides/index.html` | 教學總覽頁，列出所有教學並互相連結 |
| `public/sitemap.xml` | 加入所有新頁；可補 `lastmod` |
| `public/about.html`、`about.en.html`、`index.html` 靜態區 | 加「使用教學」連結，讓新頁有內部連結進入 |
| `public/*.html` 共用頁尾 | 加入教學頁連結 |
| `index.html` 與 `about.html` 的 `og:image`、`twitter:card` | 做一張 1200×630 的分享圖（`public/og-image.png`），`twitter:card` 改 `summary_large_image` |
| 結構化資料 | 首頁的 `WebApplication` 可補 `screenshot`、`featureList`；加 `Organization`（名稱、網址、logo） |
| `terms.html`、`privacy.html` | 不動內容；可考慮加 `noindex`？**不加**，Google OAuth 驗證要求它們可被存取 |

## 效能（等 PageSpeed 結果再決定）

可能的項目，**有數據才做**：

- LCP：首頁封面圖／字型載入、`boot.css` 是否擋住渲染。
- 圖片：改 WebP、加尺寸、非首屏圖片 `loading="lazy"`。
- 未使用的 JS：路由層級的程式碼分割（`React.lazy`）、第三方腳本延後載入。
- 快取標頭：`public/` 靜態資源（圖片、字型）的長快取。

## 驗收

1. `npm run lint`、`npm test`、`npm run build` 通過；建置後 `dist/guides/` 有所有頁面。
2. 每頁用 [Rich Results Test](https://search.google.com/test/rich-results) 檢查結構化資料沒有錯誤。
3. 手機版 PageSpeed Insights：新頁 Performance、Accessibility、SEO 都在 90 以上。
4. 在 Search Console「網址檢查」對每個新頁按「要求建立索引」，並重新提交 sitemap。
5. 上線 2–4 週後，到 Search Console「成效」看這些頁的曝光、點擊、平均排名，依實際搜尋詞調整標題與內容。
6. 更新本檔狀態、`README.md` 功能清單（如有）與 `docs/` 相關文件。

## 刻意不做 / 風險

- **不買連結、不做關鍵字堆砌、不複製別人的文章**：Google 會懲罰，反而被降權。
- **不把教學頁做成 React 路由**：爬蟲要等 JS 執行才看得到內容，且會拖慢載入。
- 內容寫的功能必須和 App 實際行為一致；功能改版時要回頭檢查教學頁。
- SEO 見效慢：新頁通常要數週才收錄、數月才有穩定名次。短期內看到沒有名次是正常的。

## 回傳 PageSpeed 結果給 Claude（使用者操作）

任選一種，由簡單到完整：

1. **貼數字與清單**（最簡單）：在報告頁面抄下四個分數（Performance、Accessibility、Best Practices、SEO），以及「Diagnostics／Opportunities」裡列出的項目名稱與建議節省的時間，貼進對話。
2. **截圖**：報告頁整頁或「Opportunities」區塊截圖，直接拖進對話。
3. **JSON（最完整）**：用瀏覽器開 `https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?url=https://catkeeper.org/&strategy=mobile&category=performance&category=seo&category=accessibility`，把結果存成檔案或貼上關鍵欄位（`lighthouseResult.categories` 與 `lighthouseResult.audits` 中分數低於 0.9 的項目）。
4. 請標明是 **手機版還是桌機版**，以及測的網址（首頁或 `about.html`）。

## 開工前要確認

- [ ] 第一批 4 個題目是否照上表，或要換／增減。
- [ ] 教學頁的語氣（口語親切，或較正式）。
- [ ] 是否同時做英文版（`guides/en/`），或先只做繁中。
- [ ] 分享圖要自己設計，或由我用現有貓咪圖示與截圖組一張。
- [ ] PageSpeed 結果（決定效能項目要不要排進來）。
