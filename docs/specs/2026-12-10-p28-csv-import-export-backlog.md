# P28 匯入／匯出 CSV（取代 JSON 備份；JSON 已移除）

日期：2026-12-10　狀態：**已實作（2026-12-10），待部署後實測**。待確認項目 Quinn 都已同意，見最後「補充決定與設計」；下面「移除 JSON 備份」那節這次**不做**，改成後續項目。接手 P26（一次性匯入，已完成並從程式移除；舊程式在 git 歷史，`git show cb06064:src/features/ledger/oneoff-import/convert.js`，同資料夾還有測試、寫入與畫面）。

目標：把「匯入／匯出」整合成一個正式功能，**只用 CSV**，匯出的檔案可以原樣再匯入；不再提供 JSON 備份與還原。

## 已決定（Quinn，2026-12-10）

1. **入口**：匯率設定的「基本」分頁最底下，區塊標題「匯入/匯出 CSV」，**兩顆按鈕並排**（匯出、匯入）。不再用「資料」分頁。
2. **共通元件、支援雙幣別顯示**：同一個元件在匯率頁與記帳頁都能用，金額欄同時處理旅行地貨幣與母國貨幣（見「欄位」）。
3. **匯入匯出都用 CSV**，不需要 JSON 備份。

## 待 Quinn 確認的預設（我的建議，尚未同意）

- 匯出格式固定、不隨語言變、帶帳目 `id`，匯出的檔案能直接再匯入。
- ~~舊格式（P26）仍可匯入~~ **已取消（Quinn，2026-12-10）**：不再有一次性匯入，匯入只接受本系統匯出的 CSV，其他格式回「這不是由本系統匯出的 CSV」。
- 第一版支援**支出與收入**；轉帳先不做（要對應兩個帳戶與兩種金額）。
- 範圍：在旅程頁／旅程明細進來時固定為該旅程；從設定進來要先選旅程或「整個帳本」（待確認是否需要整個帳本匯出入）。
- 入口位置在匯率設定；記帳設定要不要也放一份相同元件（共通元件，成本低）。

## 欄位（新格式草案，待確認）

固定表頭（不翻譯）：`id, date, type, category, account, amount, currency, baseAmount, baseCurrency, accountAmount, accountCurrency, note, trip`

- `amount`／`currency`：實際花的金額與幣別（旅行地貨幣）；`baseAmount`／`baseCurrency`：母國（帳本統計）幣別金額；`accountAmount`／`accountCurrency`：帳戶扣款，只有跨幣別時才有。這就是「雙幣別」：兩個金額都在檔案裡，顯示時依旅程的母國與旅行地貨幣排列。
- `category` 存 key（`food`、`transport`…；自訂類別存 `c_…` 的 key 與名稱，匯入時找不到就請使用者對應），`account` 存帳戶名稱（匯入時對應到現有帳戶，找不到可新建或手動選）。
- `id` 有值：匯入時已存在就略過（餘額只加一次）；沒有（手寫的檔案）：用 `imp_{檔案雜湊}_{列號}`，沿用 P26 的做法。

## 做法

- 從 git 歷史（commit `cb06064`）取回 `src/features/ledger/oneoff-import/` 的轉換器、寫入、畫面與測試，放到 `src/features/fx/tripCsv/` 並整理；畫面文字一開始就走 i18n（zh-TW、en），不需要 `check-cjk.mjs` 例外。
- 轉換器沿用 P26 的規則：每列各自的匯率、預覽後才寫入、帳戶對應下拉（預設依名稱比對、可新建）、有無法對應的列時不能寫入。
- 寫入沿用 `write.js`：每批一個 Firestore 交易，先讀 id 是否存在、只寫不存在的並用 `increment` 更新餘額。
- 匯出重用 `csvExport.js` 的組裝與下載（`deliver`，含 LINE 內建瀏覽器經 `exportCsv` 函式下載的流程）。現有「整本帳本 14 欄 CSV 匯出」是否保留或被取代：**待確認**。

## 移除 JSON 備份：受影響的檔案與風險（**已執行，2026-12-10**，Quinn 確認；以下為當時的評估）

