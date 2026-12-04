# P22 強化搜尋排名（SEO）：說明與教學靜態網站（`/learn/`）

日期：2026-12-01（2026-12-02 改版）　狀態：**[~] 進行中，暫停**（2026-12-03：`/learn/` 中英文 10 頁、分享圖、結構化資料、PageSpeed 99 分都已上線；剩下見「後續待辦」）

目標：讓搜尋「旅遊分帳」「多人分帳」「室友分攤」等通用詞的人，有機會在 Google 找到貓掌櫃；同時讓現有使用者有地方查「這個功能怎麼用」。品牌詞（「貓掌櫃」「CatKeeper」）本來就容易排前面，**真正要爭取的是通用詞**；這需要內容與時間，沒有任何方法能保證名次。

## 現況（2026-12-02 盤點）

- 已有：`title`、`description`、`canonical`、Open Graph、`WebApplication` 結構化資料、`robots.txt`、`sitemap.xml`、中英文 `about` 頁與 hreflang（P21 完成）。Google Search Console 已設定完成。
- 首頁是 SPA（React + Vite），`#root` 內有靜態文字，但可被索引的**實質內容只有** `about.html`、`about.en.html`、`terms.html`、`privacy.html`。搜尋者會用的關鍵字，目前沒有任何頁面對應。
- **`about.html` 有兩個問題**（使用者指出）：
  1. **入口太少**：App 內只有登入頁底部一個小連結（`src/App.jsx:132`，登入後就看不到），另外是首頁靜態區（`index.html:48`）與 README。一般使用者幾乎找不到。
  2. **內容太像 AI 寫的**：標語「一次搞定」、泛泛的功能條列，沒有實際操作與畫面，既不像說明書也不像教學。
- Firebase Hosting 會先提供 `public/` 內存在的檔案，再套用 `**` → `index.html` 的 rewrite，所以新增靜態 HTML 到 `public/` **不需要改 `firebase.json`**。
- 使用者已跑過 PageSpeed Insights，但**結果尚未提供**（見最後「回傳 PageSpeed 結果」）。

## 已決定

- **做成一個說明＋教學的靜態網站**，放 `public/learn/`，取代現有的 `about.html` 當作對外的產品介紹與說明。純 HTML + 一份共用 CSS，**不進 React、不增加 JS**。
- 資料夾叫 `learn`（不叫 `guides`），避免與開發文件 `docs/guides/` 混淆。
- 兩類內容分開寫，各有用途：

  | | 功能說明（`/learn/features/`） | 情境教學（`/learn/` 下的主題頁） |
  |---|---|---|
  | 讀者 | 已經在用、或知道要找什麼的人 | 還不認識貓掌櫃、正在搜尋問題的人 |
  | 寫法 | 這個功能在哪、怎麼操作、有什麼限制 | 從一個真實情境開始，一步步做到結果 |
  | 搜尋價值 | 品牌詞、功能名稱 | 通用詞（旅遊分帳、室友分攤…） |

- 每頁鎖定**一組**關鍵字，不要一頁塞多個主題。
- 外部連結與品牌曝光（Product Hunt、PTT、Dcard、Threads 等）**之後再說**，不在本 spec 範圍。

## 網站結構（暫定）

```
/learn/                         總覽（首頁）：用途一句話 + 兩大入口（功能說明、情境教學）+ 開始使用
/learn/travel-split.html        旅遊分帳怎麼算
/learn/roommate-split.html      室友分攤房租水電
/learn/multi-currency.html      多幣別旅遊記帳與匯率
/learn/min-transfers.html       最少轉帳次數：分帳怎麼結算
/learn/features/ledger.html     個人記帳
/learn/features/group.html      多人分帳群組
/learn/features/savings.html    儲蓄目標
/learn/features/fx.html         匯率計算機
/learn/faq.html                 常見問題（登入、訪客、資料在哪、收費）
/learn/en/…                     英文版（是否做見「開工前要確認」）
```

共用：頁首（logo、功能說明、教學、常見問題、開始使用）、頁尾（條款、隱私權、語言切換）、麵包屑。

## 內容寫法（避免 AI 味）

