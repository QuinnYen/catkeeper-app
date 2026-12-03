# P21 改名「貓掌櫃 CatKeeper」、自訂網域與 Google OAuth 品牌驗證

日期：2026-11-30　狀態：**已完成，Google 審核已通過**（2026-12-03 確認；審核期間的「不要改隱私權政策」限制已解除）

目標：通過 Google OAuth 品牌驗證，並提高 SEO。**驗證卡在網域**：首頁與隱私權政策放在 `catsplit-app.web.app`，這是 Firebase 提供的子網域，Google 認定為第三方代管平台，無法證明網域屬於我們。同時因為已有四大功能（記帳、分帳、目標、匯率），「貓咪分帳」名稱只涵蓋其中之一，趁還沒送審一起改名。

## 已決定

- **名稱**：貓掌櫃　**英文**：CatKeeper（駝峰，不加空格）。不用考慮現有使用者。「掌櫃」是管帳的人，「貓掌」是貓爪。
- **網域**：`catkeeper.org`（Cloudflare Registrar，約 US$11.2／年）。
- 沿用現有貓咪圖示，圖示與圖片暫時不換。
- Firebase 專案 ID `catsplit-app` **無法更改**，保留；對外只用自訂網域，`catsplit-app.web.app` 與 `catsplit-app.firebaseapp.com` 繼續可用。
- 分享文字中的「分帳群組」保留（那是功能名稱，不是產品名稱）。

## 驗證團隊原信（2026-11-30，專案 `catsplit-app`）

要求回信確認三件事：

1. 把應用程式首頁與隱私權政策搬到**自己擁有的網域**。
2. 在 Cloud Console 更新首頁與隱私權政策網址。
3. 驗證網域擁有權。

信中沒有指出內容本身有問題。

## 已完成（不用重做）

- 首頁 `index.html` 的 `#root` 內有靜態內容（名稱、用途、條款與隱私權連結），不執行 JS 的爬蟲也看得到（`43692d4`）。
- SEO 基本盤：`description`、`canonical`、Open Graph、`WebApplication` 結構化資料、`robots.txt`、`sitemap.xml`（`19c3c01`）。
- 隱私權政策「Google 使用者資料」段落與 Limited Use 聲明（`320108c`）。
- 條款與隱私權的英文全文寫在中文頁下半部（`#english`），`.en.html` 已刪除。
- 刻意**不做**：把不存在的網址改成真正的 404。SPA 需要 `**` 導向 `index.html`，要做 404 得列出所有帶參數的合法路由，漏一條就會讓使用者看到 404。

## 執行順序

**原則**：先讓新舊網址同時可用，外部設定都加好新網域（**不刪舊的**），驗證沒問題後才改程式碼，最後送驗證。舊的 `web.app` 網址不要關。

### 階段 1：接網域（使用者操作，可由我帶步驟）

1. Firebase Console → Hosting → 新增自訂網域 `catkeeper.org`（再加 `www.catkeeper.org` 並導向主網域，可選）。
2. 在 Cloudflare DNS 依 Firebase 畫面新增 A 與 TXT 記錄。**代理狀態一律用「僅 DNS」（灰色雲朵）**，開橘色代理會讓 Firebase 無法簽發 SSL 憑證。
3. 等 Firebase 顯示「已連線」（SSL 簽發可能要數小時）。
4. Cloudflare 開啟網域自動續約與帳號雙重驗證。

### 階段 2：新網域加進外部設定（只新增，不刪舊的）

| 位置 | 要加什麼 |
|---|---|
| Firebase Auth → 設定 → 授權網域 | `catkeeper.org` |
| Google Cloud → OAuth 用戶端 → 已授權的 JavaScript 來源 | `https://catkeeper.org` |
| LINE Developers → LINE Login → Callback URL | `https://catkeeper.org/auth/callback` |
| LINE Developers → LIFF → 端點網址 | 改成 `https://catkeeper.org/`（LIFF 只能填一個端點，改前確認可用新網域測試；必要時另建一個測試用 LIFF） |
| Firebase App Check（reCAPTCHA v3）→ 網域清單 | `catkeeper.org`（漏了會讓所有 Firestore 請求被擋） |
| **Firebase 網頁 API 金鑰（Cloud Console → API 與服務 → 憑證，名稱類似 Browser key）→ 應用程式限制（HTTP 參照網址）** | `https://catkeeper.org/*`。**漏了會讓 `signInWithCustomToken` 回 403（`auth/requests-from-referer-...-are-blocked`），Google 與 LINE 登入都失敗**（2026-11-30 實測踩到） |
| 雲端函式 CORS（`functions/index.js` 的 `ALLOWED_ORIGINS`） | 程式碼，已新增 `https://catkeeper.org`（`2a95a4a`），要部署後才生效 |
| Storage CORS | 見階段 3 的 `storage-cors.json`（已新增網域），要用 `gsutil cors set` 套用才生效；影響收據與封面圖在新網域的顯示 |

