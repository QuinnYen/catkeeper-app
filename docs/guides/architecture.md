# 專案結構

```
src/
├── main.jsx                 # 入口；把 liff.state 換回真正路徑，包上 AppProvider
├── App.jsx                  # 路由（多數頁面 lazy）、登入畫面、訪客自動切換群組
├── config/                  # firebase、liff、google（OAuth 用戶端 ID）、貨幣與匯率（currencies.js，見 currency.md）、記帳表單常數、群組圖示、收款方式清單與銀行代碼表
├── context/AppContext.jsx   # 全域 user 狀態、LINE / 訪客登入、認領、訪客名字記錄
├── theme/                   # 暗黑模式：ThemeProvider、useTheme、主題判斷（theme.js）
├── hooks/                   # 匯率（useExchangeRate）、Storage 圖片（以登入身分下載）、我的群組（useMyGroups）
├── utils/                   # 登入工作階段判斷（authSession.js）、綁定與合併的 API 呼叫（identityApi.js）與確認頁顯示邏輯（mergeUi.js）、分帳計算、結算建議（settleSuggestions.js）、轉帳金額換算（transferAmounts.js）、頁面標題對照（pageTitle.js）、群組彙總重算、預算狀態（budget.js）、刪除我的資料、Storage 清理、封面裁切
├── components/              # Avatar、GroupTabBar（群組內頁導覽：群組［回分帳根頁］／帳目／新增／結算／匯率）、SplitTabBar（分帳區：分帳［根頁 /split］／收款／建立／付款／匯率；收款、付款頁的中間凸起鈕改為「建立收款」「建立付款」；首頁在各頁右上角的 HomeButton）、OfficialAccountButton（頂部列右側的 LINE 官方帳號圓鈕，目前只在群組頁用）、UserHeader（一級頁面頂部的使用者列：頭像、招呼語、姓名，點頭像展開帳號選單；選單要放在 `.cs-header` 外面，否則被鋸齒 mask 裁掉）、TabBar（建立群組與設定頁，只有首頁）、FeatureTabBar（目標、匯率：首頁／動作鈕）、ExpenseForm、CurrencySelect（選貨幣）、GuestJoin（訪客入口）、GoogleSignInButton（Google 登入按鈕）、LoginMethodsCard（設定頁登入方式）、BankPicker、PaymentMethodModal…
└── pages/                   # Home、Group、AddExpense、Settle、Transfer、EditGroup、PaymentMethods、NicknameSetup（Google 帳號首次設定暱稱）、Merge（帳號合併確認）、Link（外部瀏覽器兌換連結碼登入）…
functions/index.js           # lineLogin、verifyLiffToken、authExchange、listIdentities、bindIdentity、executeMerge、unbindIdentity、createLinkCode、redeemLinkCode、guestLogin、claimMember、detachMember、exportCsv、sharePage
functions/identity.js        # 身分對照純函式（identities 的 key、內部 uid、LINE／Google 查表決策、Google 登入換發流程），測試在 identity.test.js
functions/merge.js           # 帳號合併純函式（保留哪個 uid、群組分類、轉帳自付、個人資料衝突與解決方案），測試在 merge.test.js
functions/memberOps.js       # 成員搬移與合併的 Firestore 操作（migrateMember、反查群組、個人資料搬移、合併預覽），db 由呼叫端傳入；整合測試在 functions/emulator-tests/
functions/bind.js            # 綁定與合併的純函式（請求解析、綁定決策、解除綁定規劃、合併紀錄與狀態），測試在 bind.test.js
functions/mergeFlow.js       # 綁定、預覽、備份、分階段執行合併、解除綁定、清除過期紀錄（Firestore 操作，db 由呼叫端傳入）
functions/driveBackup.js    # 雲端備份：Google 授權碼換 refresh token、寫入使用者 Drive 隱藏資料夾（appDataFolder）的設定檔與帳目 CSV、每日與每週排程的邏輯（fetch 與 Firestore 由呼叫端注入），測試在 driveBackup.test.js
functions/linkCode.js、linkFlow.js  # LINE 內帶著登入狀態到外部瀏覽器的一次性連結碼（純函式與 Firestore 流程），測試在 linkCode.test.js 與 emulator-tests/linkFlow.mjs
functions/emulator-e2e/      # 從 HTTP 端點走完整身分流程的端到端測試（npm run test:e2e，需要含 functions 的模擬器）
functions/scripts/           # 維運腳本（群組彙總檢查、合併備份清除）與本機模擬器用的 LINE、Google 驗證攔截檔（見 operations.md）
firestore.rules              # Firestore 存取規則
firestore-tests/             # rules 測試（npm run test:rules，需模擬器）
storage.rules                # Storage 存取規則
scripts/storage/            # bucket CORS 與生命週期設定（需手動套用，見 operations.md）
```

## 技術棧