受影響檔案：`src/features/ledger/backup.js`、`backup.test.js`、`backupData.js`、`LedgerDataSettings.jsx`（備份與還原區塊與相關 i18n，約 27 個 key 在 `zh-TW.js`／`en.js`）、`docs/guides/personal-ledger.md`、`docs/guides/operations.md`、`README.md`；後端 `deleteLedger`（還原失敗清理用）可能只剩其他用途，要確認。`functions/` 裡的 `mergeBackups` 是帳號合併的備份，**與這個無關，不動**。

風險（請 Quinn 注意）：

1. **CSV 備不了完整帳本**：JSON 備份包含帳戶（含期初餘額與封存狀態）、類別（含月預算與圖示）、固定收支規則、旅程設定、帳本設定（月開始日、預算…）。帳目 CSV 只有帳目。移除 JSON 之後，**這些設定就沒有任何可還原的備份**，重建帳本得手動重設。
2. 既有使用者手上已經存的 JSON 備份檔，移除還原功能後就再也不能還原。
3. 還原時餘額是依期初餘額加帳目重算；CSV 匯入是往現有帳本加帳目，兩者行為不同（JSON 還原只能成新帳本，不動現有資料）。
4. 折衷選項（待 Quinn 決定）：(a) 完全移除 JSON；(b) 先上 CSV，JSON 的**還原**再保留一個版本期（只能還原、不能新建備份）後移除；(c) 保留 JSON，但入口收進記帳設定「資料」分頁、不佔匯率頁。我的建議是 (b)。

## 要改的檔案（草案）

`src/features/fx/FxSettingsPage.jsx`（基本分頁底部區塊）、新增 `src/features/fx/tripCsv/*`、`src/i18n/zh-TW.js`／`en.js`、`src/features/ledger/csvExport.js`（視是否保留）、`LedgerDataSettings.jsx` 與 `backup*.js`（依上面決定）、`docs/guides/personal-ledger.md`、`docs/specs/README.md`、`docs/p-index.md`、根目錄 `README.md`。`firestore.rules` 預期不用改（帳目欄位不增加）。每階段完成都要跑 `npm run lint`、`npm test`、`npm run build`。

## 待 Quinn 決定的事

1. 上面「待 Quinn 確認的預設」每一條是否同意。
2. ~~JSON 備份怎麼處理~~：已決定 (a) 完全移除並執行。
3. 現有「整本帳本 14 欄 CSV 匯出」要保留、還是被新的固定格式取代。
4. 是否要支援整個帳本（不限旅程）的匯入匯出，還是第一版只做單一旅程。


## 補充決定與設計（2026-12-10，Quinn 追問後）

### 已決定
- 先前 4 個問題的預設都同意：固定格式帶 id；（舊格式可匯入：已取消，見上）；第一版支出＋收入；整本帳本與單一旅程**同一套邏輯**（旅程頁 = 帶 `tripId` 篩選）；現有 14 欄匯出被新格式取代。
- ~~JSON 備份這次不動~~（已取消：2026-12-10 Quinn 確認直接移除，見下方「JSON 備份移除」）。後續項目（P28 之後，不在本次範圍）：JSON 移到雲端函式、變成付費功能、平常折疊。前提：先有 P25（付費切割與購買管道）。風險：付費後免費使用者就沒有「設定類資料」的備份；既有 JSON 檔仍須可還原；雲端函式要有大小與逾時限制。

### 情境：全新空帳號匯入先前匯出的 CSV（多旅程、多幣別）
**結論：帳目、旅程、帳戶的「骨架」一個 CSV 帶得動；設定類資料帶不動。**

