# 啟動速度

從 LINE 開啟時，畫面要等登入完成才會出現，所以啟動流程是效能重點（實機約 2.6 秒 → 重複開啟約 0.5 秒、完整流程約 1.2 秒）：

- **快速路徑**（`AppContext.jsx`）：`liff.init` 之後，若 Firebase 已恢復登入且它的 uid 與快取使用者 uid 相同、快取記的 LINE userId（`lineUserId`；快取沒有這個欄位就不走快速路徑，重新登入一次會補上）與 `liff.getDecodedIDToken().sub` 相同，且沒有待認領的訪客名字，就直接沿用快取使用者，**不呼叫 `verifyLiffToken`、不重新 `signInWithCustomToken`**，名字與頭像改在背景更新。任何條件不符就走完整流程。
- **不要拿掉 `auth.authStateReady()`**：Firestore 查詢必須等 Firebase Auth 恢復，否則 `request.auth` 是 null，`onSnapshot` 會被 rules 拒絕且不會重試。
- **有待認領的訪客名字時一定要走完整流程**，認領是在 `signInWithExchangeToken` 裡做的。判斷條件抽成純函式 `canReuseCachedSession`（`src/utils/authSession.js`，有單元測試）。
- 完整流程中 `getProfile` 與 `verifyLiffToken` 是平行發出的，因為 `liff.getIDToken()` 是同步的。
- **預熱**：沒有快取使用者（第一次使用、換裝置）一定會走完整流程，`verifyLiffToken` 冷啟動實測約 3.8 秒、熱的約 0.2 秒。`AppContext.jsx` 在 `liff.init` 之前先對它發一個 `no-cors` 的 GET（回 405，只為了喚醒 Function），讓冷啟動和 `liff.init` 同時進行。有快取使用者時不發。
- 首頁與群組頁（邀請連結落地頁）直接載入，其餘頁面用 `React.lazy`；圖片壓縮與裁切套件用到才載入。`vite.config.js` 把 react、firebase、liff 拆成獨立檔案，改版後使用者只需重下 app 本體。
- 評估後**沒有**設 `minInstances`：`verifyLiffToken` 常駐約每月 $2.88，而快速路徑下重複開啟不會呼叫它。若之後發現完整流程常發生，再回頭設。

## 開機畫面（避免開啟時閃一下）

- `index.html` 的 `#root` 裡只放一張 logo（64px、畫面正中央、底色隨主題 `#e9ecef`／`#1d2738`），位置與大小和 `App.jsx` 的 `LoadingScreen` 完全一致，所以 JS 載入完、React 接手時畫面不會跳動。`LoadingScreen` 的「載入中」文字是絕對定位在 logo 下方，有沒有文字都不影響 logo 位置。
- logo 用同一個網址 `/cat-logo.webp?v=1`（`public/cat-logo.webp`，常數在 `src/utils/brand.js`），`index.html` 有 `preload`；開機畫面、`LoadingScreen`、登入頁、暱稱設定頁都用它，圖片不會在換畫面時重新載入或空白。改圖時 `index.html` 兩處與 `brand.js` 的 `?v=` 一起改。（`firebase.json` 設一年 `immutable` 快取，所以換圖一定要換 `?v=`）
- 名稱、用途與條款連結的靜態內容（給不執行 JavaScript 的爬蟲與 Google OAuth 品牌審查看）放在 `index.html` 的 `<noscript>`，有 JavaScript 的使用者不會看到；登入頁（`LoginScreen`）本來就有使用條款、隱私權政策與「關於」的連結。`<title>`、`description`、`og:*`、結構化資料不變。

## 記帳與匯率頁的資料載入

