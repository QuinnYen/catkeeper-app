# 貓掌櫃 CatKeeper

> LINE LIFF 分帳應用程式，讓朋友之間的費用分攤變得簡單輕鬆。

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white&labelColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white&labelColor=black)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white&labelColor=black)
![Firebase](https://img.shields.io/badge/Firebase-12-FFCA28?logo=firebase&logoColor=white&labelColor=black)
![LINE LIFF](https://img.shields.io/badge/LINE_LIFF-2-06C755?logo=line&logoColor=white&labelColor=black)

<p align="center">
  <img src="docs/images/cover.webp" alt="貓掌櫃 CatKeeper 手機與桌面畫面" width="720">
</p>

---

## 功能

**群組**
- 建立分帳群組，支援圖示、底色與封面圖（可裁切）
- 透過邀請連結加入群組，上限 50 人；建立者可移除成員，成員可退出；LINE 成員在設定頁設定一個全域顯示名稱（沒設就用 LINE 名字），LINE 頭像與名字會自動同步到所有群組，只有訪客名字能在群組內改名
- 群組可封存、刪除；首頁可「刪除我的資料」（退出所有群組，帳目保留、自己的名字轉成訪客名字；沒有其他 LINE 成員的群組整個刪除）
- 除了 LINE，也可用 Google 帳號登入（外部瀏覽器）；設定頁可綁定 LINE 與 Google，兩邊各自有資料時可合併成一個帳號；不想登入的朋友可用訪客名字加入，見[身分與訪客](docs/guides/identity-and-guests.md)

**記帳**
- 多幣別支出，支援 29 種貨幣，自動換算匯率（匯率來自 open.er-api.com）；選貨幣用可搜尋的底部選單，常用與最近選過的排前面
- 母國貨幣（選填）：群組可設母國貨幣，支出與收入的明細頁會顯示記帳當時的匯率與約合多少母國貨幣，只供參考，見[貨幣與匯率](docs/guides/currency.md)
- 多人付款：一筆支出可由多人分別出資
- 五種分帳方式：均分、部分均分、份數、百分比、自訂金額
- 群組收入（退款、預收款、補貼）：視為反向的支出，由收款人收下、依分帳方式分給成員，併入結算；有收入時群組頁與統計頁多顯示收入與淨支出
- 群組總預算：建立者在群組設定填入金額，群組頁顯示使用進度（淨支出，80% 黃、100% 紅），記帳時提示使用率，超支時首頁群組卡片顯示徽章；只提醒、不阻擋
- 類別、備註、日期、收據照片；可編輯、刪除
- 群組頁的搜尋選單：依日期、類型（支出／收入／轉帳）、類別、貨幣、關鍵字（標題、備註、類別、付款人、金額）與「只與我相關」篩選明細
- 統計頁與 CSV 匯出
- 繁體中文與英文介面（手動切換或依語言自動判定），見[多國語言](docs/guides/i18n.md)
- 暗黑模式：設定頁可選跟隨系統、淺色或深色，只存在這台裝置，見[暗黑模式](docs/guides/theme.md)
- 網頁標題依語言與頁面變動（例如「貓掌櫃 | 群組」）；從明細頁返回群組頁會回到剛才的月份、篩選與捲動位置
- 可加到手機主畫面（PWA）：有 Web App Manifest 與最小的 Service Worker，從桌面圖示開啟是全螢幕、沒有網址列，見[專案結構](docs/guides/architecture.md#加到主畫面pwa)
- 網頁版：寬度超過 480px 時內容置中（最寬 720），手機版面不變，見[專案結構](docs/guides/architecture.md#網頁版版型)

**結算**
- 結算總覽：用最少轉帳次數算出誰該轉給誰，並顯示每人明細
- 記錄轉帳（結清），可附付款方式與備註；每筆轉帳建議可各自選要用哪個貨幣轉，依即時匯率換算，紀錄存實際轉的幣別與匯率
- 收款方式：在首頁頭像選單設定 Richart、街口支付、銀行轉帳或自行輸入的收款資訊，轉帳時自動帶出收款人公開的收款方式，可複製或一鍵開啟已安裝的 App，見[收款方式](docs/guides/payment-methods.md)
- 主導覽列：底部固定「記帳／分帳／目標／匯率」四個入口（首頁即分帳）；匯率見下一項；訪客可看到全部，但記帳與目標灰色，點了提示綁定 LINE 或 Google
- 匯率與旅程：入口頁「匯率」是旅遊用的多列換算計算機（4 列起，點金額從那一列輸入，數字鍵盤支援算式），可設「免稅」與「刷卡手續費」算出實付金額，可用自己的自訂匯率取代網路參考匯率；計算機可直接把這筆花費記進一趟「旅程」（同一個記帳面板預填金額、幣別與匯率）。旅程的帳目有自己的明細頁（總花費、依日分組），預設不出現在個人記帳的月曆與統計（每趟可開關），餘額照常計算；刪除旅程先進垃圾桶，30 天內可還原、滿 30 天自動永久刪除。訪客只有純換算。見[個人記帳](docs/guides/personal-ledger.md)「旅程帳目與匯率頁」
- 個人記帳：入口頁「記帳」建立多個帳本（各自有統計幣別與帳戶），用月曆與當日明細記收入、支出與轉帳，支援多幣別、常駐數字鍵盤、帳戶與淨資產、圖表與年度檢視、預算、自訂類別、固定收支與固定轉帳（含國定假日調整）、連結分帳群組自動同步我的分攤、匯出 CSV、備份與還原，見[個人記帳](docs/guides/personal-ledger.md)
- 儲蓄目標：在入口頁「目標」建立個人儲蓄目標，記錄存款與提款，查看進度與明細，見[儲蓄目標](docs/guides/savings-goals.md)

## 開發環境設定

### 1. 安裝套件

```bash
npm install
```

### 2. 設定環境變數

複製 `.env.example` 為 `.env`，填入對應的值：

```bash
cp .env.example .env
```

```env
VITE_LIFF_ID=你的 LINE LIFF ID
VITE_TOKEN_EXCHANGE_URL=
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_APPCHECK_SITE_KEY=   # 選填，reCAPTCHA v3 site key；沒設定則不啟用 App Check
```

`VITE_TOKEN_EXCHANGE_URL` 是 `lineLogin` 的網址；`verifyLiffToken`、`authExchange`、`listIdentities`、`bindIdentity`、`executeMerge`、`unbindIdentity`、`createLinkCode`、`redeemLinkCode`、`guestLogin`、`claimMember`、`detachMember`、`exportCsv` 的網址由它把結尾換掉推算出來（`sharePage` 走 Hosting rewrite，不需要）。

### 3. 啟動開發伺服器

先啟動 Firebase Emulator（需安裝 Java JDK 21+ 與 `firebase-tools`），再開另一個終端機跑 dev：

```bash
npm run emulators
npm run dev
```

本機開發模式不經過 LINE，會在 Auth Emulator 匿名登入成假使用者，Firestore / Storage 也都連本機模擬器（套用專案的 rules），不會動到正式資料。模擬器資料離開時匯出到 `.emulator-data/`。

## 部署

```bash
npm run build
firebase deploy
```

推送到 `main` 時由 GitHub Actions 部署 hosting、functions 與 rules。**若刪除或改名 function，CI 會因為不能互動刪除而中止**，需先手動 `firebase functions:delete <名稱> --region asia-east1`，再重跑部署。同理，**設定 `minInstances` 會增加最低帳單，CI 也會因為不能互動確認而中止**，需先在本機執行一次 `firebase deploy --only functions:<名稱>` 並確認費用。

## 文件

完整分類見 [文件索引](docs/README.md)。

- [多國語言](docs/guides/i18n.md)：字典與 `t()`、語言判定、`EN_READY` 開關、分類與付款方式代碼、分享預覽語言
- [暗黑模式](docs/guides/theme.md)：主題切換機制、`--cs-*` 顏色變數與 `check:colors`
- [貨幣與匯率](docs/guides/currency.md)：貨幣清單與小數位數、基準幣與資料格式、母國貨幣、轉帳幣別、結算取整與金額顯示、`CurrencySelect`
- [收款方式](docs/guides/payment-methods.md)：支援的收款方式、資料結構、可見範圍與新增一家的做法
- [儲蓄目標](docs/guides/savings-goals.md)：頁面、資料結構、金額規則與刪除流程
- [個人記帳](docs/guides/personal-ledger.md)：帳本、帳戶、幣別與餘額、記帳面板、圖表與預算、類別、固定收支、期間設定、群組同步、CSV 與備份
- [身分與訪客](docs/guides/identity-and-guests.md)：LINE 使用者與訪客的差異、認領機制
- [啟動速度](docs/guides/startup-performance.md)：登入快速路徑與載入策略，改啟動流程前請先看
- [安全與維運](docs/guides/operations.md)：rules、CORS、換網域、備份、已知取捨與待辦
- [專案結構](docs/guides/architecture.md)：目錄說明與技術棧

## 授權

Copyright (C) 2026 Quinn Yen

本專案以 [GNU Affero General Public License v3.0](LICENSE)（AGPL-3.0-only）授權。你可以自由閱讀、使用與修改；若修改後架設成網路服務供他人使用，必須依授權條款向使用者公開修改後的完整原始碼。