每列（一筆帳目）帶的欄位（固定表頭，不翻譯）：
`id, date, type, category, categoryName, account, accountCurrency, amount, currency, baseAmount, baseCurrency, exchangeRate, accountAmount, accountRate, note, tripId, trip, tripCurrency, tripHomeCurrency`
- 旅程：`tripId`、`trip`（名稱）、`tripCurrency`（旅行地貨幣）、`tripHomeCurrency`（旅程母國貨幣）。空帳號匯入時，依這四欄重建旅程。
- 帳戶：`account`（名稱）、`accountCurrency`（帳戶幣別）。帳戶類型（現金、銀行…）CSV 沒有，重建時預設一般類型，預覽可改。
- 金額：`amount`+`currency`（實際花的）、`baseAmount`+`baseCurrency`（統計幣別）、`accountAmount`（跨幣別帳戶才有）、匯率欄讓每列保留當時匯率。
- 類別：`category` 存 key，自訂類別另帶 `categoryName`，空帳號時依名稱新建。

**空帳號流程**（取代「對不到就擋下」的預設）：
1. 讀檔，預覽列出「檔案裡出現的旅程／帳戶／自訂類別」三張對應表。
2. 空帳號或對不到時，預設「依檔案新建」，幣別從檔案推導（旅程用 `tripCurrency`/`tripHomeCurrency`，帳戶用 `accountCurrency`）；使用者可改成對應到現有項目。預覽中請使用者確認後才寫入。
3. 有現有項目時：先用 id 對，再用名稱；名稱同時對到多個才列為「待你選」，不猜。

**統計幣別與檔案母國幣別不同**：統計幣別建立後不能改。預覽比對檔案 `baseCurrency` 與帳本統計幣別：相同直接用；不同時，**以帳本統計幣別為準**，改用每列保留的匯率／原始金額換算，預覽明確標「幣別不同，將以匯率重算」並顯示筆數，使用者確認才寫入；沒有可用匯率的列不能寫入。若是全新帳號且尚未建帳本，沿用「先問再建帳本」流程，建議預設統計幣別採檔案的 `baseCurrency`。

**一個旅程裡出現多種幣別**：旅程只有一個旅行地貨幣。帳目自己的 `currency` 不同於旅程幣別時，帳目照原幣別匯入（帳目本來就各自帶幣別與匯率），旅程幣別取該旅程列中出現最多的幣別，預覽顯示「此旅程含多種幣別」供確認。

### 閘門（已決定，Quinn，2026-12-10）
匯出是付費功能（沿用 `useCsvGate`，三個入口一致）；**匯入不收費**。

### CSV 帶不了的東西（要誠實告知）
帳戶期初餘額與封存狀態、類別的月預算與圖示、固定收支規則、旅程預算與統計模式（計入統計與否）、帳本設定（月開始日、預算等）、旅程與群組的連結。
影響：空帳號匯入 CSV 後，**帳目都在，但帳戶餘額是「從 0 開始加總帳目」**，不等於原本餘額（差一個期初餘額）。預覽提供「各帳戶期初餘額」輸入欄（預設 0），讓使用者補。JSON 備份包含上述全部，這就是兩者最大差別，所以 JSON 在後續項目決定前先保留。

### 待 Quinn 決定（建議）
1. 空帳號預設「依檔案新建旅程與帳戶」、預覽確認：建議是。
2. 統計幣別不同時以帳本統計幣別重算，並要使用者確認：建議是；新帳號預設採檔案母國幣別。
3. 預覽加「各帳戶期初餘額」補填欄：建議是。
4. 旅程多幣別：旅程幣別取最多的，帳目保持原幣別：建議是。

## 第二階段方案（2026-12-10，討論中，**尚未動工**；Quinn 同意後才做）

Quinn 的要求：(1) 兩處 CSV 入口搬到「設定 → 帳號」統一管理；(2) 匯出前跳出日期範圍選項；(3) 欄位重排，人看得懂的在前、系統用的在後；(4) 設定與帳目的雲端備份同步到使用者的 Google（隱藏的 appDataFolder），要能自動備份；(5) CSV 匯出維持付費，雲端備份免費。