**進度（2026-11-30）**：階段 1、階段 2（除 LIFF 端點與 Storage CORS 套用）已完成；`https://catkeeper.org` 上 Google 登入與 LINE 登入（外部瀏覽器）實測成功。接網域後 Firebase 顯示「已連結」但網站仍 Site Not Found，**重新部署一次（重跑 Actions）後才生效**。Google 登入彈窗的 `Cross-Origin-Opener-Policy ... postMessage` 警告是 Google 腳本產生的，可忽略；啟動時對 `verifyLiffToken` 的 GET 405 也是刻意的喚醒請求（`AppContext.jsx` 約 205 行），不是錯誤。

**登入流程已經用 `window.location.origin` 組 redirect URI**（`src/context/AppContext.jsx:85`、`:274`、`:311`），所以程式碼不用為了登入改網域，只要外部設定加好。

### 階段 3：程式碼改名與換網域（等使用者確認清單）

**3a. 名稱（貓咪分帳 CatSplit → 貓掌櫃 CatKeeper）**

| 檔案 | 位置 |
|---|---|
| `src/i18n/zh-TW.js` | `app.title`、`app.name`、`group.inviteText`、`login.about`、`backGuard.title`、`flex.title`、`flex.transferTitle` |
| `src/i18n/en.js` | `app.title`、`app.name`、`group.oaBanner`、`group.inviteText`、`login.about`、`backGuard.title`、`flex.title`、`flex.transferTitle` |
| `functions/sharePreview.js`、`functions/sharePreview.test.js` | 分享卡站名與標題（中英），測試斷言同步 |
| `index.html` | `<title>`、`description`、`og:*`、結構化資料、`apple-mobile-web-app-title`、靜態首頁文字 |
| `public/manifest.webmanifest` | `name`、`short_name` |
| `public/about.html`、`public/about.en.html` | 名稱與標語；**內容要補齊四大功能（目前只寫分帳與儲蓄目標）** |
| `public/terms.html`、`public/privacy.html` | 名稱（中英段落）；更新「最後更新」日期 |
| `README.md`、`docs/guides/*.md` | 名稱；歷史紀錄（`docs/superpowers/archive`）不改 |
| 註解 | `src/App.jsx:225`、`src/utils/pageTitle.js:1` |

**3b. 網域（`https://catsplit-app.web.app` → `https://catkeeper.org`）**

| 檔案 | 位置 | 動作 |
|---|---|---|
| `index.html` | 17、18、19、24、25、27 行（canonical、hreflang、og:url、og:image、結構化資料） | 全換 |
| `public/{about,about.en,terms,privacy}.html` | 第 7 行 canonical | 全換 |
| `public/sitemap.xml` | 5 個網址 | 全換 |
| `public/robots.txt` | Sitemap 行 | 換 |
| `src/utils/shareContent.js:3` | `SITE_ORIGIN` | 換（群組分享連結） |
| `functions/index.js:875` | `SITE_ORIGIN` | 換 |
| `functions/index.js:31-32` | `ALLOWED_ORIGINS` | **新增** `https://catkeeper.org`，保留 web.app 與 firebaseapp.com |
| `scripts/storage/storage-cors.json` | `origin` 陣列 | **新增**，保留舊的 |
| `functions/bind.test.js` | 測試用的來源 | 加新網域的案例，舊的保留 |

**不改**：`.firebaserc`、GitHub Actions 中的 `catsplit-app`（專案 ID）、`package.json` 的 `name`、`demo-catsplit`、`firestore-tests/`、`functions/emulator-*`。

### 階段 4：Google 驗證

