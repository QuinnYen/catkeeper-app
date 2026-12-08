# P9 群組重複性支出與收入：實作計畫

日期：2026-12-08　依據：[`docs/specs/2026-12-08-p9-group-recurring-spec.md`](../specs/2026-12-08-p9-group-recurring-spec.md)　完成後刪除本檔與 spec（專案慣例），長期說明併入 `docs/guides/`。

## 原則

- 每一步獨立可驗證、可提交；每步完成都跑 `npm run lint`（只看沒有新增錯誤，既有 8 個錯誤不在本案）、`npm test`、`npm run build`，涉及 rules 的再跑 rules 測試，通過後推 `main` 與工作分支；使用者每一步確認後才進下一步。
- 順序是「底層、rules、補入引擎、介面、周邊流程」：步驟 1–5 使用者看不到任何變化，步驟 6 才出現「進階」分頁，所以前面的步驟可以安全先推。rules 必須先於任何會讀寫 `recurring` 的前端程式。
- 不複製貼上既有邏輯：日期計算與彙總增量先抽成共用，再讓新舊兩邊使用，並用測試保證舊行為不變。

## 步驟 1：預算分頁開放給所有成員（前置，可獨立做）

目的：分頁列不再分建立者與非建立者，「進階」分頁才能所有成員都看得到；預算本來就沒有理由只限建立者（群組帳目已是全體成員可編輯的信任模型）。

- `firestore.rules`：`groups` 更新規則移除「`budget` 只有建立者能改」那一段，改成成員改 `budget` 時只需 `validBudget()`；更新註解。
- `firestore-tests/budget.rules.mjs`：把「非建立者／訪客寫 budget 被拒」「非建立者清除被拒」改成「成員允許」，並保留「非成員被拒」「格式不合被拒」「非成員加入時夾帶 budget 被拒」。
- `src/pages/EditGroupPage.jsx`：分頁列對所有成員顯示（移除 `isCreator &&` 與基本頁的 `!isCreator || tab === 'basic'` 判斷）；預算面板不再用 `isCreator` 包住。刪除群組、移除成員等仍然只有建立者。
- `src/pages/StatsPage.jsx`：「前往設定預算」按鈕不再限建立者。
- `docs/guides/permissions.md`、`operations.md`、`data-model.md` 中「只有建立者可改預算」的描述改掉。
- 驗證：rules 測試、`npm test`、build；Playwright 用非建立者帳號看得到分頁並能改預算。
- **需要使用者確認**：這會改變 P4／P8 既有的權限決定。之後若要做「每位成員的權限」，再把這個判斷加回來（規則與介面各一處），現在開放不會白做。

## 步驟 2：日期計算抽成共用，加上「次數結束」

- 新增 `src/utils/recurrenceDates.js`：把 `src/features/ledger/recurring.js` 裡的 `addDays`、`scheduledDates`（含月末、每週、每年）搬過來；`recurring.js` 改為從這裡匯入並重新匯出，個人記帳的程式與測試不用改。
- 新增 `endCount` 的支援：從起始日數起第 `endCount` 次的原定日期就是結束日，與 `endDate` 並存時先到者為準。這樣不需要另外記「已產生幾筆」（不會漂移），規則只靠 `generatedThrough` 記進度。內部上限 `MAX_END_COUNT` = 10000，介面另外限制得更小。
- 測試：既有 `recurring.test.js` 全過；新增次數結束、次數與結束日併用、補入上限的案例。
- 這一步不改任何行為。

## 步驟 3：彙總增量抽成共用

- 新增 `src/utils/groupWrites.js`（純函式）：
  - `expenseGroupUpdate({ baseAmount, basePayments, baseSplits, category })` → 群組文件的 `increment` 更新物件（`totalAmount`、`totalExpenses`、`categoryTotals.*`、`memberBalances.*`、`memberExpenseCounts.*`）；
  - `incomeGroupUpdate({ baseAmount, received, splits, sponsorship })` → 收入版（贊助只動餘額）。
- `src/pages/AddExpensePage.jsx`：改用這兩個函式（目前寫在 `handleSubmit` 裡，約 190–260 行），輸出必須與現在逐欄相同。
- 測試 `src/utils/groupWrites.test.js`：固定輸入的輸出快照；隨機多筆帳目「逐筆套用增量」的結果等於 `computeGroupAggregates` 重算（P8 已有同類測試可參考）。
- 驗證：`npm test`；Playwright 新增一筆支出與一筆收入，彙總欄位與步驟前一致。

## 步驟 4：規則集合的 rules 與測試

- `firestore.rules`：新增 `match /recurring/{ruleId}`，成員可讀寫（用 `isMemberOf(groupId)`，與 `expenses` 同級）；基本形狀限制：`kind in ['expense','income']`、`title` 字串且長度有限、`frequency` 白名單、金額為數字。**規則數上限 20 只在前端限制**（rules 無法替子集合計數）。
- 群組文件更新：補入只動既有的彙總欄位，已被 `memberUpdateOk()` 允許，不需改。
- `firestore-tests/`：新增 `recurring.rules.mjs`：非成員讀寫被拒、成員讀寫允許、格式不合被拒；補入需要的群組彙總更新允許。
- 驗證：`npx -y firebase-tools@latest emulators:exec --only firestore --project demo-catsplit "node --test \"firestore-tests/*.mjs\""` 全過。
- 部署：rules 單獨先推 `main`（此時前端還沒用）。

## 步驟 5：補入引擎（還沒有介面）

