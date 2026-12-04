# P7 逐項分帳（含收據辨識）

日期：2026-12-03　狀態：**第一、二階段都已實作（待實機驗收）**（版面示意 [`items-split.html`](../design/p7-mockups/items-split.html)；模型比較腳本 [`scripts/receipt-eval/`](../../../scripts/receipt-eval/README.md)）。分兩個階段：**第一階段手動逐項分帳**，**第二階段收據辨識**。第一階段上線、看到實際使用情況後，才決定要不要做第二階段。

目標：聚餐、旅遊這類「大家點的東西不同」的支出，可以對照收據逐項記錄、指定誰分攤，系統算出每人應付，不必再用「自訂金額」自己拆。

## 現況（2026-12-03 盤點）

- 一筆支出只能選一種分帳方式（均分、部分人、依份數、依比例、自訂金額），整筆套同一個比例。`computeSplits`（`src/utils/expenseHelpers.js`）算出 `splits`＝`{ uid: 原幣金額 }`，再由 `applyExchangeRate` 換成基準幣並處理尾差。
- 結算、餘額、統計（`computeGroupAggregates`）都只讀 `splits`，與分帳方式無關。**所以逐項分帳只需要在新增與編輯時算出 `splits`，結算與統計不用改。**
- 付款與分帳是兩組獨立資料：`payments`（誰付多少）、`splits`（誰該分攤多少）。多人付款（`multiPayer`）與「付款人不分攤」（`payerExcluded`）都已存在，與分帳方式無關。
- 表單 `ExpenseForm.jsx` 是一長串卡片，分帳卡片裡每種方式都是「一列一個人」，放不下「品項 × 人」的矩陣。
- 已有收據圖片上傳（`receipts/{groupId}/{expenseId}/…`，客戶端壓成 1200px、約 0.3MB，`storage.rules` 限成員、5MB）。目前只是附件，沒有辨識。
- 群組帳目的 rules 只檢查「是成員」（信任模型，見 `docs/guides/operations.md`），不驗證欄位，**新增欄位不需要改 rules**。

## 已決定

| 項目 | 決定 |
|---|---|
| 版面 | **以品項為中心**：每項一張小卡（名稱、金額、成員頭像標籤，點頭像切換誰吃）。選「逐項」後，表單的分帳卡片只顯示每人小計與「編輯品項」按鈕，**按下去開全螢幕的品項編輯頁**。一般均分等原有方式的表單完全不變 |
| 總額 | 逐項模式下，金額欄**唯讀**，由「品項加總＋稅金與服務費」自動算出（避免兩個來源互相矛盾） |
| 稅金與服務費 | 預設**依各人品項小計比例分攤**，可切換成平均分 |
| 多人付款 | 與逐項分帳互相獨立，沿用現有的多人付款開關；付款加總要等於品項算出的總額，對不上時標紅提醒 |
| 範圍 | 只有「支出」（`kind === 'expense'`）；收入、贊助不做逐項 |
| 每個品項各自有付款人 | **不做**。多人付款已能涵蓋（A 付 4,500、B 付 1,200 各填各的），結算結果相同 |
| 收據辨識 | 放第二階段；辨識結果只是「預先填入品項」，使用者一律確認、可修改，不自動採信 |

## 資料結構

支出文件新增（只有 `splitType: 'items'` 的支出才有，其他支出不變）：

| 欄位 | 說明 |
|---|---|
| `splitType` | 新增一種：`items`（`SPLIT_TYPES` 加 `{ key: 'items', labelKey: 'split.items' }`） |
| `items` | `[{ name, amount, uids: [uid, …] }]`，金額為**原幣**；`uids` 為分攤這項的成員（至少一人）。上限 50 項、名稱最長 30 字 |
| `fee` | `{ amount, mode: 'proportional' \| 'equal' }`，稅金與服務費合計（原幣）。沒有就不存 |
| `splits` | 照舊，由 `computeItemSplits` 算出；結算只讀這個 |
| `amount`／`originalAmount` | 照舊，值為品項加總＋`fee.amount` |

### 計算規則（`computeItemSplits`，放在 `expenseHelpers.js`）

1. 每一項的金額平均分給該項的 `uids`（取到小數兩位），尾差（分不盡的幾分錢）給該項 `uids` 中**成員順序最前**的人，使每項分完的加總等於該項金額。
2. 各人品項小計＝各項分得的金額加總。
3. `fee`：`proportional` 依各人品項小計占品項總額的比例分；`equal` 平均分給**有分到任何品項**的人。尾差給品項小計最大的人，使加總等於 `fee.amount`。
4. 各人應付＝品項小計＋稅服務費。**加總必須剛好等於總額**（單元測試要驗證），再交給既有的 `applyExchangeRate` 轉基準幣並處理匯率尾差。
5. 「付款人不分攤」開啟時，付款人在每項的頭像不能選（灰色）。沒有任何品項的人，`splits` 不放他。