- **從真實操作寫起**：每頁要有實際截圖（`docs/images/readme/*.webp` 或重新截圖，確認無個人資料），並說明按哪裡、看到什麼。
- **用具體例子與數字**：「3 人去沖繩，A 先刷了 24,000 日圓機票…」，結果頁面上的金額要和 App 實際算出來的一致（開工時用 App 實測再寫）。
- **寫限制與取捨**：例如「本服務不處理金流，款項要自己轉」「沒有逐項分帳（P7 尚未做）」。誠實比全是優點更有說服力，也更不像廣告。
- **禁用空話**：不寫「一次搞定」「輕鬆管理」「強大功能」「全方位」這類沒有資訊的詞；標題直接說這頁能解決什麼。
- **不寫沒做的功能**；功能改版時要回頭檢查頁面（上線後在 `docs/specs/README.md` 的「每項完成時都要做」補一條）。
- 內文 800 字以上的教學頁才有排名機會；功能說明頁可較短，但要有截圖與步驟。

## 每頁都要有

1. 唯一的 `<title>`（約 30 字內）與 `description`（約 70–100 字），內含主要關鍵字。
2. 單一 `<h1>`，其下用 `<h2>` 分段。
3. 「開始使用」連回 `/`，頁尾與內文有相關頁的內部連結。
4. `canonical`、Open Graph、`BreadcrumbList` 結構化資料；有問答段落的頁面加 `FAQPage`（內容必須與頁面可見文字一致）。
5. 圖片加有意義的 `alt` 與 `width`／`height`（避免版面位移），非首屏圖片 `loading="lazy"`。

## 入口（讓人找得到）

- App 內加「使用說明」入口：設定頁（或側邊／頁尾）連到 `/learn/`；登入頁底部原本的 `login.about` 連結改指 `/learn/`（`src/App.jsx:132`，需動 `src/i18n/zh-TW.js`、`src/i18n/en.js` 的文案）。**`components/UserHeader.jsx` 不要動**（使用者已明確要求）。
- `index.html` 靜態區（目前 `index.html:48-51`）改連 `/learn/`。
- `README.md` 的「功能介紹」連結改指 `/learn/`。

## 舊網址處理（`about.html`）

**已完成（2026-12-02）**：OAuth 品牌驗證登記的首頁是 `https://catkeeper.org/`，與 `about.html` 無關，所以直接刪除 `public/about.html`、`public/about.en.html`，並在 `firebase.json` 加 301 永久轉址（`/about.html`、`/about.en.html` → `/learn/`）。`sitemap.xml`、`index.html`（移除 hreflang、靜態區連結改指 `/learn/`）、`README.md` 與登入頁連結（`src/App.jsx`，文案改為「使用說明」）已同步更新。

## 整體改動清單

| 位置 | 做什麼 |
|---|---|
| `public/learn/**` | 新增網站（總覽、功能說明、情境教學、FAQ） |
| `public/learn/learn.css` | 共用樣式（沿用品牌色 `#FF6B1A`、`#fff8f4`，手機優先） |
| `public/learn/img/` | 截圖與 `.webp`（先壓縮，單張盡量 100 KB 以下） |
| `public/sitemap.xml` | 加入所有新頁，移除舊 about 網址 |
| `firebase.json` | `/about.html`、`/about.en.html` 的 301 轉址（已完成） |
| `src/App.jsx`、`src/i18n/*.js` | 登入頁與設定頁的說明入口 |
| `index.html`、`README.md` | 連結改指 `/learn/` |
| `public/og-image.png` | 1200×630 分享圖；`twitter:card` 改 `summary_large_image` |
| 結構化資料 | 首頁 `WebApplication` 補 `screenshot`、`featureList`；加 `Organization`（名稱、網址、logo） |
| `terms.html`、`privacy.html` | 內容不動，**也不加 `noindex`**（Google OAuth 驗證要求可被存取）；頁尾補 `/learn/` 連結 |

## 效能（已於 2026-12-03 處理，細節見「進度」）

有數據才做：

