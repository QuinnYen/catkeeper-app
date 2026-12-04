# P8 群組分類預算

日期：2026-12-04　狀態：設計已確認，尚未動工；實作計畫見 [`../plans/2026-12-04-p8-category-budget-plan.md`](../plans/2026-12-04-p8-category-budget-plan.md)

取代 `2026-11-14-p8-category-budget-backlog.md`（已移除）。

## 目標與取捨

群組預算現在只有一個總額。這項讓建立者可以再替**內建支出分類**各設一個上限（例如餐飲 15,000、住宿 20,000），並在統計頁與記帳時看得到。

競品調查（2026-12-04，主要來自 App Store 列表與官方行銷頁，未驗證各產品細節）：Splitwise Pro、Settle Up 付費版、Wanderlog、TravelSpend、Trail Wallet 都有依分類的預算或追蹤；Tricount、Splid 沒查到。需求成立，但不是分帳 App 的必備功能，所以範圍刻意收斂：

- **只支援 8 個內建支出分類**：`food`、`transport`、`lodging`、`shopping`、`entertainment`、`daily`、`medical`（表單的 7 個內建分類）加上 `other`（空白與舊資料的歸屬）。原因是 Firestore rules 沒有迴圈，無法逐項驗證 map 的值；鍵限定為已知分類，rules 才能嚴格驗證每個上限是正數。自訂分類的帳目只計入總預算。
- 不做收入預算、結轉、通知（與個人帳本的預算一致）。

## 資料結構

```js
// groups/{id}.budget（只有建立者能改，沿用現有規則）
budget = {
  amount: 50000,                                   // 總預算，維持必填
  period: { type: 'trip' },
  byCategory: { food: 15000, lodging: 20000 },     // 新增，選填；只放有設上限的分類
}

// groups/{id}.categoryTotals（新增，彙總欄位；群組基準幣，只算內建支出分類）
categoryTotals = { food: 8230.5, transport: 1200 }
```

- 沒有 `byCategory` 時行為與現在完全相同，舊資料不用遷移。
- `byCategory` 只能在有總預算時存在；清除預算（現有的「清除」鈕）一併刪除整個 `budget`。
- 分類上限加總超過總預算**不擋**，設定頁用小字提示。

### 規則（`firestore.rules`）

- `validBudget()`：`hasOnly(['amount', 'period', 'byCategory'])`；`byCategory` 若存在必須是 map，`keys().hasOnly(上述 8 個代碼)`，每個存在的值是數字且 `> 0`、`< 1000000000000`。
- `memberUpdateOk()`：`hasOnly` 清單加入 `categoryTotals`，並要求它是 map、`size() <= 8`。每個值的型別不逐項驗證（群組彙總欄位的信任模型與 `totalAmount` 等一致，見 `docs/guides/operations.md`）。
- `firestore-tests` 補：合法 `byCategory`、非數字、零或負數、未知分類鍵、非建立者不能改、`categoryTotals` 成員可更新。

## 計算規則

- **分類已用 = 該分類的支出總和**（群組基準幣），**不扣收入**。收入分類（退款、代墊、補助）與支出分類不同，硬扣會對不上。
- 因此各分類加總不一定等於總預算已用；總預算仍是「總支出 − 總收入」（贊助不計），維持現狀。
- 等級門檻沿用 `WARN_RATIO` 0.8、`OVER_RATIO` 1。
- `src/utils/budget.js` 新增純函式，重用 `computeBudgetStatus`：
  - `categoryBudgetStatus(budget, categoryTotals, category, { delta, replace })`：該分類沒有上限回傳 `null`。
  - `categoryBudgetList(budget, spentByCategory)`：統計頁用，回傳有上限的分類與其狀態，依分類順序排列。
- 自訂分類、`other` 以外未列入 8 個代碼的帳目：不計入任何分類，只計入總預算。

## `categoryTotals` 的維護

總額彙總現在由兩條路徑維護，分類彙總跟著這兩條走：

| 路徑 | 位置 | 做法 |
|---|---|---|
| 新增支出 | `AddExpensePage.jsx` 的 batch | 內建分類時多寫 `categoryTotals.<code>: increment(baseAmount)` |
| 編輯、刪除、結清後重算 | `computeGroupAggregates`（`expenseHelpers.js`），由 `recomputeGroupAggregates` 呼叫 | 一併算出整份 `categoryTotals` 寫回 |
| 管理者掃描修復 | `functions/aggregates.js`（`diffAggregates`、`normalizeAggregates`）與 `check-aggregates` 腳本 | 比對並補齊 `categoryTotals`；舊群組也可以靠它一次補齊 |

- 編輯與刪除本來就走完整重算，不需要另外處理分類改變。
- **舊群組補值**：建立者在設定頁第一次儲存分類預算時，同時呼叫 `recomputeGroupAggregates`，把 `categoryTotals` 補齊；在那之前不會有 `byCategory`，也就不會用到它。
- 舊版快取的網頁（沒有這次的 `increment`）新增支出會讓 `categoryTotals` 暫時少算，下一次編輯、刪除或手動重算會修正。統計頁的預算分頁不依賴它（見下），只有記帳提示可能短暫偏低。

## 畫面

### 1. 群組設定頁 `EditGroupPage.jsx`：改成分頁［基本、預算］