### 編輯與顯示

- `EditExpensePage` 要能從 `items`、`fee` 還原；編輯時改成別的分帳方式，`items` 與 `fee` 要清掉（用 `deleteField`），避免殘留。
- 其他讀 `splitType` 的地方都要處理 `items`：`ExpenseDetailPage`（詳情頁顯示品項清單與每人小計）、`csvExport.js`（分帳方式欄顯示「逐項」；品項明細是否匯出另議，第一階段先不匯出）、`SPLIT_LABEL` 與 i18n。
- 匯入個人記帳的群組同步（`GroupImportDialog` 等）用的是 `splits`，不受影響，要實測確認。

## 第一階段：手動逐項分帳

### 版面與流程

見示意圖的四個畫面：

1. **新增／編輯支出**：頂部藍色區域有「一般／逐項」切換（`SplitModeToggle`，只有支出）。切到逐項後，表單改成：金額欄與計算機、「分帳方式」卡片整個隱藏，只留幣別；多一張「逐項分帳」卡片，顯示合計、每人小計與「編輯品項（N 項）」按鈕，放在名稱／幣別卡片之後、「誰付錢」之前。切回一般會回到原本的金額與分帳方式。
2. **全螢幕品項編輯頁**（新元件 `ItemsEditorSheet`，要接 `BackClose`，返回鍵只關這一頁）：品項卡片列表、「＋新增品項」、底部固定的合計列（品項小計、稅服務費、合計）與「完成」。
3. 品項頁往下（或點合計列）展開**稅金與服務費**（金額、依比例／平均分）與**每人應付**；各人加總與合計不符時標紅。
4. **多人付款**打開時，付款卡片的加總檢查改用品項算出的合計。

新增品項的預設分攤對象：全員（排除「付款人不分攤」的付款人）。

### 工作項目

- [x] `src/config/expenseForm.js`：`SPLIT_TYPES` 加 `items`；i18n 加 `split.items`、品項頁文字、`detail.split.items`、`csv.split.items`（中英文）。
- [x] `src/utils/expenseHelpers.js`：`computeItemSplits`、品項與總額的驗證（每項至少一人、金額大於 0、名稱非空、上限）。
- [x] `src/components/ItemsEditorSheet.jsx`：品項編輯頁（接 `BackClose`、鎖背景捲動、用 `var(--cs-*)` 色彩變數）。
- [x] `ExpenseForm.jsx`：選「逐項」時的摘要卡片與金額欄唯讀。
- [x] `AddExpensePage.jsx`、`EditExpensePage.jsx`：品項狀態、驗證、寫入 `items`／`fee`／`splits`、編輯還原、換分帳方式時清除。
- [x] `ExpenseDetailPage.jsx`、`csvExport.js`：顯示與匯出。
- [x] 測試：`expenseHelpers.test.js`（見下）、`csvExport.test.js`。
- [x] 文件：`docs/guides/data-model.md`（欄位表，已更新；README 為宣傳文案，不列細項功能）、本檔與 `specs/README.md` 的狀態。
- [x] 不需要改 `firestore.rules`（信任模型），但要在文件註明。

### 驗收

1. `npm run lint`、`npm test`、`npm run build` 通過。
2. 單元測試：
   - 各人應付加總＝總額（含無法整除的情況：100 分 3 人、多項 × 多人、稅服務費 10%）。
   - 單項只有一人、全員、部分人。
   - `proportional` 與 `equal` 兩種稅服務費。
   - 外幣（JPY）搭配 `applyExchangeRate`，基準幣加總仍等於總額。
   - 付款人不分攤、有人沒分到任何品項。
3. 手機實測：新增、編輯（還原後再存結果不變）、改成別的分帳方式、多人付款加逐項、返回鍵只關品項頁、結算頁金額正確、詳情頁與 CSV。
4. 一般均分等既有分帳方式的新增與編輯**完全不受影響**（回歸）。

## 第二階段：收據辨識

在品項編輯頁加「拍收據帶入」。**前置**：已用 [`scripts/receipt-eval/`](../../../scripts/receipt-eval/README.md) 實測並選定引擎（見〈引擎與費用〉），上線前補測台灣收據。

### 流程