- LCP：首頁封面圖／字型載入、`boot.css` 是否擋住渲染。
- 圖片：改 WebP、加尺寸、非首屏圖片 `loading="lazy"`。
- 未使用的 JS：路由層級程式碼分割（`React.lazy`）、第三方腳本延後載入。
- 快取標頭：`public/` 靜態資源（圖片、CSS）的長快取。

## 進度（2026-12-02）

**已上線**：`public/learn/` 共 10 頁，網址不帶 `.html`（資料夾加 `index.html`，例如 `/learn/faq/`），樣式為方案 B「櫃檯」，系統字型。總覽、情境教學 4 篇（旅遊分帳、室友分攤、多幣別、最少轉帳）、功能說明 4 篇（多人分帳、個人記帳、儲蓄目標、匯率計算機）、常見問題。App 內入口（頭像選單、登入頁底部）已完成。`about.html` 已刪除並 301 轉址。截圖從 `docs/images/readme/` 轉出，去掉頂端的測試帳號列，放在 `public/learn/img/`。

**2026-12-02 補上**：分享圖 `public/og-image.png`（1200×630，`og:image` 與 `twitter:card=summary_large_image` 已套用到首頁與所有 `/learn/` 頁）；首頁結構化資料改成 `@graph`（`Organization`、`WebSite`、`WebApplication` 含 `screenshot` 與 `featureList`）；教學與說明頁加 `Article`，各頁都有 `BreadcrumbList`，常見問題有 `FAQPage`。

**2026-12-02 操作截圖**：用 Firebase 模擬器（auth、firestore）搭配 `vite` 開發模式，以示範資料（沖繩五天、京都五日遊）操作真實畫面後截圖，放在 `public/learn/img/`（`travel-*.webp`、`kyoto-list.webp`），旅遊分帳教學的四個步驟與多幣別教學已使用；截圖用的暫時改名（登入者顯示為「小安」）沒有進版本控制。做法：`npx firebase-tools@13 emulators:start --only auth,firestore --project demo-catsplit`，另開 `VITE_FIREBASE_PROJECT_ID=demo-catsplit npx vite`，Playwright 以手機寬度（390×844、2 倍）操作。

**2026-12-03 其餘頁面的操作截圖**：同樣的模擬器流程，補上室友分攤（建立群組、依份數分房租、結算頁）、最少轉帳（四人結算頁）、個人記帳（記帳面板算式、預算、固定收支）、儲蓄目標（新增目標、記錄存款、目標頁）、匯率計算機（新增旅程、捷徑設定）與多人分帳群組（依份數）。對照真實畫面修正了文字：分帳方式在畫面上叫「均分、部分人、依份數、依比例、自訂金額」，匯率捷徑預設只顯示刷卡與免稅。匯率計算機的換算結果畫面沿用 README 的截圖，因為模擬器環境連不到匯率服務。

**2026-12-03 PageSpeed 與英文版**：
- `/learn/` 手機版 PageSpeed 99 分；修掉 CSS 擋繪製（改內嵌）、頂端 logo 過大、選單鈕 `role` 錯誤，並加上 `learn.js`／圖片的快取標頭與 `public/llms.txt`。`ai-catalog.json` 是給提供 MCP／A2A 的網站用的草案規格，我們沒有可列的資源，刻意不做。首頁（登入頁）手機版 71 分，成因是啟動時要載入 firebase、LIFF 並等 `liff.init`，屬於主功能的載入流程，不在 SEO 範圍內處理。
- 英文版 `/learn/en/`（10 頁）上線。生成器搬進 repo：`scripts/learn/`（版型 `build.mjs`、語言檔 `langs/<code>.mjs`、語言清單 `langs/index.mjs`，用法見該資料夾的 `README.md`）。中文網址不變，每頁互相加 hreflang，sitemap 附語言對照；目錄最下方有「中文／ENG／JP」切換，JP 先灰色「即將推出」。預設語言首頁第一次進來時依瀏覽器語言導向（手動切換後記住；爬蟲與 PageSpeed 不導）。App 內的說明連結依介面語言進對應版本（`src/utils/learnUrl.js`）。截圖共用中文介面的同一批圖，英文頁有一行說明。
- 英文版刻意不寫「最少轉帳次數」：該說法在 P23 決定前不擴散到新語言，改寫成「少量轉帳，不會超過牽涉人數減 1」。