- **Frontend** — React 19 + Vite + Tailwind CSS
- **Database / Storage** — Firebase Firestore、Firebase Storage
- **Auth** — LINE LIFF SDK / LINE Login、Google（Google Identity Services），由 Cloud Functions 驗證後換發 Firebase custom token（見[身分與訪客](identity-and-guests.md)）
- **Backend** — Firebase Cloud Functions（`asia-east1`）
- **Hosting** — Firebase Hosting

## 導覽與預設開啟頁面

- 入口頁 `/home`（`PortalPage`）有四張收據票券：記帳 `/ledger`、分帳 `/split`、目標 `/savings`、匯率 `/fx`，沒有底部列。票券樣式在 `src/index.css` 的 `.cs-ticket*`：手機、平板單欄橫式（平板限寬 560 置中），寬度 ≥1024 改 2×2 直式。右上角放應用程式圖示（`/icon-192.png`），底部放使用條款與隱私權政策連結（Google OAuth 品牌驗證需要）。各功能有自己的底部列，「首頁」一律回 `/home`。入口、分帳列表、目標、匯率頂部是 `UserHeader`（頭像 38px＋招呼語＋姓名，點頭像開帳號選單：設定、官方帳號、登出）；記帳主頁也用它，右邊放帳本切換與圖表兩顆圓鈕。群組內頁、帳戶、圖表、設定頁維持自己的標題列（沒有帳號選單，要回首頁）。
- 全站網址集中在 `src/routes.js`：跳轉一律用 `ROUTES`（常數或組網址的函式，例如 `ROUTES.group(id)`），路由表用 `ROUTE_PATTERNS`；不要在程式裡手寫 `'/home'`、`` `/group/${id}` `` 這類字串。新增路由要同步 `firebase.json` 的 no-cache 規則（測試會檢查）。
- `/` 只是轉到 `/home` 的入口（`<Navigate replace>`），分帳列表是 `/split`。
- 「預設開啟頁面」預設是入口頁 `/home`；自訂功能暫時關閉（`START_PAGE_ENABLED = false`，設定頁不顯示、開 App 一律到入口頁），要恢復改成 `true`。偏好存在這台裝置的 localStorage（`cs-start-page`，`src/utils/startPage.js`）。
- 返回鍵模型：入口與五個功能根頁（`/home`、`/split`、`/ledger`、`/savings`、`/fx`）是同一層，記錄最底層永遠是目前的功能根頁。切換根頁一律用 `useGoRoot`（`src/hooks/useGoRoot.js`）：記錄裡有往回的記錄就先退回起點再 `replace`，記錄只剩一筆；子頁從根頁用一般跳頁疊上去，返回自然回根頁。返回鍵由 `BackGuard`（`src/components/BackGuard.jsx`，規則表 `src/utils/backRules.js`）處理，靠在記錄最上面墊一筆守門記錄（idx 多 1，讓 `useGoRoot` 退得準）：LINE 內建瀏覽器的子頁返回導向上一層，根頁跳「離開本程式」，選離開呼叫 `liff.closeWindow`；PWA（standalone，不含 iOS）只在根頁守門，網頁無法主動關閉 PWA，所以用「再按一次返回即可離開」：第一次返回只跳提示並暫時拿掉守門記錄，2 秒內再按一次由系統原生離開，逾時再墊回去；一般瀏覽器不處理。新增路由要同步 `firebase.json` 的 no-cache 規則。
- 導向規則：`main.jsx` 在 React 與登入啟動**之前**呼叫 `launchRedirect`（`src/utils/startPage.js`），這個分頁／webview 第一次載入且網址是 `/` 時，用 `history.replaceState` 先把網址換成偏好頁，所以第一個畫面就是目標頁。用 sessionStorage（`cs-launched`）記下，同分頁重新整理或之後點回 `/` 不會再導向；從群組連結等其他網址進來不導向（但一樣記下已開過），網址帶 `liff.` 參數時略過。那時還不知道是不是訪客，訪客到 `/ledger`、`/savings` 會被路由規則導回 `/`。**不要把這個導向放回 React 元件**：用 `<Navigate>` 會在每次換頁時重新觸發，把人拉回預設頁（曾發生過）。

## 新版本提示

- 單頁應用只在第一次載入時抓程式碼，已安裝的 PWA 或一直開著的分頁會停在舊版，所以 `App.jsx` 掛了 `UpdateBanner`（`src/components/UpdateBanner.jsx`，邏輯在 `src/utils/versionCheck.js`）。
- 做法：背景以 `cache: 'no-store'` 請求 `/`，比對 HTML 裡入口 JS（`/assets/index-雜湊.js`）和目前載入的是否相同；不同就在畫面下方顯示「有新版本可以使用　立即更新／稍後」。App 回到前景時（距上次檢查至少 5 分鐘）與前景每 30 分鐘檢查一次。
- 不自動重新載入（可能正在填資料），按「立即更新」才 `location.reload()`；「稍後」只收起這一版，更新的版本出現時會再提示。檢查失敗（離線等）一律靜默。開發模式沒有雜湊檔名，不檢查。
- 這個機制依賴 `/` 不被快取（`firebase.json` 的標頭，見[維運](operations.md)的「快取標頭」），否則請求拿到的也是舊 HTML。