1. 使用者在品項頁按「拍收據帶入」→ 用 `<input type="file" accept="image/*">` 開**手機內建相機或相簿**（不是網頁內的即時相機：網頁拿不到手機的自動對焦，QR 掃描就遇過對焦問題，系統相機沒有這個問題）。
2. 客戶端縮圖到長邊約 1600～2000px 再上傳（比現行收據附件的 1200px 大，小字才讀得出來；附件仍用原本的版本）。
3. 雲端函式 `parseReceipt` 通過〈防濫用〉的各關卡後呼叫視覺模型，回傳 `{ merchant, date, currency, items[{ name, nameZh, quantity, amount }], subtotal, tax, serviceFee, total }`（`name` 是收據原文，`nameLocal` 是翻成 App 目前語言（zh-TW／en，前端送 `lang`）的名稱，`category` 是推測的類別（限 `DEFAULT_CATEGORIES`，其餘為 null），翻譯只當輔助顯示，使用者可改）。結帳「合計」之後的點數回饋、付款方式等不算品項。
4. 前端把結果**預先填入**品項與稅服務費，使用者逐項確認、修改。
5. **一致性檢查**：品項加總（加稅與服務費）與收據總計差距超過 1 元或 1% 時，標紅提醒「可能漏讀或讀錯」。
6. 辨識失敗、逾時或次數用完時，回到手動輸入，不影響記帳。

### 引擎與費用（2026-12-03 已決定）

- **引擎：Gemini Developer API，由雲端函式呼叫，用 `gemini-3.5-flash-lite`**。已用 `scripts/receipt-eval` 實測 5 張日文收據（含「合計後的還元不算品項」規則與品名繁中翻譯），結果符合預期；上線前仍要補台灣收據與手寫、褪色的樣本再測一輪。
- **不使用 Firebase AI Logic**（控制台的服務）：它的用途是前端直接呼叫模型，只驗 App Check、不驗登入，也做不到「每人每月次數」，所以不符合下面的防濫用要求。若已啟用，請見〈上線前設定〉。
- 金鑰存 Secret Manager（比照 `LINE_CHANNEL_SECRET`），不放前端。函式需 Blaze 方案，專案已是。
- **必須用「有開帳單的付費金鑰」**：Gemini API 的免費層，Google 可能把內容用於改進產品；收據含消費資料，不可用免費層。實際條款上線前要重新確認。**這把金鑰要專用**，不要沿用本機跑測試腳本的那把。
- 費用：實測每張約 US$0.001（單價 US$0.30／2.50 每百萬 token 是**未經官方確認**的整理值，以官方價格頁為準），1,000 次約 US$1，加上翻譯欄位會再多約三成。**成本不是主要障礙，濫用與準確度才是。**
- 不採用瀏覽器端 OCR（tesseract.js）：中文熱感紙效果差、套件很大、還要自己寫解析。

### 防濫用（上線前必備，不是之後再補）

雲端函式 `parseReceipt`（`asia-east1`，callable）依序通過下列關卡，任一關失敗就不呼叫模型：

1. **App Check 強制**：只對這支函式開 `enforceAppCheck`，並啟用單次 token 防重放。既有的 Firestore／Storage 仍維持「先觀察、不強制」（見 `operations.md`）。
2. **正式登入**：必須是已登入、非訪客的帳號。訪客一律拒絕。
3. **每人額度**：每日 10 次、每月 100 次（初定，可調）。以 Firestore 交易式計數，**先扣額度再呼叫模型**，函式端失敗（模型逾時、5xx）才退還；使用者端取消不退。
   - 計數文件放新集合（例如 `aiUsage/{uid}`），`firestore.rules` 對客戶端全拒，只有 Admin SDK 能讀寫。
   - **失敗時拒絕（fail-closed）**：既有的 `rateLimit.js` 是「失敗放行」，因為它保護的是登入；這裡保護的是花費，計數壞了就不能呼叫模型。所以不能直接沿用 `checkRateLimit`，要另寫。
   - 額度結構預留**餘額**概念：`每月免費額度 + 儲值點數`。儲值付費功能不在本項目，但資料結構不要寫死成「只有次數上限」。
4. **全站每日總量上限**（斷路器）：初定每日 500 次，到上限就全站暫停辨識。防的是大量註冊帳號輪流刷。
5. **輸入限制**：圖片格式只收 jpeg／png／webp，上傳大小上限（初定 2 MB，縮圖後正常遠低於此），拒絕過大請求。
6. **輸出驗證**：模型回傳一律視為不可信資料。用 `responseSchema` 強制格式（同時改善偶發的 JSON 壞掉），伺服器再驗型別、金額範圍、品項數量上限與字串長度，不合格式就回傳失敗並退還額度。收據上的文字可能含惡意指令，所以辨識結果只能「預先填入」，使用者確認後才寫進帳目。
7. **函式層級**：`maxInstances`、逾時、Google Cloud 預算警示與 API 額度上限。
8. **隱私**：圖片只在記憶體中經手，不存 Storage 與 Firestore；記錄只留 uid、token 數與估算費用，不記圖片與辨識內容。使用者選擇附上收據時，才走現有的收據儲存。
9. **隱私權政策要補一句**「收據圖片會傳送給第三方 AI 服務辨識」，並確認該服務的付費層條款（是否用於訓練、保留多久）。P21 的 Google OAuth 審核已通過，政策已於 2026-12-03 更新。

