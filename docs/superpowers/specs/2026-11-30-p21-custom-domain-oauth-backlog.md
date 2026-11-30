# P21 自訂網域與 Google OAuth 品牌驗證

日期：2026-11-30　狀態：**擱置**（等使用者決定並購買網域；網域確定前不改程式碼）

目標：通過 Google OAuth 品牌驗證，並提高 SEO。**驗證卡在網域**：首頁與隱私權政策目前放在 `catsplit-app.web.app`，這是 Firebase 提供的子網域，Google 認定為第三方代管平台，無法證明網域屬於我們。

## 驗證團隊原信（2026-11-30，專案 `catsplit-app`）

要求回信確認三件事：

1. 把應用程式首頁與隱私權政策搬到**自己擁有的網域**。
2. 在 Cloud Console 更新首頁與隱私權政策網址。
3. 驗證網域擁有權。

信中沒有指出內容本身有問題。

## 已完成（不用重做）

- 首頁 `index.html` 的 `#root` 內有靜態內容（名稱、用途、條款與隱私權連結），不執行 JS 的爬蟲也看得到（`43692d4`）。
- SEO 基本盤：`description`、`canonical`、Open Graph、`WebApplication` 結構化資料、`robots.txt`、`sitemap.xml`（`19c3c01`）。
- 隱私權政策新增「Google 使用者資料」段落與 Limited Use 聲明，中英文各一份（`320108c`）。
- 刻意**不做**：把不存在的網址改成真正的 404。SPA 需要 `**` 導向 `index.html`，要做 404 得列出所有帶參數的合法路由，漏一條就會讓使用者看到 404，風險大於收益。

## 還沒做（需要使用者）

1. 購買網域（候選如 `catsplit.app`、`catsplit.tw`、`catsplit.com`，**尚未決定**）。
2. Firebase Console → Hosting → 新增自訂網域，依畫面在註冊商設 DNS（A、TXT）；SSL 由 Firebase 自動發放。
3. Google Search Console 以「網域資源」（DNS TXT）驗證，要用 Cloud 專案擁有者或編輯者的同一個 Google 帳號；提交 `sitemap.xml`。
4. Cloud Console → OAuth 同意畫面：首頁、隱私權政策、服務條款網址與「已授權網域」改成新網域，再按「送出驗證」。
5. 回信給驗證團隊，確認上述三件事已完成。

## 切換時要處理的外部設定

**順序原則**：先讓新舊網址同時可用，外部設定都加好新網域（**不刪舊的**），驗證沒問題後才改程式碼，最後送驗證。舊的 `web.app` 網址不要關。

- Firebase Auth →「授權網域」新增新網域，否則 Google 登入失敗。
- Google OAuth 用戶端的「已授權的 JavaScript 來源」與重新導向 URI。
- LINE Developers 的 LIFF 端點網址、LINE Login 的 Callback URL。LINE 是主要登入方式，漏改會讓 LINE 使用者全部登不進去，**必須實機測**。

## 程式碼要改的地方（網域確定後，我來做）

寫死 `https://catsplit-app.web.app` 的位置：

- `index.html`：`canonical`、`og:url`、`og:image`、`hreflang`、結構化資料。
- `public/{about,terms,privacy}{,.en}.html` 的 `canonical`、`public/sitemap.xml`、`public/robots.txt`。
- `src/utils/shareContent.js` 的 `SITE_ORIGIN`（群組分享訊息的連結）。
- `scripts/storage/storage-cors.json`：新增新網域（保留舊的），並重新套用 Storage CORS。
- 另外 [P20](2026-11-26-p20-app-packaging-backlog.md) 的 TWA 也寫了 `catsplit-app.web.app`，Digital Asset Links 綁網域，**要在上架前先換好網域，不要用舊網址上架**。

## 之後可以順手做的 SEO

- 分享預覽圖：現在用方形的 `icon-512.png`，可另外做 1200×630 的橫式封面。
- `about.html` 補上記帳本、儲蓄目標、匯率頁的功能說明（目前只寫到分帳與儲蓄目標）。
