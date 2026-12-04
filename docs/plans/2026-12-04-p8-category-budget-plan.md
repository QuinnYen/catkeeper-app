# P8 群組分類預算：實作計畫

日期：2026-12-04　對應 spec：[`../specs/2026-12-04-p8-category-budget-design.md`](../specs/2026-12-04-p8-category-budget-design.md)

每一步完成都跑 `npm run lint`、`npm test`；碰到 rules 的步驟另跑 `npm run test:rules`。建議每個步驟一個 commit，全部驗證完再推 `main`（rules 與前端要同一次部署）。

## 讀程式後確認的事實（寫計畫前查證）

- 群組彙總欄位有**三處**維護，不只 spec 原本寫的兩處：
  1. `AddExpensePage.jsx`（約 251 行）新增支出時用 `increment`。
  2. `computeGroupAggregates`（`src/utils/expenseHelpers.js`）整批重算，編輯與刪除都走 `recomputeGroupAggregates`（`GroupPage.jsx`、`EditExpensePage.jsx`）。
  3. **`functions/aggregates.js` 與 `functions/aggregateCheck.js`**：管理者用 `scripts/check-aggregates.mjs` 掃描全部群組、比對並修復彙總。`diffAggregates` 只比對 `SCALAR_FIELDS`／`MAP_FIELDS`，`normalizeAggregates` 只輸出已知欄位，**不加 `categoryTotals` 的話，修復時不會補它，也不會檢查它。**
- 支出的 `amount` 就是群組基準幣（`totalAmount` 就是各筆 `amount` 加總；新增時 increment 的是 `baseAmount`），所以分類加總可以直接用 `amount`。
- 表單的內建支出分類 `DEFAULT_CATEGORIES`（`src/config/expenseForm.js`）只有 7 個，**沒有 `other`**；`other` 是空白或舊資料經 `normalizeCategory` 變成的代碼。spec 的 8 個分類 = 這 7 個 + `other`，`other` 收容空分類與舊資料，維持 spec 不變。
- 記帳提示的資料來源是群組彙總欄位（`AddExpensePage` 的 `budgetPreview`、`EditExpensePage` 約 197 行），不讀帳目；編輯用 `replace` 扣掉原帳目。
- 現有預算文案：`form.budgetUse`、`form.budgetOver`、`form.budgetRefund`（兩份字典各一）。

## 步驟 1：純函式與測試（不影響畫面）

**檔案**：`src/utils/budget.js`、`src/utils/budget.test.js`、`src/utils/expenseHelpers.js`、`src/utils/expenseHelpers.test.js`（或現有彙總測試檔）

1. `budget.js` 新增並匯出：
   - `BUDGET_CATEGORIES = [...DEFAULT_CATEGORIES, 'other']`（引用 `config/expenseForm.js`，不要另抄一份）。
   - `sumByBudgetCategory(expenseDocs)`：依 `normalizeCategory(category)` 加總 `amount`，只計 `BUDGET_CATEGORIES` 內的代碼，結果取到分，回傳 `{ food: 8230.5, ... }`。
   - `categoryBudgetStatus(budget, categoryTotals, category, { delta = 0, replace = 0 } = {})`：該分類沒有 `byCategory` 上限、或 `category` 不在 `BUDGET_CATEGORIES` 回傳 `null`；否則呼叫現有 `computeBudgetStatus({ amount: 上限 }, { totalAmount: categoryTotals?.[category] ?? 0, totalIncome: 0 }, { delta, replace })`。
   - `categoryBudgetList(budget, spentByCategory)`：回傳有上限的分類，依 `BUDGET_CATEGORIES` 順序，每項 `{ category, ...status }`；沒有 `byCategory` 回空陣列。