### 上線前設定（外部，非程式）

- [ ] **App Check 註冊網頁應用程式**：目前尚未註冊。程式碼用的是 reCAPTCHA **v3**（`ReCaptchaV3Provider`），所以到 [reCAPTCHA 管理頁](https://www.google.com/recaptcha/admin) 建 v3 金鑰（網域：`catkeeper.org`、Firebase 預設網域、`localhost`），在 Firebase App Check 選 reCAPTCHA v3 填入密鑰，並把網站金鑰設進 GitHub secret `VITE_APPCHECK_SITE_KEY`，重新部署。若改用控制台預設的 Enterprise（Fraud Defense），要改成 `ReCaptchaEnterpriseProvider`，且計費方式不同，不建議。
- [ ] 註冊後 **只看 metrics，不對 Firestore／Storage 強制**；只有 `parseReceipt` 一開始就強制。
- [ ] 確認 LINE 內建瀏覽器等環境能取得 App Check token；取不到時辨識會被擋，使用者回到手動輸入，不影響記帳。
- [ ] 若控制台已啟用 **Firebase AI Logic**：它不會被用到。到 Google Cloud 控制台「API 與服務 → 憑證」檢查是否多了一把自動建立的 Gemini API 金鑰，沒在使用就刪除；是否要停用該 API，確認沒有其他用途再決定。
- [ ] 建立專用的付費 Gemini 金鑰，存進 Secret Manager；Google Cloud 設每月預算警示與 Gemini API 的額度上限。

### 工作項目

- [ ] 補測：台灣收據、手寫、褪色，必要時挑幾張寫標準答案；結論補進本檔。
- [x] `functions/`：`parseReceipt`（登入與非訪客驗證、App Check 強制、額度、全站上限、輸入與輸出驗證、`responseSchema`、Secret），單元測試（額度扣還、fail-closed、回傳驗證、數字檢查）。
- [x] `firestore.rules`：新增用量集合並全拒客戶端，附規則測試。
- [x] 前端：入口、縮圖上傳（未存原文 `origName`，只填繁中翻譯）、載入與失敗狀態、額度用完提示、預先填入（含原文與繁中翻譯）、一致性提示。
- [x] 隱私權政策（`public/privacy.html`，2026-12-03）；[ ] 條款若需更新再補；[x] `docs/guides/operations.md`（App Check、Secret、預算警示、額度設定）。
- [ ] 驗收：真實收據實測；訪客被擋；未帶 App Check 被擋；額度用完與全站上限；計數失敗時拒絕；惡意文字不會影響其他欄位；雲端成本與預算警示。

## 第三階段（視需求，不排程）

品項名稱納入群組搜尋（`matchExpense`）、常用品項、CSV 匯出品項明細、品項層級的付款人。

## 風險與注意

- **表單複雜度**：新增表單已經很長，逐項要用獨立的全螢幕頁，避免讓一般均分更難操作。
- **尾差**：品項、稅服務費、匯率三層四捨五入，要靠單元測試保證「各人加總＝總額」。
- **編輯相容**：舊版 App 或舊資料讀到 `splitType: 'items'` 時，沒有對應顯示文字會直接顯示 `items`；上線前所有讀 `splitType` 的地方都要處理。
- **辨識不準**：一律人工確認；不要在提示文字裡暗示「已自動算好」。
- **成本與濫用**：辨識是唯一會產生持續費用的功能，次數限制與預算警示要在上線前就位。

## 與其他項目的關係

- [P21](2026-11-30-p21-custom-domain-oauth-backlog.md)：審核已通過，隱私權政策已更新。
- [P9 重複性支出](2026-11-14-p9-recurring-expense-backlog.md)：重複支出若要支援逐項，要沿用同一組欄位。

## 折扣處理（2026-12-04 決議）

- 辨識：折扣行回傳負數並標 `appliesToPrevious`；雲端 `sanitizeReceipt` 把「緊接在商品下方、且扣完仍大於 0」的折扣併入該商品，其餘加總成 `discount`（整單折扣）。輸出的 `items` 一律是正數。
- 表單：`feeAmount = 稅金 + 服務費 − 整單折扣`，可為負數（資料欄位 `fee.amount` 允許負值，沿用比例／平均分攤）。欄位標籤合併為「稅金／服務費／折扣」，暫不拆獨立折扣欄。
- 檢查：`validateItems` 在 `fee` 為負時用 `computeItemSplits` 驗證沒有人扣完小於 0。
- 不做：個別品項的負數金額（只有指定的人享有折扣，除了「商品底下的折扣」已併入商品之外）。