1. Google Search Console 以「網域資源」（DNS TXT，在 Cloudflare 新增）驗證 `catkeeper.org`，要用 Cloud 專案擁有者或編輯者的同一個 Google 帳號；提交 `sitemap.xml`。
2. Cloud Console → OAuth 同意畫面：應用程式名稱改「貓掌櫃 CatKeeper」，首頁、隱私權政策、服務條款網址、「已授權網域」改成新網域，按「送出驗證」。
3. 回信給驗證團隊，確認三件事都完成。

### 階段 5：LINE 與其他後台名稱

LINE Login 頻道、LIFF 應用程式、官方帳號名稱與歡迎訊息（`docs/images/Line_welcome.png` 是舊歡迎圖）、Firebase 專案顯示名稱。

## 風險與注意

- **LINE 是主要登入方式**：LIFF 端點與 Callback URL 設錯，LINE 使用者會全部登不進去。階段 2 改完要先實機測，再進階段 3。
- **App Check 網域漏設**會讓整個 App 讀不到資料，要最先確認。
- 網域過期會讓 Google 登入、LINE 登入與驗證一起失效，務必開自動續約。
- [P20](2026-11-26-p20-app-packaging-backlog.md) 的 TWA 與 assetlinks 綁網域，上架前網域與名稱要先定案。

## 之後可以順手做的 SEO

- 分享預覽圖：現在用方形的 `icon-512.png`，可另外做 1200×630 的橫式封面。
- 商標與同名 App 檢查：上線前到 Google Play、App Store、Google 搜尋「CatKeeper」確認。

## 完成紀錄（2026-12-01）

- 改名「貓掌櫃 CatKeeper」與換網域 `catkeeper.org` 的程式碼已部署（`c80e9dc`），about 頁補齊四大功能，條款日期更新為 2026-11-30。
- 外部設定全部完成：Firebase Hosting 自訂網域（接完要重新部署一次才生效）、Firebase Auth 授權網域、Google OAuth JavaScript 來源、Firebase 網頁 API 金鑰 referrer、LINE Callback URL 與 LIFF 端點、App Check 網域、LINE 頻道／LIFF／官方帳號名稱。
- Google Search Console 以網域資源驗證 `catkeeper.org`；Sitemap 要填**完整網址** `https://catkeeper.org/sitemap.xml`（網域資源不接受相對路徑），提交成功。
- Storage CORS 已用 Cloud Shell 套用（`gcloud storage buckets update gs://catsplit-app.firebasestorage.app --cors-file=...`），收據與封面圖在新網域測試正常。
- 實測：Google 登入、LINE 登入（外部瀏覽器與 LINE App 內）皆正常。
- OAuth 同意畫面已更新（名稱、首頁、隱私權政策、服務條款、已授權網域）並送出驗證，同時回信給驗證團隊。

## 待辦（審核已通過）

- ~~等 Google 驗證團隊信件~~ 已通過。之後改首頁、隱私權政策**網址**或應用程式名稱仍可能觸發重新驗證，內容更新（如 P7 加註收據辨識）不受影響，但仍建議避免大幅改動 OAuth 同意畫面上列出的資訊。
- **（2026-12 已做程式碼部分：`ALLOWED_ORIGINS`、`storage-cors.json`、`bind.test.js`、`index.html` 導向；Storage CORS 重新套用與 Google／Firebase／LINE 外部設定的移除由使用者做，見 `docs/guides/operations.md`）** 審核通過後清理 `catsplit-app.web.app`（預設網址無法刪除，只清設定）：
  - `functions/index.js` 的 `ALLOWED_ORIGINS`、`scripts/storage/storage-cors.json`（再重新套用）、`functions/bind.test.js` 的舊網址案例。
  - Firebase 網頁 API 金鑰的 HTTP 參照網址、Google OAuth JavaScript 來源、Firebase Auth 授權網域、LINE Callback URL 中的舊網址。
  - **不可刪 `catsplit-app.firebaseapp.com`**：Firebase Auth 的登入網域（`VITE_FIREBASE_AUTH_DOMAIN`）用的是它。
  - 可選：在 `index.html` 加判斷，網址是舊網域時導向 `catkeeper.org`。
- 還沒換的素材：`docs/images/` 的 `catsplit-*` 截圖與橫幅、`Line_welcome.png`、1200×630 的橫式分享預覽圖（目前用方形 `icon-512.png`）。
- 上線前檢查：到 Google Play、App Store、Google 搜尋「CatKeeper」確認沒有同名 App 或商標問題。
