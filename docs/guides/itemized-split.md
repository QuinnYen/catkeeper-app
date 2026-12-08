# 逐項分帳與收據辨識

聚餐、旅遊這類「大家點的東西不同」的支出，可以對照收據逐項記錄、指定誰分攤，系統算出每人應付。收據辨識（`parseReceipt`）是選用的輔助：拍照後預先填入品項，使用者一律確認、可修改。維運設定（Secret、App Check、額度、預算）見 [安全與維運](operations.md) 的「收據辨識」。

## 運作方式

- 一筆支出（只有 `kind === 'expense'`，收入與贊助沒有）可選分帳方式「逐項」（`splitType: 'items'`）。結算、餘額、統計只讀 `splits`，與分帳方式無關，所以逐項只需要在新增與編輯時算出 `splits`。
- 選「逐項」後，表單的金額欄唯讀，總額＝品項加總＋稅金／服務費／折扣；分帳卡片只顯示每人小計與「編輯品項」按鈕，品項在全螢幕的 `ItemsEditorSheet` 編輯（接 `BackClose`，返回鍵只關這一頁）。
- 多人付款（`multiPayer`）、付款人不分攤（`payerExcluded`）與逐項互相獨立；付款加總要等於品項算出的總額。**不做**每個品項各自的付款人（多人付款已能涵蓋）。
- `firestore.rules` 對群組帳目只檢查成員身分（信任模型），新增欄位不需要改 rules。

## 資料結構

只有 `splitType: 'items'` 的支出才有下列欄位：

| 欄位 | 說明 |
|---|---|
| `items` | `[{ name, amount, uids }]`，金額為原幣；`uids` 為分攤該項的成員（至少一人）。上限 50 項（`ITEMS_MAX`）、名稱最長 30 字（`ITEM_NAME_MAX`） |
| `fee` | `{ amount, mode: 'proportional' \| 'equal' }`，稅金、服務費與折扣的合計（原幣，**可為負數**＝整單折扣）。0 或沒填就不存 |
| `splits` | 由 `computeItemSplits` 算出，結算只讀這個 |
| `amount`／`originalAmount` | 品項加總＋`fee.amount` |

編輯時改成別的分帳方式，`items`、`fee` 用 `deleteField` 清掉。

## 計算規則（`computeItemSplits`，`src/utils/expenseHelpers.js`）

全程以「分」計算。

1. 每項金額平均分給該項的 `uids`，尾差給成員順序最前的人。
2. 各人品項小計＝各項分得金額加總。
3. `fee` 依 `mode`：`proportional` 依各人小計比例，`equal` 平均分給有分到品項的人；尾差給小計最大的人。負的 `fee`（折扣）同樣處理。
4. 各人應付＝小計＋`fee` 分攤，加總剛好等於總額（有單元測試），再交給 `applyExchangeRate` 轉基準幣。
5. `validateItems`：每項名稱非空、金額大於 0、至少一人、不超過上限；`fee` 為負時試算，任何人扣完小於 0 就回 `fee` 錯誤。

## 收據辨識

### 流程

1. 逐項卡片最上方的 `ReceiptScanButton`（訪客與未設定 `VITE_TOKEN_EXCHANGE_URL` 時不顯示）。單一 `<input type="file" accept="image/*">`、不加 `capture`，由系統決定拍照或相簿；不用網頁內即時相機（拿不到手機自動對焦）。
2. `receiptApi.js` 縮到長邊 1600px、約 1MB 內的 JPEG，連同 App 語言 `lang` 送到 `parseReceipt`，帶 `Authorization`（登入 ID token）與 `X-Firebase-AppCheck`。
3. 雲端函式（`functions/receiptScan.js`）呼叫 Gemini，`sanitizeReceipt` 整理成固定格式後回傳。模型輸出一律視為不可信：欄位驗證、字串截短、金額限範圍。
4. `receiptImport.js` 轉成表單：填入品項與 `fee`，並以 `planScanFields` 決定上方欄位；成功後自動開品項編輯頁，頂端提示卡列出填了什麼與需要檢查的地方。
5. 已有品項時先確認是否取代；辨識失敗、額度用完、逾時都留在原頁顯示錯誤，不影響手動記帳。

