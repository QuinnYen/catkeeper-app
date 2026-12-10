# P28 匯入／匯出 CSV（取代 JSON 備份）

日期：2026-12-10　狀態：**spec 草稿，尚未動工；標「待 Quinn 確認」的項目都要先確認**。接手 P26（一次性匯入，已用完，程式暫時保留到本項完成）。

目標：把「匯入／匯出」整合成一個正式功能，**只用 CSV**，匯出的檔案可以原樣再匯入；不再提供 JSON 備份與還原。

## 已決定（Quinn，2026-12-10）

1. **入口**：匯率設定的「基本」分頁最底下，區塊標題「匯入/匯出 CSV」，**兩顆按鈕並排**（匯出、匯入）。不再用「資料」分頁。
2. **共通元件、支援雙幣別顯示**：同一個元件在匯率頁與記帳頁都能用，金額欄同時處理旅行地貨幣與母國貨幣（見「欄位」）。
3. **匯入匯出都用 CSV**，不需要 JSON 備份。

## 待 Quinn 確認的預設（我的建議，尚未同意）

- 匯出格式固定、不隨語言變、帶帳目 `id`，匯出的檔案能直接再匯入。
- 舊格式（P26 的 `日期, 母國(NT$), 旅行的國家(¥), 帳冊, 標籤, 描述, 註解`）仍可匯入，依表頭自動判斷。
- 第一版支援**支出與收入**；轉帳先不做（要對應兩個帳戶與兩種金額）。
- 範圍：在旅程頁／旅程明細進來時固定為該旅程；從設定進來要先選旅程或「整個帳本」（待確認是否需要整個帳本匯出入）。
- 入口位置在匯率設定；記帳設定要不要也放一份相同元件（共通元件，成本低）。

## 欄位（新格式草案，待確認）

固定表頭（不翻譯）：`id, date, type, category, account, amount, currency, baseAmount, baseCurrency, accountAmount, accountCurrency, note, trip`

- `amount`／`currency`：實際花的金額與幣別（旅行地貨幣）；`baseAmount`／`baseCurrency`：母國（帳本統計）幣別金額；`accountAmount`／`accountCurrency`：帳戶扣款，只有跨幣別時才有。這就是「雙幣別」：兩個金額都在檔案裡，顯示時依旅程的母國與旅行地貨幣排列。
- `category` 存 key（`food`、`transport`…；自訂類別存 `c_…` 的 key 與名稱，匯入時找不到就請使用者對應），`account` 存帳戶名稱（匯入時對應到現有帳戶，找不到可新建或手動選）。
- `id` 有值：匯入時已存在就略過（餘額只加一次）；沒有（舊格式或手寫）：用 `imp_{檔案雜湊}_{列號}`，沿用 P26 的做法。

## 做法

- 程式從 `src/features/ledger/oneoff-import/` 搬到 `src/features/fx/tripCsv/`（轉換器、匯出、寫入、畫面、測試），移除 `scripts/check-cjk.mjs` 對該資料夾的例外，畫面文字改進 i18n（zh-TW、en）。
- 轉換器沿用 P26 的規則：表頭幣別符號只比對前綴、原始輸入判斷（只有母國金額帶多餘小數才以旅行地金額為準）、每列各自的匯率、預覽後才寫入、帳戶對應下拉（預設依名稱比對、可新建）、有無法對應的列時不能寫入。
- 寫入沿用 `write.js`：每批一個 Firestore 交易，先讀 id 是否存在、只寫不存在的並用 `increment` 更新餘額。
- 匯出重用 `csvExport.js` 的組裝與下載（`deliver`，含 LINE 內建瀏覽器經 `exportCsv` 函式下載的流程）。現有「整本帳本 14 欄 CSV 匯出」是否保留或被取代：**待確認**。
- 隱藏網址 `/fx/import-csv` 與一次性頁面在新入口上線並驗證後移除（舊網址導向新入口一段時間）。

## 移除 JSON 備份：受影響的檔案與風險（**等 Quinn 確認才可動手**）

受影響檔案：`src/features/ledger/backup.js`、`backup.test.js`、`backupData.js`、`LedgerDataSettings.jsx`（備份與還原區塊與相關 i18n，約 27 個 key 在 `zh-TW.js`／`en.js`）、`docs/guides/personal-ledger.md`、`docs/guides/operations.md`、`README.md`；後端 `deleteLedger`（還原失敗清理用）可能只剩其他用途，要確認。`functions/` 裡的 `mergeBackups` 是帳號合併的備份，**與這個無關，不動**。

風險（請 Quinn 注意）：

1. **CSV 備不了完整帳本**：JSON 備份包含帳戶（含期初餘額與封存狀態）、類別（含月預算與圖示）、固定收支規則、旅程設定、帳本設定（月開始日、預算…）。帳目 CSV 只有帳目。移除 JSON 之後，**這些設定就沒有任何可還原的備份**，重建帳本得手動重設。
2. 既有使用者手上已經存的 JSON 備份檔，移除還原功能後就再也不能還原。
3. 還原時餘額是依期初餘額加帳目重算；CSV 匯入是往現有帳本加帳目，兩者行為不同（JSON 還原只能成新帳本，不動現有資料）。
4. 折衷選項（待 Quinn 決定）：(a) 完全移除 JSON；(b) 先上 CSV，JSON 的**還原**再保留一個版本期（只能還原、不能新建備份）後移除；(c) 保留 JSON，但入口收進記帳設定「資料」分頁、不佔匯率頁。我的建議是 (b)。

## 要改的檔案（草案）

`src/features/fx/FxSettingsPage.jsx`（基本分頁底部區塊）、新增 `src/features/fx/tripCsv/*`、`src/features/fx/FxShell.jsx`（舊路由導向）、`scripts/check-cjk.mjs`、`src/i18n/zh-TW.js`／`en.js`、`src/features/ledger/csvExport.js`（視是否保留）、`LedgerDataSettings.jsx` 與 `backup*.js`（依上面決定）、`docs/guides/personal-ledger.md`、`docs/specs/README.md`、`docs/p-index.md`、根目錄 `README.md`。`firestore.rules` 預期不用改（帳目欄位不增加）。每階段完成都要跑 `npm run lint`、`npm test`、`npm run build`。

## 待 Quinn 決定的事

1. 上面「待 Quinn 確認的預設」每一條是否同意。
2. JSON 備份怎麼處理：(a) 完全移除、(b) 還原保留一個版本期後移除（建議）、(c) 保留。
3. 現有「整本帳本 14 欄 CSV 匯出」要保留、還是被新的固定格式取代。
4. 是否要支援整個帳本（不限旅程）的匯入匯出，還是第一版只做單一旅程。
