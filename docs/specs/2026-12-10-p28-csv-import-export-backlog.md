# P28 匯入／匯出 CSV（取代 JSON 備份）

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

## 移除 JSON 備份：受影響的檔案與風險（**等 Quinn 確認才可動手**）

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
2. JSON 備份怎麼處理：(a) 完全移除、(b) 還原保留一個版本期後移除（建議）、(c) 保留。
3. 現有「整本帳本 14 欄 CSV 匯出」要保留、還是被新的固定格式取代。
4. 是否要支援整個帳本（不限旅程）的匯入匯出，還是第一版只做單一旅程。


## 補充決定與設計（2026-12-10，Quinn 追問後）

### 已決定
- 先前 4 個問題的預設都同意：固定格式帶 id；（舊格式可匯入：已取消，見上）；第一版支出＋收入；整本帳本與單一旅程**同一套邏輯**（旅程頁 = 帶 `tripId` 篩選）；現有 14 欄匯出被新格式取代。
- **JSON 備份這次不動**。後續項目（P28 之後，不在本次範圍）：JSON 移到雲端函式、變成付費功能、平常折疊。前提：先有 P25（付費切割與購買管道）。風險：付費後免費使用者就沒有「設定類資料」的備份；既有 JSON 檔仍須可還原；雲端函式要有大小與逾時限制。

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

### CSV 帶不了的東西（要誠實告知）
帳戶期初餘額與封存狀態、類別的月預算與圖示、固定收支規則、旅程預算與統計模式（計入統計與否）、帳本設定（月開始日、預算等）、旅程與群組的連結。
影響：空帳號匯入 CSV 後，**帳目都在，但帳戶餘額是「從 0 開始加總帳目」**，不等於原本餘額（差一個期初餘額）。預覽提供「各帳戶期初餘額」輸入欄（預設 0），讓使用者補。JSON 備份包含上述全部，這就是兩者最大差別，所以 JSON 在後續項目決定前先保留。

### 待 Quinn 決定（建議）
1. 空帳號預設「依檔案新建旅程與帳戶」、預覽確認：建議是。
2. 統計幣別不同時以帳本統計幣別重算，並要使用者確認：建議是；新帳號預設採檔案母國幣別。
3. 預覽加「各帳戶期初餘額」補填欄：建議是。
4. 旅程多幣別：旅程幣別取最多的，帳目保持原幣別：建議是。