### 1. 入口搬到「設定 → 帳號」（**已實作**）
實作補充：設定頁不在帳本範圍內，沒有把整個 `/settings` 包進 `PersonalLayout`（`LedgerProvider` 載入中會整頁顯示「載入中」、沒有帳本會整頁彈出對話框，會擋住設定頁），而是 `AccountCsvSection` 自帶一份 `LedgerProvider lite embedded`（新增 `embedded` 屬性：載入中一行字、沒有帳本只提示），並用 `React.lazy` 在帳號分頁打開時才載入。
- 現況：「設定 → 帳號」是 `SettingsPage.jsx` 的第二個分頁，內容是「登入方式」卡片（`LoginMethodsCard`）與「危險區」（刪除我的資料），訪客看不到。
- 新版面（由上到下）：登入方式 → **雲端備份**（免費）→ **匯入/匯出 CSV**（`PaidSection`，付費）→ 危險區。CSV 與雲端備份區塊最上面有「帳本」下拉（預設目前帳本）。
- 舊入口：匯率設定「基本」分頁與記帳設定「資料」分頁的 CSV 區塊刪除；記帳設定「資料」分頁留一行文字連到「設定 → 帳號」。旅程明細頁的旅程範圍匯出**併入新彈窗**：彈窗裡有「旅程」篩選（全部旅程／指定旅程），可與日期範圍並用；匯入彈窗加「全部歸入旅程」選項取代原本的旅程頁匯入。旅程明細頁的 CSV 區塊刪除。
- 技術前提：`/settings` 目前不在 `PersonalLayout`（沒有 `LedgerProvider`），匯入匯出要用帳本、帳戶、旅程、類別資料。建議把 `/settings` 放進 `PersonalLayout` 並用 lite 模式（不跑群組同步與固定收支補入），且在設定頁不彈出「先問統計幣別再建立帳本」的對話框（沒有帳本時區塊顯示「尚無帳本」）。

### 2. 匯出前的日期範圍彈窗（**已實作**；「本月、今年」以當天為基準並依帳本月開始日，Quinn 已確認）
- 選項：全部、本月、上個月、今年、過去 30 天、自訂（起始日與結束日），另有旅程篩選，再按「匯出」。
- 日期以**帳目日期 `date`**（使用者選的本機日曆日 `YYYY-MM-DD`）為準，不用建立時間；不做時區換算，「今天」用裝置的本機日期（與全 app 一致）。
- 本月、今年依**帳本的期間設定**（月開始日、年開始月）計算，與統計頁看到的「本月」一致；過去 30 天 = 今天往前 30 天（含今天）；上個月 = 上一個期間。
- 自訂範圍驗證：兩個日期都要填、都是有效日期、起始日不晚於結束日；結束日預設今天。
- 讀取：有日期範圍就用 `date` 範圍查詢（單欄位，不需要新索引），旅程篩選在前端過濾（避免新增複合索引）；沒有範圍就讀全部。檔名帶範圍，例如 `帳本_20260101-20261210.csv`。範圍內沒有帳目就提示「沒有可匯出的帳目」。

### 3. CSV 欄位重排（**已實作**，表頭維持固定英文，Quinn 已確認）
新順序（人看得懂的在前，系統用的在後）：
`date, type, categoryName, title, note, account, amount, currency, baseAmount, baseCurrency, accountAmount, accountCurrency, trip, tripCurrency, tripHomeCurrency, exchangeRate, accountRate, category, tripId, id`
- 匯入本來就**依表頭名稱對應、不依順序**，所以已匯出的舊檔完全相容，只是排列順序不同。
- 待決定：表頭維持固定英文（現況），或依介面語言輸出中文表頭並讓匯入同時認得中英文（要維護對照表）。建議維持英文。
- 小調整：`category`（key）欄不再必填，沒有時用 `categoryName` 比對。

### 4. 自動雲端備份（Google 雲端硬碟 appDataFolder，`drive.appdata`）
- 現有 Google 登入用的是 Google Identity Services 的 **ID token**（只證明身分，沒有 Drive 權限），**不能在同一個登入畫面順便取得 Drive 授權**。要一次授權，只能把整個登入改成帶範圍的授權碼流程，所有人登入時都會看到 Drive 權限，且動到登入核心，不建議。建議在使用者按「開啟雲端備份」時**另外授權一次**（增量授權，Google 也建議這樣做）。
- 自動備份的做法比較：
  - A 瀏覽器端 token 模型：不存憑證、無伺服器成本，但 token 過期後要使用者操作才能重新取得，**不能保證背景自動**。
  - B **授權碼流程＋伺服器保存 refresh token＋排程函式**（唯一能真正全自動的做法）：使用者授權時用 `initCodeClient`（`access_type=offline`）取得一次性授權碼 → 函式用用戶端密鑰換成 refresh token → 加密後存在只有函式能讀的文件 → Cloud Scheduler 每日／每週呼叫函式，函式換 access token 後寫入使用者的 appDataFolder。