**尚未做**：日文版（語言清單已預留）。首頁 PageSpeed 已於 2026-12-04 處理，見下方「後續待辦」第 5 項。

## 建議順序

1. 先做 `/learn/` 骨架（共用 CSS、頁首頁尾、總覽）與**一頁**情境教學（旅遊分帳），確認風格再繼續。
2. 補其餘 3 頁情境教學，更新 `sitemap.xml`，到 Search Console 要求建立索引。
3. 做 4 頁功能說明與 FAQ。
4. 加 App 內入口、改 `index.html`／README 連結。
5. `about` 轉址（已完成）。
6. 依 PageSpeed 結果做效能調整。

## 驗收

1. `npm run lint`、`npm test`、`npm run build` 通過；建置後 `dist/learn/` 有所有頁面，轉址正常（`curl -I` 看到 301）。
2. 每頁用 [Rich Results Test](https://search.google.com/test/rich-results) 檢查結構化資料沒有錯誤。
3. 手機版 PageSpeed Insights：新頁 Performance、Accessibility、SEO 都在 90 以上。
4. 在 Search Console「網址檢查」對每個新頁按「要求建立索引」，並重新提交 sitemap。
5. 上線 2–4 週後，到 Search Console「成效」看這些頁的曝光、點擊、平均排名，依實際搜尋詞調整標題與內容。
6. 更新本檔狀態、`README.md` 功能清單（如有）與 `docs/` 相關文件。

## 刻意不做 / 風險

- **不買連結、不做關鍵字堆砌、不複製別人的文章**：Google 會懲罰，反而被降權。
- **不把網站做成 React 路由**：爬蟲要等 JS 執行才看得到內容，且會拖慢載入。
- **不直接刪 `about.html`**：用 301 轉址，並等 OAuth 審核結果。
- SEO 見效慢：新頁通常要數週才收錄、數月才有穩定名次。短期內看到沒有名次是正常的。

## 回傳 PageSpeed 結果給 Claude（使用者操作）

任選一種，由簡單到完整：

1. **貼數字與清單**（最簡單）：在報告頁面抄下四個分數（Performance、Accessibility、Best Practices、SEO），以及「Diagnostics／Opportunities」裡列出的項目名稱與建議節省的時間，貼進對話。
2. **截圖**：報告頁整頁或「Opportunities」區塊截圖，直接拖進對話。
3. **JSON（最完整）**：用瀏覽器開 `https://pagespeedonline.googleapis.com/pagespeedonline/v5/runPagespeed?url=https://catkeeper.org/&strategy=mobile&category=performance&category=seo&category=accessibility`，把結果存成檔案或貼上關鍵欄位（`lighthouseResult.categories` 與 `lighthouseResult.audits` 中分數低於 0.9 的項目）。
4. 請標明是 **手機版還是桌機版**，以及測的網址。

## 開工前要確認

- [x] 網站結構：照上面做完（4 篇情境教學 + 4 篇功能說明 + FAQ，中英文各 10 頁）。
- [x] 語氣：口語親切，不寫限制與「做不到」。
- [x] 英文版（`/learn/en/`）：2026-12-03 完成。
- [x] 截圖：用 Firebase 模擬器搭配示範資料重新截（20 張，放 `public/learn/img/`）。
- [x] 分享圖：`public/og-image.png` 已做並套用。
- [x] OAuth 品牌驗證首頁網址：`https://catkeeper.org/`；`about` 已刪並 301 轉 `/learn/`。
- [x] PageSpeed 結果：`/learn/` 手機版 99；首頁 71（主功能載入流程，不在本案處理）。

## 後續待辦（2026-12-03 暫停時）

**使用者操作（部署後）**
- [ ] Search Console：重新提交 sitemap（已含英文頁與語言對照）；對新網址逐頁「要求建立索引」，優先 `/learn/`、`/learn/en/`、兩種語言的旅遊分帳頁。
- [ ] 「網址檢查」看 `/learn/` 的渲染畫面，確認 Google 看到的是中文頁（沒被自動導向英文版）。
- [ ] Rich Results Test 驗證中英文 FAQ 與麵包屑。
- [ ] 重跑 `/learn/` 手機版 PageSpeed，確認維持 99。
- [ ] 確認 Google OAuth 品牌驗證資料裡沒有舊的 `about` 網址。
- [ ] 在 LINE 內建瀏覽器確認頭像選單「How to use／使用說明」另開分頁正常。

**上線 2–4 週後**
- [ ] Search Console「成效」看各頁曝光、點擊、實際搜尋詞，依詞調整標題與內文。

**可再做（依價值排序）**
1. 新增情境教學頁（每頁對應一種搜尋意圖）：聚餐 AA、情侶／夫妻共同開銷、代墊款、團購分攤、日本旅遊刷卡匯率。
2. 日文版：`scripts/learn/langs/index.mjs` 已預留 `ja`（`soon`），複製 `langs/en.mjs` 翻譯並加 `src/utils/learnUrl.js` 對應（步驟見 `scripts/learn/README.md`）。
3. 外部連結與品牌曝光（LINE 官方帳號、社群、旅遊與記帳討論版的自然分享；不買連結）。
4. P23（結算最少轉帳）已完成（2026-12-04）：算法改成 16 人以內保證最少，中英文 `min-transfers` 頁已更新。英文版其他頁面仍用保守說法「少量轉帳」，要不要改回「最少轉帳次數」再決定。
5. 首頁（登入頁）效能（2026-12-04 處理；手機版 PageSpeed 63 分，LCP 9.7 秒，LCP 元素是登入頁的說明文字）：
   - [x] App Check（reCAPTCHA Enterprise，約 357 KiB、執行近 1 秒）改成第一次掃收據時才初始化（`src/config/firebase.js` 的 `getAppCheckToken`）。
   - [x] Firebase Auth 改用 `initializeAuth`（持久化順序同 `getAuth` 預設），不再啟動就載入 `auth/iframe.js`（約 93 KiB，關鍵路徑超過 2 秒）。專案沒有 `signInWithPopup`／`Redirect`，用不到它。若日後要用，要補回 `popupRedirectResolver`，並把 `https://<authDomain>/` 加進 CSP 的 `frame-src`（P24 切強制前要注意）。
   - [x] 一般外部瀏覽器第一次來（`canShowLoginBeforeLiff`：不是 LINE UA、沒有快取使用者、網址沒帶 LIFF 授權參數）不等 `liff.init` 就顯示登入頁，`liff.init` 在背景照跑。LINE 內建瀏覽器與有快取的回訪者維持原流程。實測（LINE 回應人為延遲 3 秒）登入按鈕出現時間 5.6 秒 → 2.6 秒。
   - [x] 回訪者（2026-12-04）：外部瀏覽器有快取使用者時直接還原（`canRestoreBeforeLiff`），不等 `liff.init`；Google 帳號有本機暱稱快取就不再停在載入畫面等雲端暱稱（`isWaitingForNickname`）。實測（LINE、Firestore 人為延遲 3 秒）載入畫面消失時間：LINE 帳號 3.3 → 0.2 秒、Google 帳號 6.2 → 0.2 秒；LINE 內建瀏覽器維持原流程。啟動流程的規則寫在 `docs/guides/identity-and-guests.md`。
   - [ ] `index.html` 對 `api.line.me`、`liffsdk.line-scdn.net` 加 `preconnect`（只對 LINE 內建瀏覽器有意義）。
   - [ ] `cat-logo.webp` 是 320×320、畫面只用 96px，做 96／192px 版本；webp 的快取只有 1 小時，`firebase.json` 沒涵蓋。
   - [ ] 登入頁加 `<main>`；「Sign in with LINE」白字配 LINE 綠底對比不足（LINE 品牌規範限制按鈕色，暫不動）。
   - 本機量測：沙箱連不到 LINE 與 Google，Lighthouse 的數字只反映載入大小與執行（81~86 → 88~92），真實分數要在正式環境重跑 PageSpeed。

**刻意不做**：`ai-catalog.json`（給提供 MCP／A2A 的網站用的草案規格，我們沒有可列的資源）。