2. `expenseHelpers.js` 的 `computeGroupAggregates` 多回傳 `categoryTotals: sumByBudgetCategory(expenseDocs)`（`budget.js` 不 import `expenseHelpers`，無循環）。
3. 測試：
   - `budget.test.js`：無上限回 `null`；`delta`、`replace`；80%／100% 邊界；不在清單的分類（自訂、`undefined`）回 `null`；`categoryBudgetList` 排序與過濾；`sumByBudgetCategory` 的空分類歸 `other`、自訂分類不計、浮點取到分。
   - `computeGroupAggregates` 測試：`categoryTotals` 與收入、贊助無關。
   - 一個一致性測試：`BUDGET_CATEGORIES` 的每個代碼都出現在 `firestore.rules`（做法同 `ledger/icons.test.js` 讀規則檔比對），之後改清單時兩邊會一起失敗提醒。

**驗證**：`npm test`。

## 步驟 2：Cloud Functions 的彙總比對

**檔案**：`functions/aggregates.js`、`functions/aggregates.test.js`

1. `MAP_FIELDS` 加入 `'categoryTotals'`；`normalizeAggregates` 多輸出 `categoryTotals`（每個值 `round2`，只留數字）。
2. 舊群組沒有這個欄位時，`diffAggregates` 會把它回報成差異，`check-aggregates --apply` 就順便補上，這是**預期行為**（等於一次性補齊舊群組）。測試要涵蓋「沒存、算出非零」「已存且相等」「全空」。
3. `operations.md` 的彙總說明補一句，並註明第一次部署後可跑一次 `check-aggregates --apply` 補齊舊群組（非必要，設定頁儲存時也會補）。

**驗證**：`cd functions && npm test`（以專案實際指令為準）。

## 步驟 3：rules 與規則測試

**檔案**：`firestore.rules`、`firestore-tests/budget.rules.mjs`

1. `validBudget()`：`hasOnly(['amount', 'period', 'byCategory'])`；`byCategory` 若存在，要求是 map 且 `keys().hasOnly(['food','transport','lodging','shopping','entertainment','daily','medical','other'])`，每個鍵逐一檢查「不存在，或是數字且 `> 0`、`< 1000000000000`」（rules 無迴圈，8 個鍵手動展開寫成輔助函式 `validCatLimit(m, k)`）。
2. `memberUpdateOk()`：`hasOnly` 清單加 `'categoryTotals'`，並加 `(!changed.hasAny(['categoryTotals']) || (d.categoryTotals is map && d.categoryTotals.size() <= 8))`。
3. 測試（沿用該檔的 `seed`、`groupAs`）：
   - 建立者能寫合法 `byCategory`；非建立者不能改 `budget`。
   - 拒絕：非數字、0、負數、超過上限、未知分類鍵、`byCategory` 不是 map、`budget` 多出未知欄位。
   - 一般成員記帳更新（`accountingUpdate`）加上 `categoryTotals.food: increment(...)` 能通過；`categoryTotals` 不是 map 被拒絕。
   - 既有測試全部要仍然通過（`byCategory` 為選填）。

**驗證**：`npm run test:rules`。此環境沒有 `firebase` 指令，改用 `npx -y firebase-tools@latest emulators:exec --only firestore --project demo-catsplit "node --test firestore-tests/budget.rules.mjs"`，再跑完整 29 筆以上的規則測試確認沒有壞別的。

## 步驟 4：新增支出時寫入 `categoryTotals`

**檔案**：`src/pages/AddExpensePage.jsx`

1. 新增支出的 batch（約 251 行）在 `totalAmount: increment(baseAmount)` 旁，若 `normalizeCategory(category)` 在 `BUDGET_CATEGORIES` 內，加 `[\`categoryTotals.${code}\`]: increment(baseAmount)`。收入、贊助、轉帳都不寫。
2. 不需要改編輯與刪除（本來就整批重算，步驟 1 已加）。

**驗證**：用模擬器或規則測試的更新形狀確認 dot-path 寫入通過步驟 3 的規則。

## 步驟 5：設定頁分頁與分類輸入