- **建議 B**，但分段：先做設定檔（小、每日），帳目（存成本系統匯出的 CSV，還原走現有匯入預覽）之後再做、每週一次。
- B 的負擔：refresh token 是敏感憑證（範圍只有 appdata，外洩的影響限於該 app 的隱藏資料夾）；要處理撤銷（`invalid_grant` → 標記中斷、畫面提示重新授權）；帳號刪除與帳號合併（`mergeFlow`）要清掉或搬移憑證；新增函式約數百行與測試；帳目每週備份有 Firestore 讀取成本（約每萬筆 1 萬次讀取）。
- Google Cloud 主控台前置（**只有 Quinn 能做**）：啟用 Drive API、OAuth 同意畫面加入 `drive.appdata` 並**發布到正式（In production）**（Testing 狀態的 refresh token 7 天就失效）、用戶端密鑰放進函式 Secret、啟用 Cloud Scheduler API。每日排程也讓 token 不會因為 6 個月沒用而失效。
- 還原：設定檔「補進現有帳本、不覆蓋已有的」（依 id、再依名稱），建議先還原設定再用 CSV 匯入帳目。
- 收費：雲端備份免費；CSV 匯出維持付費（`useCsvGate`）。

### 順序
1. 欄位重排（小、獨立）。
2. 匯出日期範圍彈窗（含旅程篩選）。
3. 入口搬到「設定 → 帳號」、刪舊入口、`/settings` 放進 `PersonalLayout`。
4. 雲端備份：4a 設定檔格式與還原（純函式＋測試）→ 4b 授權與函式（需先完成主控台前置）→ 4c 畫面 → 4d 帳號刪除與合併清理 → 4e 帳目 CSV 每週備份。
5. 凍結並移除舊 JSON 備份；Quinn 啟用 Firestore 排程備份。