- **子集合提前訂閱**（`LedgerProvider.jsx`、`prefs.js` 的 `subscribeLedgerId`）：帳戶、類別、旅程、群組連結、固定收支的訂閱不等帳本清單回來，帳本清單還沒回來時先用本機記的上次帳本 id（`readActiveLedgerId`）訂閱，兩段等待變成一段；清單回來後以實際的目前帳本為準，id 不同（存的帳本已被刪除、或切換帳本）就換訂閱，`useAccounts` 等 hook 用 `key` 比對，不會拿到舊帳本的資料。第一次使用（沒有存過帳本 id）沒有線索，維持原本先等清單。Firestore rules 不檢查帳本文件是否存在，提前訂閱不存在的帳本只會得到空集合。
- **`LedgerContext` 的值要穩定**：`useLedgerSync` 的回傳值用 `useMemo`，內容沒變就是同一個物件；它是 Context `useMemo` 的依賴，回傳新物件的話 Provider 每重畫一次（顯示提示、開關記帳面板、換日期）所有 `useLedger()` 的畫面都會跟著重畫。新增放進 Context 的值時，物件與陣列都要確認引用穩定。
- **記帳殼層的頁面拆分**（`LedgerShell.jsx`）：帳本主頁與帳戶頁（含明細）直接載入；統計、設定與設定子頁（備份、CSV、群組匯入、類別、預算…）用 `React.lazy`，`LedgerShell` chunk 約 94 KB → 34 KB（gzip 約 9 KB）。底部導覽列在 `Suspense` 外面，下載頁面時不動，內容區先顯示同底色的空白。主頁畫面出來、瀏覽器閒下來之後（`requestIdleCallback`，沒有就 2 秒後）會先把統計與設定頁下載好，第一次點導覽列不用等；設定子頁（第二層）到點進去才下載。
- **群組同步平行化**（`useLedgerSync.js`、`groupSync.js`）：連結的多個群組同時同步（`Promise.all`，結果依連結順序彙整，提示順序不變；每個群組只寫自己的快照帳戶與帳目，互不影響）；單一群組內，帳本裡已有的快照列（`loadGroupRows`）和群組文件同時開始讀，不再排在支出與收入之後。群組讀不到提早回傳時這份結果直接丟掉，讀失敗仍照原本在使用處拋出。
- **不重複訂閱群組連結**：`LedgerContext` 多了 `lite` 與 `groupLinks`（記帳底下是 Provider 已訂閱的清單，匯率頁 `lite` 是 `null`）；`TripSheet` 的群組選單在記帳底下直接用 `groupLinks`，只有匯率頁才自己訂閱一份。
- **統計頁過去月份快取**（`monthCache.js`、`hooks.js` 的 `useMonthsOnce`）：趨勢圖用的前幾個月帳目讀過之後放在模組層級的快取（5 分鐘），離開統計頁再回來、換月份回到讀過的月份都不用重讀。快取 key 含使用者、帳本與月起始日；**帳目有任何寫入就失效**（`invalidateMonthCache(uid, ledgerId)`：`saveTransaction`、`deleteTransaction`、`saveSnapshotEdits`、固定收支補入、群組同步有變動、取消連結、匯入帳戶、永久刪除旅程），只清該帳本；5 分鐘存活時間是保險（別的裝置或雲端函式的寫入看不到）。新增會寫入帳目的功能時，記得呼叫它。目前這個月是即時訂閱，不經過快取。
- **記帳與匯率共用同一個 Provider**（`PersonalArea.jsx`、`App.jsx`）：`PersonalLayout` 是包住 `/ledger/*` 與 `/fx/*` 兩個路由的無路徑上層路由，裡面放一個 `LedgerProvider` 與 `<Outlet />`；來回切換時 Provider 不卸載，帳本、帳戶、旅程的訂閱不拆掉重來，也不會回到「載入中」。`lite` 依目前在不在匯率頁決定（匯率頁不訂閱群組連結與固定收支、不跑群組同步與補入；進記帳才開始，每個帳本一次，記在 Provider 裡，再回匯率頁不會重做）。`LedgerShell`、`FxShell` 與 Provider 放在同一個檔案（`PersonalArea` chunk，約 141 KB／gzip 約 37 KB），第一次進任一邊會連另一邊的程式碼一起下載一次，換來之後切換不用再等。訪客沒有 Provider（`PersonalLayout` 只放 `<Outlet />`）。Provider 的狀態（選取日期、提示）在兩邊切換時會保留。
- **群組同步的時間間隔**（`syncInterval.js`、`useLedgerSync.js`）：群組帳目沒有 `updatedAt`、`createdAt` 是使用者可改的消費日期、刪除是真刪（沒有墓碑），所以做不了增量讀取，同步一次要讀群組全部支出與收入加帳本裡的快照列。改成每個群組記住**這台裝置**上次成功同步的時間（`localStorage` 的 `catsplit-group-sync/{uid}/{ledgerId}/{groupId}`），**10 分鐘內**再開記帳頁就跳過（`SYNC_INTERVAL_MS`）。只有「讀得到、匯率也齊了」才記時間，讀不到的群組與缺匯率的這次不記，下次還會試。設定頁的「重新整理」一律同步（`forceRef`）；連結、取消連結、匯入帳戶（`sync.forget`）會清掉紀錄。這台裝置在群組新增（`AddExpensePage`）、編輯、刪除帳目（`recomputeGroupAggregates`）後呼叫 `markGroupChanged` 清掉該群組的紀錄，下次開記帳就同步；**別的裝置**改了群組，這台最多晚 10 分鐘才看到（按重新整理立刻更新）。新增會改群組帳目的功能時，記得呼叫 `markGroupChanged(localStorage, groupId)`。若之後使用量大到讀取費用有感，再評估群組加版本戳記（要動所有寫入路徑，漏一條快照就悄悄過期）。