**檔案**：`src/pages/EditGroupPage.jsx`、`src/i18n/zh-TW.js`、`src/i18n/en.js`

1. 新增 `tab` state（`'basic' | 'budget'`）；**只有 `isCreator` 顯示分頁列**，非建立者維持單頁，不顯示分頁列。分頁列樣式沿用 `StatsPage` 的 `tabButton`（若重複就抽到共用位置，否則維持各自一份，不要為此重構）。兩個面板都保持掛載、只切換顯示（與統計頁一致，避免切換時輸入內容消失）。
2. 把現有「預算（建立者）」卡片搬到「預算」分頁。
3. 新增 state `catInputs`（8 個分類字串）；載入群組時從 `data.budget?.byCategory` 填入。
4. 「各分類預算」區：8 列（名稱用 `categoryLabel(code, t)`，輸入框格式 `/^\d{0,12}(\.\d{0,2})?$/`）。沒有總預算（輸入框空且群組沒存過）時整區 `disabled` 並顯示「請先設定總預算」。
5. 儲存鈕改成一次寫 `{ amount, period: { type: 'trip' }, byCategory? }`：
   - 空白或 0 的分類不放進 `byCategory`；全部空白就不寫 `byCategory` 這個鍵。
   - `canSaveBudget` 改成「總預算有效，且與已存的 `budget` 有差異（含分類）」；比較用正規化後的物件。
   - 寫入成功後呼叫 `recomputeGroupAggregates(id, group.members)` 補 `categoryTotals`；重算失敗不影響預算已儲存，只 `console.error`。
   - 「清除」維持刪除整個 `budget`，並清空分類輸入。
6. 分類上限合計超過總預算時，在列表下方顯示一行提醒（`eg.catBudgetOverTotal`，不擋儲存）。
7. i18n 新增（兩份字典）：`eg.tab.basic`、`eg.tab.budget`、`eg.catBudgetTitle`、`eg.catBudgetHint`（說明：只計該分類的支出，不扣收入）、`eg.catBudgetNeedTotal`、`eg.catBudgetOverTotal`。

**驗證**：lint、test；用既有的 Playwright 模擬資料庫手法截圖：建立者兩個分頁、非建立者無分頁、沒有總預算時分類區停用、合計超過總預算的提醒。

## 步驟 6：統計頁預算分頁

**檔案**：`src/pages/StatsPage.jsx`、`src/i18n/zh-TW.js`、`src/i18n/en.js`

1. 分頁列由 `['charts', 'accounts']` 改成 `['charts', 'accounts', 'budget']`，新增 `tabpanel`（同樣保持掛載）。
2. 預算面板資料：
   - 總預算：`computeBudgetStatus(group.budget, { totalAmount: group.totalAmount, totalIncome: group.totalIncome })`（與群組頁、首頁一致，讀群組文件）。
   - 分類：`categoryBudgetList(group.budget, sumByBudgetCategory(expenses))`，用頁面已載入的 `expenses` 即時算，不讀 `categoryTotals`。
3. 畫面：
   - 沒有 `group.budget`：一行說明「這個群組還沒有設定預算」；建立者另顯示前往設定頁（預算分頁）的連結（`ROUTES` 已有編輯群組路由；若要直接開在預算分頁，用 `?tab=budget`，設定頁讀取該參數，此為選配，若會增加複雜度就只連到設定頁）。
   - 總預算進度列：已用／總額、百分比，剩餘或超支金額，等級顏色沿用群組頁（`ok`／`warn`／`over` 三個色票）。
   - 分類列表：每列分類名稱、已用／上限、百分比細進度條。
4. 載入中（`stats` 為 `null`）沿用現有的載入狀態。
5. i18n：`stats.tab.budget`、`stats.budgetNone`、`stats.budgetTotal`、`stats.budgetByCategory`、`stats.budgetOver`、`stats.budgetLeft`。

**驗證**：lint、test；Playwright 截圖：無預算、只有總預算、總預算加分類（含一個超支、一個接近）。