### 填入規則

- **項目名稱**：只在空白時填店名（截到 20 字）。
- **日期**：新增頁才換；收據日期有效、不是未來、與目前不同時換，保留時間部分。
- **幣別**：新增頁才換；收據幣別在支援清單且不同時切換。
- **類別**：新增頁才換；只接受 `DEFAULT_CATEGORIES` 內的類別（雲端的 `RECEIPT_CATEGORIES` 要與前端一致），自訂類別編輯中不動。
- **品項名稱**：`nameLocal` 是翻成 App 目前語言（zh-TW／en，其他退回繁中）的名稱，原文 `name` 不存。
- 編輯頁（`scanOverwriteDateCurrency={false}`）只填空白的項目名稱。

### 折扣與差額

- 折扣行以負數回傳並標 `appliesToPrevious`。雲端 `sanitizeReceipt` 把「緊接在商品下方、扣完仍大於 0」的折扣併入該商品（`mergedDiscounts` 計數），其餘加總成整單折扣 `discount`；輸出的品項一律為正數。
- 前端 `feeAmount ＝ 稅金 ＋ 服務費 － 整單折扣`（可為負，依品項比例分攤）。欄位標籤合併為「稅金／服務費／折扣」。
- **差額以收據總計為準**：品項加稅服務費與收據總計差距超過 max(1 元, 1%) 時，把差額併進 `feeAmount`，讓合計等於收據總計，提示卡寫「已依收據總計多調整 ¥X」（可能是免稅、含稅價與未稅價混印等收據上沒列成明細的調整，例如日本免稅收據）。收據沒有總計、或總計不是正數時不調整。
- 限制：優惠券只對部分品項有效、或混印的含稅價只屬於某個人時，併入的差額仍依比例分攤到所有人，使用者要自行改該品項金額。

### 引擎與費用

- Gemini Developer API，由雲端函式呼叫，模型 `gemini-3.5-flash-lite`（`RECEIPT_MODEL`）。金鑰放 Secret Manager，必須是有開帳單的付費金鑰（免費層的內容可能被用於改進產品，收據含消費資料不可用）。
- 不使用 Firebase AI Logic（前端直連模型、只驗 App Check、無法做每人每月額度）；不使用瀏覽器端 OCR（中文熱感紙效果差、套件大）。
- 實測每張約 US$0.001（單價為估算值，以官方價格頁為準），成本不是主要障礙，濫用與準確度才是。
- 評估過程用過的模型比較腳本已刪除（想重跑可從 git 歷史找 `scripts/receipt-eval/`）。

### 防濫用（細節與設定見 operations.md）

登入且非訪客 → App Check → 圖片檢查 → 先扣額度（免費每人每日 10 次、每月 100 次，付費用戶每日 50 次、每月 500 次，全站每日 500 次，計數失敗就拒絕）→ 呼叫 Gemini → 輸出整理。模型端錯誤才退還額度。`aiUsage/*` 客戶端全拒。圖片只在記憶體經手，log 不記圖片與內容。

## 已知限制與刻意不做

- 辨識準確度：一律人工確認；提示文字不暗示「已自動算好」。日本收據實測良好，台灣收據、手寫、褪色的樣本沒有系統性測過。
- 折扣只能整單比例攤，或併入緊鄰的上一個商品；不支援「折扣只給指定的人」。
- 品項層級的資料沒有進 CSV 匯出，也不納入群組搜尋。
- 不排程的想法：品項名稱納入搜尋（`matchExpense`）、常用品項、CSV 匯出品項明細、品項層級的付款人。