- 只有**建立者**看得到分頁列（預算本來就只有建立者能設）；非建立者維持現在的單頁，不顯示分頁列。
- 「基本」：現有內容（名稱、圖示、封面、封存、刪除、離開等），預算卡片移走。
- 「預算」：
  - 上方：總預算卡片（現有輸入框、儲存、清除、提示文字）。
  - 下方「各分類預算（選填）」：8 個內建支出分類各一列，列內是分類名稱與金額輸入框，空白代表不設。沒有總預算時這一區停用並說明「請先設定總預算」。
  - **儲存一次寫入總預算與分類上限**（取代現在只存總預算的儲存鈕）；分類合計超過總預算時，列表下方顯示一行小字提醒（只提醒，不擋）。
  - 儲存成功後呼叫 `recomputeGroupAggregates` 補 `categoryTotals`（見上）。
- 輸入格式沿用現有：`/^\d{0,12}(\.\d{0,2})?$/`。

### 2. 群組頁 `GroupPage.jsx`：維持不變

只顯示總預算進度條，不顯示分類。首頁超支徽章也維持只看總預算。

### 3. 統計頁 `StatsPage.jsx`：分頁改為［圖表、帳戶、預算］

> 統計頁現在已經有兩個分頁［圖表、帳戶］（付款方式、每人付款總額）；「預算」是在後面**新增**的第三個分頁，不取代「帳戶」（2026-12-04 已確認）。

- 三個面板保持現有做法：都保持掛載，只切換顯示。
- 預算分頁**永遠顯示**，不依預算有無隱藏：
  - 沒有預算：一行說明文字「這個群組還沒有設定預算」（建立者另外顯示前往設定頁的連結）。
  - 有總預算：總預算進度列（已用、剩餘或超支金額、百分比，等級顏色與群組頁一致）。
  - 有分類上限：每個有上限的分類一列進度條，顯示分類名稱、已用／上限、百分比。
- 分類已用由統計頁**已載入的支出清單**直接算，不讀 `categoryTotals`，所以不受舊資料與快取版本影響。總預算已用讀群組文件（與群組頁一致）。
- 已有的分類占比圖不動。

### 4. 記帳頁提示 `AddExpensePage.jsx`、`EditExpensePage.jsx`、`ExpenseForm.jsx`

現在的預算提示維持「單行」，改成一句話同時帶出總預算與分類：

| 狀況 | 文字 |
|---|---|
| 該分類有上限 | 總預算將用 38%，餐飲預算將用 62% |
| 該分類沒有上限，或自訂分類 | 沿用現有的單句（總預算將用 N%） |
| 該分類有上限，且超支 | 沿用現有超支的警示色，文字改成帶出較嚴重的一個（任一超支即用 `over` 色）；文案如「總預算將用 38%，餐飲預算將超支 $1,200」 |
| 收入、贊助 | 不顯示分類（分類預算只算支出） |

- 提示的顏色取兩者中等級較高的。
- 編輯支出：原帳目的金額從**同一分類**的已用中扣掉；若分類被改過，舊分類不影響這筆提示，新分類不扣。總預算的算法不變（現有的 `replace`）。
- 沒有 `categoryTotals`（舊群組、尚未設過分類預算）時不顯示分類部分。
- 新增文案在 `zh-TW.js`、`en.js`：`form.budgetUseWithCategory` 等（兩種語言都要，`npm test` 會檢查 key 一致）。

## 影響範圍

| 項目 | 檔案 |
|---|---|
| rules 與測試 | `firestore.rules`、`firestore-tests/budget.rules.mjs` |
| 計算 | `src/utils/budget.js`、`budget.test.js`、`expenseHelpers.js`（`computeGroupAggregates`）與其測試 |
| 彙總修復 | `functions/aggregates.js`、`functions/aggregates.test.js` |
| 寫入 | `AddExpensePage.jsx`（新增時 `increment`） |
| 設定頁 | `EditGroupPage.jsx` |
| 統計頁 | `StatsPage.jsx` |
| 記帳提示 | `AddExpensePage.jsx`、`EditExpensePage.jsx`、`ExpenseForm.jsx` |
| i18n | `src/i18n/zh-TW.js`、`en.js`（`eg.tab.*`、`eg.catBudget*`、`stats.tab.budget`、`stats.budget*`、`form.budget*`） |
| 文件 | `docs/guides/operations.md`（預算說明）、`README.md` 功能清單、`docs/specs/README.md` |

## 實作順序

1. rules 與測試、`budget.js` 純函式與測試、`computeGroupAggregates` 加 `categoryTotals`（先上，不影響畫面）。
2. `AddExpensePage` 新增時 `increment`；設定頁分頁與分類輸入；儲存時補 `categoryTotals`。
3. 統計頁預算分頁。
4. 記帳提示一句話。
5. 文件與 i18n。

rules 與前端放在同一次推 `main`（CI 推 `main` 就部署，沒有 rules 的新欄位在正式環境會被拒絕）；rules 變更要跑 `npm run test:rules` 並用兩個帳號實測。

## 不做

- 自訂分類的預算、收入預算、結轉、超支通知。
- 各分類預算顯示在群組頁與首頁徽章。
- 未設上限分類的支出彙總行（統計頁預算分頁只列有上限的分類）。