## 網頁版版型

全站是 inline style，桌機置中的規則集中在 `src/index.css` 的單一 `@media (min-width: 481px)`，手機（≤480）不命中，版面完全不變。

- 頁面頂部與主體分別加 `cs-header`、`cs-body`、`cs-tabbar` class；規則用 `!important` 蓋過 inline style。
- header 與背景撐滿視窗；內容（`cs-body`）最寬 720 置中、單欄；TabBar 白底撐滿，按鈕群組置中 480。
- 數字要同步的地方：720（`.cs-header`、`.cs-body`；`UserHeader` 的帳號選單取頭像按鈕的實際座標，不寫死）、480（`.cs-tabbar`、`CalculatorSheet`、`InviteModal`、`GroupPage` 詳情面板）。
- 不要在 `#root` 或 `.cs-body` 加 `overflow`、`transform`、`contain`、`filter`，會破壞 `fixed` 的底部導覽列與浮層。
- 新頁面照既有頁面加上 `cs-header`／`cs-body` 即可。

## 加到主畫面（PWA）

網站可以加到手機主畫面，從桌面圖示開啟是全螢幕（沒有網址列）：

- `public/manifest.webmanifest`：名稱、`display: standalone`、起始網址 `/`、主題色（App 標題列的深藍 `#1b2a41`）、圖示。`index.html` 以 `<link rel="manifest">` 引用，另有 `theme-color`（淺色與深色各一）與 iOS 的 `apple-mobile-web-app-capable`。
- 圖示：`public/icon-192.png`、`icon-512.png`（一般用）、`icon-maskable-512.png`（Android 會裁成圓形等形狀，貓咪縮小到安全範圍內）。都由 `docs/images/catsplit-logo-w.png`（600×600）產生，白底；iOS 用原有的 `apple-touch-icon.png`。
- `public/sw.js`：**最小的 Service Worker**，只為了讓瀏覽器認定可安裝，不快取、不攔截任何請求，所以不會有「更新後還看到舊版」的問題。`src/main.jsx` 只在正式環境註冊，失敗不影響使用。要做離線快取時再擴充，並要處理版本更新。`firebase.json` 讓 `sw.js` 與 manifest 不被快取。
- 已知限制：獨立視窗與瀏覽器分頁的儲存空間各自獨立，從桌面圖示第一次開啟可能要重新登入；LINE 登入與 Google 登入會跳轉到別的網址再回來，在獨立視窗裡的表現要用實機確認（尤其 iPhone）。LINE 內建瀏覽器沒有「加到主畫面」功能，不受影響。

## 本機開發與部署

### 安裝與環境變數

```bash
npm install
cp .env.example .env
```

`.env` 填入對應的值（`VITE_APPCHECK_SITE_KEY` 選填，沒設定就不啟用 App Check）：

```env
VITE_LIFF_ID=你的 LINE LIFF ID
VITE_TOKEN_EXCHANGE_URL=
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_APPCHECK_SITE_KEY=
```

`VITE_TOKEN_EXCHANGE_URL` 是 `lineLogin` 的網址；`verifyLiffToken`、`authExchange`、`listIdentities`、`bindIdentity`、`executeMerge`、`unbindIdentity`、`createLinkCode`、`redeemLinkCode`、`guestLogin`、`claimMember`、`detachMember`、`exportCsv` 的網址由它把結尾換掉推算出來（`sharePage` 走 Hosting rewrite，不需要）。

### 啟動開發伺服器

先啟動 Firebase Emulator（需安裝 Java JDK 21+ 與 `firebase-tools`），再開另一個終端機跑 dev：

```bash
npm run emulators
npm run dev
```

本機開發模式不經過 LINE，會在 Auth Emulator 匿名登入成假使用者，Firestore 與 Storage 也都連本機模擬器（套用專案的 rules），不會動到正式資料。模擬器資料離開時匯出到 `.emulator-data/`。要實測雲端函式（登入、訪客、認領）見 [安全與維運](operations.md) 的「本機模擬器跑雲端函式」。

### 部署

```bash
npm run build
firebase deploy
```

推送到 `main` 時由 GitHub Actions 部署 hosting、functions 與 rules。**若刪除或改名 function，CI 會因為不能互動刪除而中止**，需先手動 `firebase functions:delete <名稱> --region asia-east1`，再重跑部署。同理，**設定 `minInstances` 會增加最低帳單，CI 也會因為不能互動確認而中止**，需先在本機執行一次 `firebase deploy --only functions:<名稱>` 並確認費用。