## 雲端備份進度
- 4a（已完成）：`src/features/cloudBackup/settingsBackup.js` 設定檔格式 `catsplit-settings-backup`（帳本設定、帳戶、類別、旅程、固定項目；不含帳目與餘額）、驗證、合併計畫（先比 id 再比名稱，只補缺，不覆蓋）＋測試。
- 4b（已寫、未實測）：`functions/driveBackup.js`＋`functions/index.js` 新增 `connectDrive`（授權碼換 refresh token 並立刻備份）、`disconnectDrive`、`driveStatus`、`readDriveBackups`（讀回設定檔給前端合併）、`driveBackupDaily`（每天 03:00 台北，onSchedule）。憑證存 `driveBackups/{uid}`（`firestore.rules` 全拒絕，測試 `firestore-tests/driveBackups.rules.mjs`）；密鑰 `GOOGLE_OAUTH_CLIENT_SECRET`。刪帳號（detachMember）會撤銷 token 並刪憑證。伺服器換 token 的 redirect_uri 預設 `postmessage`，官方文件未明載，需實測。refresh token 沒有另外做應用層加密（靠 Firestore 預設加密＋客戶端全拒絕），如要加密需再多一把金鑰。
- 4c（已寫、未實測）：設定→帳號最上方（在 CSV 區塊上方）的 `src/features/cloudBackup/CloudBackupCard.jsx`：連接（GIS `initCodeClient` 彈窗，只要 `drive.appdata`）、立即備份（新增函式 `driveBackupNow`，60 秒內重按回上次結果）、中斷、狀態與失效提示、還原設定（`readDriveBackups` → 驗證 → 預覽 → `writeSettingsMerge` 只補缺）。LINE 內建瀏覽器停用連接並提示改用手機瀏覽器。錯誤分類：彈窗被擋/關閉、拒絕、code 過期、沒有 refresh token（先前授權過，需到 Google 帳戶移除後重連）、scope 沒勾、`redirect_uri_mismatch`、`invalid_client`。CSP：彈窗與 token 交換都不經本站頁面的 connect-src，現有 `accounts.google.com/gsi/client` 腳本已放行，沒改；目前仍是 Report-Only，實測時看 cspReport 有沒有新違規。
- 4c 已驗證可用（Quinn 實測連接成功）；後續調整：卡片預設折疊、還原備份改彈窗、三按鈕並排、登入方式卡片載入時不整塊重畫。
- 4d（已完成）：刪除帳號（`detachMember`）與帳號合併（`mergeFlow` 的 `finalizeMerge`，透過 `deps.deleteDriveBackup`）都會撤銷被刪／被併入帳號的 token 並刪憑證；合併時是盡力而為，失敗只記錄、不擋合併（有 emulator 測試 `functions/emulator-tests/mergeFlow.mjs`，需 `npm run test:merge` 執行）。保留帳號自己的連線不動。
- JSON 備份移除（已完成，2026-12-10）：刪除 `backup.js`、`backup.test.js`、`backupData.js`、「資料」分頁的備份與還原區塊與 `ledger.backup.*` 文字、`exportCsv` 的 json 格式與 300 萬字元上限（現在 `format: 'json'` 回 400）、`useDeliverFile`／`uploadLedgerCsv` 的 format 參數。`settingsBackup.js` 改成自給自足，不再依賴舊的 `backup.js`。帳號合併用的 `mergeBackups`（`functions/mergeFlow.js`）是另一套獨立程式，不受影響。影響：手上有舊 JSON 檔的人無法再還原。
- 4e（已寫、未實測）帳目每週備份：`functions/driveBackup.js` 的 `buildTransactionsCsv`（與前端匯出同一個格式，表頭有對照測試，也用匯入解析器驗證可讀回）、`runUserTxBackup`、`runAllTxBackups`；排程 `driveTxBackupWeekly`（每天 04:00 台北檢查，每人至少相隔 6 天才備份，實質每週一次）。
  - 檔案：每個帳本一份 `transactions-<帳本id>-<YYYYMMDD>.csv` 放在 appDataFolder，**保留最近 4 份**（舊的自動刪）。已刪除帳本的舊備份檔不會自動清（只留在使用者自己的隱藏資料夾）。
  - 成本與上限：每個帳本讀一次 `transactions`（最多 50,000 筆，最新優先；超過就只備份最新的並在卡片顯示提醒）、每週一次；Firestore 讀取約 0.06 美元／10 萬筆，單人影響極小。CSV 超過 4MB 改走 Drive resumable 上傳。函式 1GiB、540 秒，用 480 秒時間預算，用完就停，沒做到的人隔天優先補；每個使用者與每個帳本各自 try/catch，互不影響（授權撤銷會把該使用者標成需要重新授權）。標準類別在檔案裡寫 key（匯入以 key 為準），自訂類別寫名稱。
  - 還原：「還原備份」彈窗分「設定備份｜帳目備份」。帳目備份選檔後經 `importBridge.js` 交給 `TripCsvPanel` 的匯入預覽（跟自己選檔一樣：對應表、確認才寫入、已存在帳目略過）。後端 `readDriveBackups` 帶 `kind: 'transactions'` 列清單，再帶 `name` 讀內容（檔名必須符合固定格式）。
  - 「立即備份」只備份設定，不含帳目（避免按鈕觸發大量讀取）；卡片另顯示帳目備份上次時間。
- UI 收斂（2026-12-10，Quinn 指示）：雲端備份卡只剩「• 帳本設定」與時間兩行，按鈕改「同步／還原／中斷」，**畫面上不提帳目備份**（還原彈窗的帳目選項用 `SHOW_TX_RESTORE=false` 隱藏）；雲端備份與 CSV 區塊改為外框固定、只更新狀態處。
- 待做：無（雲端備份計畫完成，待 Quinn 實測 4e）。