## 步驟 7：記帳提示一句話

**檔案**：`src/pages/AddExpensePage.jsx`、`src/pages/EditExpensePage.jsx`、`src/components/ExpenseForm.jsx`、兩份字典

1. 新增的 `budgetPreview` 結構改成 `{ total, category }`：`total` 是現有 `computeBudgetStatus` 結果，`category` 是 `categoryBudgetStatus(...)` 結果或 `null`；`ExpenseForm` 接收後決定文案：
   - `category` 為 `null`：與現在完全相同（`form.budgetUse`／`budgetOver`／`budgetRefund`）。
   - 否則一句話：
     - 兩者都未超支：`form.budgetUseBoth`「總預算將用 {total}%，{category}預算將用 {catPercent}%」。
     - 任一超支：`form.budgetOverBoth`，各自顯示「將用 N%」或「將超支 $X」（實作時用兩個片段組句，避免 2×2 個完整句子）。
   - 顏色取兩者中等級較高者。
2. 新增（`AddExpensePage`）：只在 `kind === 'expense'` 時算分類部分；收入、贊助不含分類。`delta` 用 `baseAmountNum`。
3. 編輯（`EditExpensePage`）：分類部分的 `replace` 規則 — 原帳目分類 `==` 目前選的分類時，`replace = 原 amount`；不同時 `replace = 0`（舊分類不在這句話裡）。總預算部分維持現有 `replace`。
4. `group.categoryTotals` 不存在時（舊群組、尚未設過分類預算）`category` 部分回 `null`，不顯示。
5. 單行不換行：中文句子在小螢幕可能過長，提示容器維持現有 `textAlign: 'right'`，允許自然換行但不截斷。

**驗證**：lint、test、Playwright 截圖（有分類上限、無分類上限、兩者皆超支、編輯並改分類）。

## 步驟 8：文件

- `docs/guides/operations.md`：預算說明（約 174 行）加入 `byCategory`、`categoryTotals`、三個維護位置、舊群組補值方式；rules 說明（約 9、211 行）加入新欄位與新驗證。
- `README.md` 功能清單、`docs/specs/README.md`（P8 改成完成後移除，依「已完成不保留 spec」的慣例，spec 與本計畫完成後刪除，內容併入 `docs/guides/`）。
- 本計畫的狀態在完成時更新。

## 風險與注意

- **rules 先於前端部署不會有問題，反過來會壞**：CI 推 `main` 同時部署，所以 rules（步驟 3）與寫入（步驟 4、5）要同一次推送。步驟 1、2 可以單獨先推。
- **舊版快取的網頁**新增支出不會寫 `categoryTotals`：記帳提示的分類部分暫時偏低，下一次編輯、刪除或 `check-aggregates` 會修正；統計頁不受影響（即時計算）。
- `categoryTotals` 的鍵是固定的 8 個代碼，不含 `.` 或特殊字元，dot-path 寫入安全。
- 外幣支出：`amount` 已是基準幣，匯率就緒前記帳頁不顯示提示（現有行為），分類部分同樣遵守。
- 不處理：自訂分類預算、收入預算、群組頁與首頁的分類顯示（見 spec「不做」）。

## 驗收清單

- [ ] `npm run lint`、`npm test`、`npm run build` 通過；規則測試（含新增案例）通過。
- [ ] 建立者能設分類上限，儲存後群組文件有 `budget.byCategory` 與 `categoryTotals`。
- [ ] 非建立者看不到設定頁分頁列，也寫不進 `budget`。
- [ ] 統計頁三個分頁都能切換；無預算、只有總預算、含分類三種狀態顯示正確。
- [ ] 記帳提示：有上限的分類顯示一句話；沒上限的分類、收入、贊助維持原樣。
- [ ] 編輯支出改分類後提示正確。
- [ ] 群組頁、首頁徽章行為沒有改變。
- [ ] `check-aggregates` 能補齊與修復 `categoryTotals`。