- 新增 `src/utils/groupRecurring.js`（純函式，可單元測試）：
  - `planGroupRecurring({ rules, today, members, cap, chunk })` → 區塊清單（每個區塊含規則 id、預期的 `generatedThrough`、要產生的原定日期）；
  - `buildRecurringEntry({ rule, scheduled, members, rate, homeRef })` → 一般帳目的欄位（`computeSplits`／`buildPayments`／`applyExchangeRate` 沿用現有函式），帶 `source: { type:'recurring', ruleId, scheduled }`、`createdBy` 為規則建立者、id 為 `r_{規則id}_{日期}`；
  - 成員已離開的處理：分攤對象不在現有成員內時，改為均分給現有成員，回傳 `degraded: true` 供介面警示。
- 新增 `src/utils/groupRecurringRun.js`：`runGroupRecurring({ db, groupId, group, rules, today, fetchRate })`。每個區塊一個 `runTransaction`：讀規則確認 `generatedThrough` 未變、寫帳目、用步驟 3 的函式更新群組彙總、推進 `generatedThrough`。一個區塊最多 200 筆（連同彙總與規則更新不超過 500 個操作），每次最多 1,000 筆。外幣規則在一次補入中取一次最新匯率（`fetchExchangeRate`），取不到就整批不補、下次再試，不寫入錯誤金額。補入後呼叫 `markGroupChanged`（個人記帳的群組同步）。
- 新增 `src/hooks/useGroupRecurringRun.js`：在 `GroupPage` 載入群組與成員後跑一次；規則存檔後可手動再跑。結果用共用 `Toast`（`useToast`）顯示「已補入 N 筆固定項目」。
- 測試：純函式（日期、次數結束、補入上限、區塊切分、成員離開、外幣、收入含分攤、`buildRecurringEntry` 與一般新增的欄位一致）；補入後的彙總等於 `computeGroupAggregates` 重算。
- 驗證：用 Firebase 模擬器加示範資料，Playwright 兩個頁面同時開啟同一群組，只入帳一次；再跑 `check-aggregates` 沒有差異。

## 步驟 6：「進階」分頁與規則編輯面板

- `src/pages/EditGroupPage.jsx`：分頁改為 基本、預算、進階（所有成員可見）；`?tab=advanced` 可直接開。
- 新增 `src/components/group/GroupRecurringSettings.jsx`（列表：名稱、金額、頻率、下次日期、停用與警示標示、新增按鈕，上限 20 條）與 `GroupRecurringSheet.jsx`（新增／編輯面板：種類、名稱、分類、幣別與金額、付款人或收款人、預設分帳法、頻率、起始日、每月幾日、結束條件、備註；起始日在過去時預覽「會補入 N 筆」；起始日建立後不可改；停用／啟用／刪除）。樣式仿 `LedgerRecurringSettings`／`RecurringSheet`。
- 分帳方式選擇：先評估能否重用 `ExpenseForm` 的分帳區塊與 `SplitModeToggle`（以 props 控制不顯示逐項）；若耦合太深，抽出分帳區塊成獨立元件給兩邊用，不複製。這是本步驟最大的風險，進入這步時先給使用者看評估結果再動手。
- i18n：`zh-TW.js`、`en.js` 新增 `recurring.*` 鍵。
- 驗證：Playwright（模擬資料）新增、編輯、停用、刪除、達到 20 條上限、成員已離開的警示。

## 步驟 7：明細標示「固定」

- `GroupPage` 的帳目列、`ExpenseDetailPage`、`EditExpensePage` 對 `source.type === 'recurring'` 的帳目標示「固定」；詳情頁可看出來自哪個規則（規則已刪除時只顯示標示）。
- 編輯一筆固定帳目只影響那一筆，不影響規則；刪除同理（`recomputeGroupAggregates` 既有流程不用改）。
- i18n、測試與 Playwright 截圖。

## 步驟 8：uid 搬移與刪除流程涵蓋新子集合

規則裡有 uid（付款人、收款人、分攤對象），以下流程要一起處理，否則會留下指向舊 uid 的規則：

- `functions/memberOps.js`（訪客認領、成員搬移）
- `functions/mergeFlow.js`（帳號合併，含備份用的 `MIGRATION_FIELDS`）
- `src/utils/deleteMyData.js`（刪除我的資料）
- `src/utils/deleteGroup.js`（刪除群組要連 `recurring` 一起刪）
- `functions/aggregateCheck.js` 不用改（規則不是彙總的來源），但要在測試確認補入的帳目不造成差異。

每一項先讀現行實作再決定改法，各自補單元或模擬器測試（`functions/emulator-tests/`，需要先在 `functions/` 執行 `npm ci`）。

## 步驟 9：文件與收尾

- `docs/guides/data-model.md`（`recurring` 集合與帳目的 `source`）、`operations.md`（補入流程、rules、20 條上限、匯率限制）、`README.md` 功能清單。
- `docs/p-index.md` P9 狀態改「已完成」；`docs/specs/README.md` 移除 P9 列並加進已完成清單；刪除本計畫與 spec。

## 需要使用者在實機確認

- 步驟 1 後：非建立者看得到預算分頁並能儲存。
- 步驟 6–7 後：新增一條每月規則、起始日設在過去，看「會補入 N 筆」預覽與補入後的明細、餘額、統計與分類預算是否正確；兩支手機同時開啟同一群組只入帳一次；外幣規則的匯率標示。

## 已知取捨

- 沒有人開啟群組就不會產生；久沒開的舊日期用補入當下的匯率。
- 規則數上限只在前端限制。
- 假日調整、逐項分帳、重複的贊助都不做。
