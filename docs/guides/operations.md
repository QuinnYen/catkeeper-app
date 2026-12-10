# 安全與維運

上線時已做的防護，以及之後修改時要注意的地方。

## 存取控制

- **Firestore / Storage rules 是唯一的存取防線**（`firestore.rules`、`storage.rules`）。改 rules 後請用兩個帳號實測：加入、退出、建立者移除成員、改暱稱，以及訪客加入與認領。
- 群組成員名單只能減少一人（本人退出，或建立者移除他人）；新增成員只能由本人加入，或由成員新增虛擬成員，上限 50 人。
- 群組預算 `budget` 所有成員都能設定、修改或清除（2026-12-08 起；之前只有建立者），寫入時驗證結構（`amount` 為 0 到 1e12 之間的數字、`period` 為含 `type` 字串的 map、選填的 `byCategory` 是 map，鍵限定 8 個內建支出分類代碼、每個值是 0 到 1e12 之間的正數、沒有其他欄位；rules 沒有迴圈，所以分類鍵不開放自訂文字）；一般記帳更新不夾帶 `budget` 時不受影響。建立者離開時 `createdBy` 轉給繼任者，刪除群組與移除成員的權限跟著轉移。
- **rules 自動化測試**：`npm run test:rules`（需要 Java）以 `--project demo-catsplit` 啟動 Firestore 模擬器並執行 `firestore-tests/*.mjs`，目前涵蓋預算權限與一般記帳、加入群組、新增虛擬成員、儲蓄目標、個人帳本（`ledger.rules.mjs`）。會使用 8080 埠，**執行前先關閉 `npm run emulators` 或其他模擬器**。兩個帳號的手動實測仍要做。**帳號合併的 Firestore 整合測試**用 `npm run test:merge`（同樣需要 Java 與模擬器，`functions/emulator-tests/`），涵蓋群組搬移、轉帳自付、個人資料搬移、重試安全與預覽；它與 `test:rules` 都用 8080 埠，不能同時執行。**身分綁定與合併的端到端測試**用 `npm run test:e2e`（`functions/emulator-e2e/`，從 HTTP 端點走完整流程），需要含 functions 的模擬器與假驗證預載檔，做法見下方「本機模擬器跑雲端函式」；它會先清空 Firestore 與 Auth 模擬器的資料。
- **收款方式**（`users/{uid}/paymentMethods`）：**只有本人能讀寫**，訪客不能寫。別人要看公開顯示的，走雲端函式 `getPayeeMethods`（驗證同一個群組後代讀），見[收款方式](payment-methods.md)。
- **收據圖片受 rules 保護**：Firestore 只存 `receiptPath`（Storage 路徑），顯示時用 `getBlob()` 以登入身分下載。**不要改回 `getDownloadURL()` 並存進資料庫**，帶 token 的網址會繞過 rules，任何拿到網址的人都能看。群組封面仍使用帶 token 的網址（敏感度低）。

## Storage CORS

`getBlob()` 需要 bucket 設定 CORS，設定內容在 `scripts/storage/storage-cors.json`，不會隨部署更新，需手動套用：

```bash
gcloud storage buckets update gs://catsplit-app.firebasestorage.app --cors-file=scripts/storage/storage-cors.json
```

## 匯出 CSV（`exportCsv`）

CSV 內容由前端的 `src/utils/csvExport.js` 組出：明細（支出、收入、轉帳）加彙總（群組總額與「我」的收支），金額一律是群組基準幣。

LINE 內建瀏覽器無法下載 blob，所以在 LINE 裡匯出時：前端把 CSV 傳給 `exportCsv`，函式驗證登入與群組成員身分（個人帳本則驗證帳本屬於本人）後存到 Storage 的 `exports/`，回傳 **5 分鐘有效的簽名網址**（只收 CSV，上限 100 萬字元；JSON 帳本備份已於 2026-12 移除），LINE 內無法從網頁開啟外部瀏覽器（`liff.openWindow` 實測無效），所以前端自動複製這個網址並用彈窗提示，由使用者貼到手機瀏覽器的網址列下載；無法自動複製時改用輸入框顯示網址。一般瀏覽器仍直接下載，不經過函式。

首次部署前要手動設定兩件事（不會隨部署更新）：

1. **簽名權限**：函式用執行時的服務帳號簽網址，該帳號需要「Service Account Token Creator」，並啟用 IAM Service Account Credentials API。

   ```bash
   gcloud services enable iamcredentials.googleapis.com --project=catsplit-app
   SA=$(gcloud projects describe catsplit-app --format='value(projectNumber)')-compute@developer.gserviceaccount.com
   gcloud iam service-accounts add-iam-policy-binding $SA      --member="serviceAccount:$SA" --role=roles/iam.serviceAccountTokenCreator --project=catsplit-app
   ```

2. **自動清除**：`exports/` 底下的檔案 1 天後刪除（設定在 `scripts/storage/storage-lifecycle.json`）。這個指令會**取代整個 bucket 的生命週期設定**，目前沒有其他規則。

   ```bash
   gcloud storage buckets update gs://catsplit-app.firebasestorage.app --lifecycle-file=scripts/storage/storage-lifecycle.json
   ```

`storage.rules` 沒有 `exports/` 的規則，所以前端無法直接讀寫，只有函式（Admin SDK）能存取。

## 本機模擬器跑雲端函式

`npm run emulators` 只啟動 auth、firestore、storage，不含 functions。要實測登入、訪客、認領等雲端函式，另外啟動含 functions 的模擬器。LINE 與 Google 的驗證都需要連外，所以預載 `functions/scripts/emulator-mocks.mjs` 假冒它們：`verifyLiffToken` 的假 `idToken` 直接當成 LINE userId（例如 `U` 加 32 位十六進位）；`authExchange` 的假 `idToken` 直接當成 Google 的 sub（例如 `1122`），以 `bad` 開頭的會模擬驗證失敗。這個檔案只在本機以 `NODE_OPTIONS` 預載，不會被部署使用。

PowerShell，在專案根目錄：

```powershell
# 一次性：建立假的 secret（已被 .gitignore 的 *.local 排除，不會提交）
Set-Content functions/.secret.local "LINE_CHANNEL_SECRET=dummy"

# 啟動（路徑改成你的專案絕對路徑）
$env:NODE_OPTIONS = "--import file:///C:/path/to/catsplit-app/functions/scripts/emulator-mocks.mjs"
firebase emulators:start --only auth,firestore,functions,storage --project demo-catsplit
```

函式網址為 `http://127.0.0.1:5001/demo-catsplit/asia-east1/<函式名>`，例如 `verifyLiffToken`、`guestLogin`。Firestore 觸發器（訪客 Auth 清理）也會一併載入。需要 Java、Node 22，且 8080、9099、5001 埠不能被占用（執行 `npm run test:rules` 前要先關掉）。

## 群組彙總檢查與修復

群組文件上的彙總（`totalAmount`、`totalExpenses`、`totalIncome`、`incomeCount`、`memberBalances`、`memberExpenseCounts`，以及分類預算用的 `categoryTotals`：各內建支出分類的加總，自訂分類與收入不計）由客戶端新增帳目時用 `increment` 更新、編輯與刪除時整批重算，真正的來源是三個子集合的全部帳目（見 [`data-model.md`](data-model.md) 第 3 節）。**餘額對不上、或懷疑資料有問題時，用這個工具比對。**

到 GitHub 的 **Actions** 頁面選 **Check group aggregates** → **Run workflow**（只能在 `main` 上執行）：

1. 預設是 **dry-run**：列出哪些群組對不上、差在哪個欄位與成員（存的值與重算值），不寫入任何資料。結果在這次執行的 Summary。
2. 確認無誤後，勾選 **apply** 再執行一次，才會把重算的值寫回。也可以在 **group** 欄填一個群組 id，只處理那個群組。
3. 可重複執行。寫回時以讀到的版本為前提：掃描與寫入之間群組被改過（有人剛記帳）就跳過那個群組，結果會標示 `changed`，再跑一次即可，不會蓋掉剛新增的帳目。

重算用客戶端同一份 `computeGroupAggregates`（`src/utils/expenseHelpers.js`），所以工具和 App 的算法不會分歧。金額與餘額寫回時取到分。差異容忍 0.005（浮點誤差不算）；沒存的欄位視為 0。

**寫回前請先把 dry-run 的 Summary 存下來**（裡面有每個欄位修復前的值），需要還原時有依據。工具只會改這七個欄位，不動成員、名稱、預算等。舊群組沒有 `categoryTotals`，第一次 apply 會把它補上（dry-run 會把有內建分類帳目的舊群組都列出來，這是預期的）。

本機對模擬器執行（先 `$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"`）：

```powershell
cd functions
node scripts/check-aggregates.mjs --project demo-catsplit
```

測試：純函式 `functions/aggregates.test.js`（`npm test`）、Firestore 整合測試 `functions/emulator-tests/aggregateCheck.mjs`（`npm run test:merge`，含「寫入前被改過就跳過」）。

## 已完成的一次性遷移（歷史紀錄）

2026-11-23 做過兩次一次性的資料遷移，**已全部完成並驗證，相關程式已移除**（需要時可從 git 歷史取回，commit `00e87f3` 有完整的腳本、工作流程與測試）：

- **補齊 `identities` 對照項**：為既有的 LINE 使用者補上對照項（當時 5 筆）。
- **舊 LINE uid 轉成內部 uid**：6 位舊使用者（uid 就是 LINE userId）的群組、帳目、個人資料、對照項全部轉成 `u_` 開頭的內部 uid，轉移前有備份，轉完用群組彙總檢查驗證餘額沒變。

現在所有帳號 uid 都是 `u_` 開頭（訪客是 `p_`），沒有以 LINE userId 當 uid 的帳號，登入時對照表沒有項目就是全新的使用者。

## 帳號綁定與合併（維運）

端點與流程見[身分與訪客](identity-and-guests.md)。維運時要知道的事：

- **進行中或卡住的合併**：Firestore Console 的 `merges/{id}`，`state` 不是 `done` 就是還沒完成。使用者用同一個 `mergeId` 再按一次確認就會從斷點繼續（`failedGroups` 有值代表哪些群組失敗）；`lease` 有值且 `untilMs` 在未來，代表上一次還在執行，約 6 分鐘後可重試。`error` 欄位是上一次失敗的原因。
- **備份**：`mergeBackups/{mergeId}`，子集合 `groupDocs`（被併入帳號所在群組的改動前內容，含會被刪除的自付轉帳）、`personal`（個人資料）、`keepOverwritten`（被覆蓋的保留帳號文件）；meta 的 `dropIdentities`、`dropUserDoc` 是被併入帳號的對照項與 `users` 文件。保留 30 天。**沒有一鍵還原**，要還原就依內容用腳本寫回。
- **自動清除**：`.github/workflows/purge-merge-backups.yml` 每天 19:37（UTC）執行，刪除過期的 `merges`、`mergeBackups`（含子集合）與一次性連結碼 `linkCodes`。到 Actions 頁面可手動執行，預設 dry-run，勾選 `apply` 才真的刪；腳本是 `functions/scripts/purge-merge-backups.mjs`。進行中的合併不會被刪。`executeMerge` 每次也會順便清幾筆當備援。
- **Cloud Scheduler 排程函式**：原本刻意避免（部署需要額外啟用 API 與權限，失敗會連帶讓其他函式部署失敗）；2026-12 為了雲端備份（`driveBackupDaily`）才引入，部署用的服務帳號需有 Cloud Scheduler 管理員角色，已補上。其他定期工作仍用 GitHub Actions。
- **雲端備份的前置設定**：Drive API 與 Cloud Scheduler API 已啟用、OAuth 同意畫面加 `drive.appdata` 並發布為正式版、密鑰 `GOOGLE_OAUTH_CLIENT_SECRET` 存入 Secret Manager（步驟見 `docs/guides/gcp-drive-backup-setup.md`）。
- **同時合併的限制**：同一對帳號固定同一份 `merges` 紀錄；任一帳號有進行中的其他合併時，新的預覽會被拒絕。這個檢查不是交易，兩個極短時間內同時開始的不同合併理論上可能都通過，因為兩個預覽都需要使用者本人通過兩邊驗證，風險很低。
- **憑證驗證**：Google ID token 簽發 10 分鐘內才接受；呼叫者本身的 session 只要是有效的 Firebase ID token（不另外要求剛登入）。

### 綁定與合併的手動驗證（上線後第一次用之前）

合併會刪除一個帳號，**請先用兩個不重要的測試帳號走一遍**（例如一個全新的 LINE 帳號加一個全新的 Google 帳號），確認每一步正常再用真實資料。真實的 LINE 與 Google 驗證只能在正式環境測。

1. **綁定（兩邊都是新帳號時直接綁定）**：用外部瀏覽器以 Google 登入（新帳號，設定暱稱）→ 設定頁「登入方式」→「綁定 LINE 帳號」→ LINE 授權後回到設定頁，應顯示「綁定完成」，清單有 LINE 與 Google 兩列。
2. **用任一種登入都是同一個帳號**：登出，分別用 LINE 與 Google 登入，群組與資料相同。
3. **解除綁定**：清單有兩列時才有「解除綁定」；解除其中一個後只剩一列、沒有解除按鈕。再綁定回來。
4. **合併**：準備兩個各自有資料的帳號（各建一個群組、記一筆帳；其中一個群組讓兩邊都加入更好），在其中一個帳號的設定頁綁定另一個。應進入「合併帳號」確認頁，檢查摘要數字、暱稱選項（兩邊暱稱要不同才會出現），確認合併後：
   - 若你目前登入的帳號被併入，畫面會自動換成合併後的帳號並回到設定頁（顯示「帳號合併完成」）。
   - 兩邊的群組、帳目、收款方式、儲蓄目標都在；兩個帳號互相的轉帳不見了，餘額沒變。
   - 被併入的帳號用原本的登入方式再登入，進的是合併後的帳號。
5. **備份**：Firestore Console 的 `mergeBackups/{id}` 有資料、`merges/{id}` 的 `state` 是 `done`。
5b. **LINE 內綁定 Google**：在 LINE 內的設定頁按「用 Google 綁定」，畫面應顯示「連結已產生」與「複製連結」。按「複製連結」後貼到手機瀏覽器（不限 Chrome）的網址列，顯示「正在登入…」後進入設定頁並提示「已用你的 LINE 帳號登入」，按 Google 按鈕完成綁定（瀏覽器沒登入 Google 就登入一次）；切回 LINE 後清單應出現 Google。同一個連結第二次開啟應顯示「無效或已經使用過」。
6. **刪除我的資料**：合併後的帳號刪除資料，`identities`、`merges`、`mergeBackups` 都應清空。

## 收據辨識（`parseReceipt`）

功能與資料說明見 [逐項分帳與收據辨識](itemized-split.md)，本節只放維運設定。

逐項分帳編輯頁的「拍收據帶入」呼叫 `parseReceipt`（asia-east1）：前端縮圖（長邊 1600px、約 1MB 內、JPEG）→ base64 → 雲端函式 → Gemini（`gemini-3.5-flash-lite`，REST）→ 整理後回傳品項。

- **關卡（依序）**：登入且非訪客 → App Check（`X-Firebase-AppCheck`，**只在這支函式內驗證**，不要對 Firestore／Storage 開強制）→ 圖片檢查（jpeg/png/webp、解碼後 ≤2MB）→ 先扣額度（計數失敗就拒絕）→ 呼叫 Gemini → 輸出整理（模型回傳視為不可信）。
- **額度**：每人每日 10 次、每月 100 次、全站每日 500 次，日／月界線用台灣時間（UTC+8）。計數存在 `aiUsage/u_{uid}` 與 `aiUsage/global`，rules 全拒絕客戶端，只有函式（Admin SDK）讀寫。額度數字在 `functions/receiptScan.js` 的 `LIMITS`（free）與 `PAID_LIMITS`（paid：每日 50 次、每月 500 次，全站每日上限相同），vip 以上不限，依權限選哪一組由 `scanLimitsFor` 決定。模型端錯誤（逾時、5xx）會退還額度；「讀不出內容」不退。
- **Secret**：`GEMINI_API_KEY` 放在 Secret Manager（不是 GitHub Secrets，也不能進前端建置）。換金鑰：`firebase functions:secrets:set GEMINI_API_KEY --project catsplit-app` 後重新部署函式。部署用的服務帳戶要有 Secret Manager 權限，宣告 `defineSecret` 但 Secret 不存在時整個 functions 部署會失敗。
- **App Check**：reCAPTCHA Enterprise（Google Cloud 的 Fraud Defense；傳統版 reCAPTCHA v3 已淘汰，Firebase 只剩這個選項），前端用 `ReCaptchaEnterpriseProvider`。site key 是 GitHub secret `VITE_APPCHECK_SITE_KEY`（前端公開值，金鑰網域要含 `catkeeper.org`），Firebase 控制台 App Check 的網頁應用程式要註冊成 Fraud Defense。本機開發用 debug token（主控台會印出，要到 Firebase 註冊）。
- **費用與監控**：log 只留 uid、token 用量與估算費用（`parseReceipt` 開頭的 JSON），不記圖片與辨識內容；單價 `MODEL_PRICE` 是估算，請對照官方價格頁。Google Cloud 要設預算警示與 Gemini API 配額上限作第二道保險。
- **隱私**：圖片只在記憶體經手，不存 Storage／Firestore；`public/privacy.html` 第 4 節已註明送交 Gemini 付費服務。

## Google 登入設定

Google 登入用 Google Identity Services 取得 ID token，由 `authExchange` 驗證，**不使用 Firebase Authentication 的 Google 提供者**，所以不需要在 Firebase Console 開啟 Google 登入，也不需要用戶端密鑰。

- **OAuth 用戶端 ID**：在 Google Cloud Console（專案 `catsplit-app`）→ API 與服務 → 憑證建立「網頁應用程式」類型的 OAuth 用戶端。用戶端 ID 不是機密，直接寫在 `functions/index.js` 的 `GOOGLE_CLIENT_ID` 與 `src/config/google.js`，兩處必須相同（後端用它當 audience 驗證 token）。
- **已授權的 JavaScript 來源**：`https://catkeeper.org`、`https://catsplit-app.firebaseapp.com`、`http://localhost:5173`（舊網域 `catsplit-app.web.app` 已清理，見下）；重新導向 URI 留空。
- **OAuth 同意畫面**：使用者類型「外部」，只用 `openid`、`email`、`profile`；**發布狀態必須是「正式版」**，停在「測試中」時只有手動加入的測試使用者能登入。
- 登入畫面在 LINE 內建瀏覽器不顯示 Google 按鈕（常被擋）。
- PR 預覽網址（`catsplit-app--pr-…web.app`）不在授權來源裡，而且預覽只部署 hosting，所以 Google 登入只能在合併部署後的正式網站實測。

## 綁定正式網域時要一起改

漏改會導致登入或收據載入失敗。

1. `functions/index.js` 的 `ALLOWED_ORIGINS`
2. `scripts/storage/storage-cors.json`，並重新執行上面的指令
3. LINE Developers 後台的 LIFF Endpoint URL 與 LINE Login Callback URL
4. Google Cloud Console 的 OAuth 用戶端「已授權的 JavaScript 來源」
5. Firebase Auth →「授權網域」、Firebase 網頁 API 金鑰（Cloud Console → API 與服務 → 憑證）的「HTTP 參照網址」限制、App Check（reCAPTCHA）的網域清單。**API 金鑰漏了會讓 `signInWithCustomToken` 回 403，Google 與 LINE 登入都失敗**
6. 接上自訂網域後要**重新部署一次**才會真的提供網站（接完直接開會顯示 Site Not Found）

## 備份與用量

- Firestore 已開啟時間點復原（PITR，保留 7 天）。**Storage 的收據圖片沒有備份**。
- Google Cloud 已設預算警示。
- **訪客 Auth 紀錄自動清理**：Firestore 觸發器 `cleanupGuestsOnGroupDelete`（群組被刪；同時補刪留下的子集合與 Storage 收據、封面，所以在 Console 手動刪群組文件也會清乾淨）與 `cleanupGuestsOnMemberRemoved`（成員離開 `members`）會刪除 `p_` 開頭訪客的 Auth 紀錄；LINE 使用者的 Auth 不會被這兩個觸發器動到。觸發器 region 設為 `asia-east1`，**必須與 Firestore 資料庫位置相同**，否則部署會失敗。`cleanupGuestsOnMemberRemoved` 在每次群組文件更新（含每筆記帳）都會執行一次，只在 `members` 有人離開時才會刪除。
- **UID 對照表 `users/{uid}`**：`lineLogin`、`verifyLiffToken` 每次登入會用 Admin SDK 寫入 `{ name, avatar, updatedAt }`，讓你在 Firestore Console 用 UID 反查是誰（Auth 的 Console 看不到 `displayName`）。rules 沒有開放這份文件（只開 `paymentMethods` 子集合），客戶端讀寫都被拒。`detachMember` 在 `deleteAccount` 成功後會一併刪除。App 快速登入路徑不會呼叫函式，所以要重新走完整登入才會更新。
- **身分對照表 `identities/{provider:subject}`**：`lineLogin`、`verifyLiffToken` 登入時用 transaction 查表，沒有項目就用新的內部 uid 建立；`identities`、`merges`、`mergeBackups` 客戶端讀寫一律被拒（`firestore-tests/identities.rules.mjs`）。補齊現有使用者見下方「身分對照表補齊」。
- **Google 登入 `authExchange`**：驗證 Google ID token（簽章與 audience）後，以 `identities/google:{sub}` 查表或建立內部 uid（`u_…`），發 custom token。查表與建立在 transaction 內，同一個 Google 帳號並行首次登入也只會有一個 uid；Google 沒有舊 uid 可沿用，所以查表失敗時直接回 500，不像 LINE 登入有退路。設定見下方「Google 登入設定」。
- **刪除帳號時清除對照項**：`detachMember` 在 `deleteAccount` 成功後，依序刪 Auth、`users/{uid}`、`identities`（`uid` 等於自己的所有項目）。對照項放在最後，因為先刪對照項再刪 Auth 若中途失敗，Google 使用者下次登入會被配到新的 uid，舊資料就找不回來。
- Cloud Functions（`lineLogin`、`verifyLiffToken`、`authExchange`、`listIdentities`、`bindIdentity`、`executeMerge`、`unbindIdentity`、`guestLogin`、`claimMember`、`detachMember`、`exportCsv`、`sharePage`）為公開端點，已設 `maxInstances: 5`。

## 群組固定項目（P9）

- **補入時機**：成員開啟群組頁時（`useGroupRecurringRun`，每個群組每次進入只自動補一次），沒有 Cloud Scheduler、沒有新增任何函式或公開端點。沒有人開啟群組就不會產生，這是已接受的取捨。
- **補入流程**（`src/utils/groupRecurring.js` 計畫與組裝、`groupRecurringRun.js` 寫入）：讀規則，算出每條啟用中規則漏掉的原定日期（一次最多 1,000 筆），每 200 筆一個 Firestore 交易：確認規則的 `generatedThrough` 沒變（別人已補過就放棄）、寫入帳目（id 固定，重複也不會多一筆）、用 `utils/groupWrites.js` 的增量更新群組彙總、推進 `generatedThrough`。兩個人同時開啟只會入帳一次（有模擬器測試）。
- **外幣**：補入當下取一次最新匯率，凍結在帳目上；**舊日期也用補入當下的匯率**（沒有歷史匯率來源），久沒開才補的規則會有這個誤差，使用者可編輯那一筆。取不到匯率時該條規則整批不補、下次再試，不寫入錯誤金額。
- **成員離開**：規則指定的分攤對象有人不在群組內時，補入改為均分給現有成員；付款人不在時記在規則建立者（還在的話）或第一位成員名下。規則列表會標示「成員已離開」。
- **uid 搬移**：`functions/migrate.js` 的 `MIGRATION_FIELDS.recurring` 讓訪客認領、成員搬移、退出轉訪客與帳號合併（含備份）一併搬移規則裡的 uid；刪除群組由 `recursiveDelete` 涵蓋。帳號合併預覽的受影響筆數沒有計入規則。
- **彙總增量**：新增帳目（手動與補入）共用 `src/utils/groupWrites.js`，測試確認逐筆累加等於 `computeGroupAggregates` 整批重算，所以 `check-aggregates` 不需要特別處理。
- **測試**：純函式 `groupRecurring.test.js`、`groupRecurringForm.test.js`、`groupWrites.test.js`、`recurrenceDates.test.js`；rules `firestore-tests/recurring.rules.mjs`；補入整合（同時補入、彙總一致、取不到匯率）`firestore-tests/groupRecurringRun.rules.mjs`；搬移與合併在 `functions/emulator-tests/`。
- **維運注意**：規則數上限只在前端；假日不調整（維持原定日期）；規則與前端同一次推 `main`，rules 先部署不影響舊版前端。

## 分帳計算

- 四捨五入的尾差歸最大出資者（不在分攤名單時歸第一位成員），確保各人份額總和等於總額。邏輯在 `applyExchangeRate`。
- 支出以 `payments`（誰出多少）與 `splits`（誰分攤多少）儲存，金額都換算成群組基準幣別。貨幣、匯率、轉帳幣別與金額取整的細節見[貨幣與匯率](currency.md)。
- 新增帳目時彙總增量的算法在 `src/utils/groupWrites.js`（手動新增與固定項目補入共用，純函式有測試）。
- 群組彙總欄位（`totalAmount`、`totalExpenses`、`memberBalances`、`memberExpenseCounts`，以及分類預算用的 `categoryTotals`）：新增支出與轉帳用 `increment()`（支出另以 dot-path `categoryTotals.<分類>` 累加，只記內建分類）；編輯、刪除支出與刪除轉帳都透過 `src/utils/groupAggregates.js` 的 `recomputeGroupAggregates` 讀取全部子集合後重算並寫回（計算在 `computeGroupAggregates`）。重算使用 `runTransaction`：先讀群組文件，再讀子集合，最後寫回；`getDocs` 不在交易的讀取集合內，正確性只靠群組文件的版本。前提是所有影響彙總的寫入，不是在 batch 裡同時寫群組文件（新增支出、新增轉帳），就是寫入後重算（編輯、刪除）。例外：雲端函式 `migrateMember` 不是交易，可能蓋掉同時發生的寫入（既有問題，尚未處理）。
- 收入存在 `groups/{id}/incomes`，是反向的支出：`balance += splits − received`（分得者加、收款者減），與支出、轉帳一起算進 `memberBalances`。換算成基準幣別時，尾差歸最大收款者（重用 `applyExchangeRate`，把 `received` 當 `payments`）。
- 收入另有群組彙總欄位 `totalIncome`（各筆 `amount` 加總）與 `incomeCount`；`totalAmount` 仍是純支出。新增收入用 `increment()`（與新增支出一樣，必須和群組文件在同一個 batch）；編輯、刪除收入走 `recomputeGroupAggregates`。只有讀過 `incomes` 的重算才會寫這兩個欄位（沒有收入時寫 0），舊群組沒有這兩個欄位時讀取一律當 0。
- 上面「所有影響彙總的寫入」的前提同樣適用於收入；`migrateMember` 例外同樣適用（也會轉移 `incomes` 裡的 uid，但不是交易）。
- 群組預算（`budget = { amount, period: { type: 'trip' }, byCategory? }`，單位為基準幣；`byCategory` 是選填的各內建支出分類上限，只計該分類的支出、不扣收入，在設定頁「預算」分頁與總預算一次儲存，儲存時順便重算彙總補齊 `categoryTotals`）：設定頁的預算輸入框離開（或按 Enter）就自動儲存，沒有儲存鈕；統計頁有「預算」分頁（總預算與各分類進度，各分類用頁面載入的支出即時算）；記帳頁選到有上限的分類時，提示合成一句話（「總預算將用 N%，餐飲預算將用 N%」，需要群組有 `categoryTotals`）。以下是總預算的算法：已用 = 淨額（支出 − 收入），由 `src/utils/budget.js` 的 `computeBudgetStatus` 判斷，`spent` 先四捨五入到兩位，80% 起為警告、100% 起為超支。資料來源有兩種：群組頁的進度條用已訂閱的 `expenses`／`incomes` 清單加總（與總額卡的淨支出一致）；首頁的超支徽章與記帳頁的提示用群組彙總欄位 `totalAmount − totalIncome`（不額外讀帳目，編輯則以新金額替換原帳目）。彙總欄位在編輯後到重算完成前會短暫落後，兩處可能暫時不一致，以群組頁為準。
- `npm test`（`node --test`）會跑 `expenseHelpers`、`budget`、`currencies`、`settleSuggestions`、`transferAmounts`、`pageTitle`、i18n 與 `functions/migrate.js` 等單元測試。

## 快取標頭（部署後使用者拿到舊版）

- Firebase Hosting 對沒有設定標頭的內容預設 `Cache-Control: max-age=3600`。這個站是單頁應用，`/`、`/ledger`、`/group/xxx` 都由 `index.html` 回應，**請求網址不是 `/index.html`**，所以只替 `/index.html` 設 `no-store` 對不上，部署後使用者最多一小時內還會拿到舊的 HTML，連到舊的 JS（曾因此出現「已修好的 bug 在正式站仍然存在」）。
- `firebase.json` 的 `hosting.headers` 因此逐一列出每個會回傳 `index.html` 的網址（`/`、`/home`、`/ledger/**`、`/group/**`…）設 `no-cache`（每次向伺服器驗證，沒變就 304，很便宜）；`/assets/**`（檔名帶雜湊）維持 `immutable` 長期快取，兩者**互不重疊**，因為官方文件沒有說明多條規則設同一個標頭時誰優先。
- **新增路由時要把網址加進 `firebase.json`**。`src/utils/hostingHeaders.test.js` 會讀 `App.jsx` 的路由檢查，漏了測試會失敗。
- 驗證：部署後在瀏覽器 Console 執行 `fetch('/', {cache:'no-store'}).then(r => console.log(r.headers.get('cache-control')))`，應該是 `no-cache`。
- 已經被快取的舊 HTML 要等它過期（最多一小時）或關閉所有無痕視窗再開；之後的部署不會再有這個問題。

## 已知取捨與未完成

**取捨**

- 已知漏洞：`@grpc/grpc-js`（firebase 間接相依，僅 Node 端使用，瀏覽器不載入）與 functions 的 `uuid`（邊界檢查，不受影響）。待上游更新後再升級。
- 每人可建立的群組數無法只靠 rules 限制，目前不限。
- **CI 部署順序**（`.github/workflows/firebase-hosting-merge.yml`）：先部署 Hosting，再部署 functions、Firestore rules 與 Storage。2026-11-25 曾發生 Hosting 已部署成功、但 Firebase 部署動作最後的收尾步驟報 `Assertion failed: resolving hosting target of a site with no site name or target name` 而整個工作失敗，後面的 rules 與 functions 被跳過（前端已是新版、rules 還是舊的，新欄位會被拒絕）；重跑失敗的工作即恢復。若再發生：先到 Actions 重跑失敗的工作，並確認 rules 有部署；根治可在 `firebase.json` 的 `hosting` 明確寫 `"site": "catsplit-app"`，或把 rules 與 functions 的部署移到 Hosting 之前（rules 向下相容，先上較安全）。
- 個人記帳的假日資料來自第三方開源資料集 `ruyut/TaiwanCalendar`（經 jsDelivr 或 GitHub raw 取得，瀏覽器快取 30 天），不是官方 API，沒有可用性保證；失敗時只會退回「週六日是假日」。細節見[個人記帳](personal-ledger.md)。
- 個人記帳與群組都沒有後端排程：固定收支與群組固定項目在使用者開啟帳本或群組時才補入（見「群組固定項目」）。
- 訪客名字不是專屬的，任何持有群組連結的人都能選用。`guestLogin` 有頻率限制（見下方「訪客入口的頻率限制」），但人數上限 50 人仍可被塞滿（建立者可移除）。
- LINE 使用者認領訪客名字後沒有復原機制。
- 清除瀏覽器資料後，訪客記住的名字會消失，需重新點群組連結選名字（帳目不受影響）。
- `memberExpenseCounts` 沒有回填機制，目前也沒有讀取者；`totalExpenses` 同樣沒有讀取者。
- 刪除群組（App 內的 `handleDeleteGroup` 與雲端函式的整群刪除）用單一 `writeBatch`，群組內文件超過 500 筆會失敗。
- 轉帳建議依基準幣的小數位數取整（日圓整數、美元到分），日圓這類沒有小數的貨幣，餘額帶不到 1 圓的零頭時照建議轉帳後會剩下這點殘差，不會再列成建議。
- `firebase.json` 的 `Cache-Control` 只比對 `/index.html`，`/` 與 `/group/*` 實際是 `max-age=3600`，舊版 bundle 最多會存活約 1 小時。
- 訪客與雲端函式的流程可以在本機模擬器實測，做法見下方「本機模擬器跑雲端函式」；但仍要在正式環境用真實 LINE 帳號驗證一次。

**安全標頭**（`firebase.json` 的第一條規則，`source: "**"`）：`X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`Permissions-Policy`（關掉定位、麥克風、付款、USB、藍牙；沒關相機，收據拍照用）。注意兩點：
- `Referrer-Policy` **不要改得比 `strict-origin-when-cross-origin` 更嚴**：Firebase 網頁 API 金鑰靠 HTTP referrer 限制網域，`no-referrer` 會讓金鑰被拒。
- **不要在全站加 `X-Frame-Options` 或 `frame-ancestors`**：Firebase Auth 的 `/__/auth/iframe` 由同一個 Hosting 提供，會被 `authDomain`（`firebaseapp.com`）的另一個網域嵌入，擋掉會讓登入壞掉。要做防點擊劫持，等 CSP 用 Report-Only 驗證過，再只對 App 的 HTML 路由設定。`/s/**` 由雲端函式回應，這些標頭不一定會套用到它。
- CSP 見下方「CSP（內容安全政策）」。

**資安小修（2026-12）**：`storage.rules` 的 `isImage` 不接受 `image/svg+xml`（可內嵌腳本；其餘 `image/*` 照舊）；`sharePage` 組預覽 HTML 改用 `sharePreview.js` 的 `injectPreview`（`String.replace` 的取代字串要用函式，否則群組名稱含 `$&` 之類會把整份文件塞進標題）；「刪除我的資料」（`deleteMyData`）一併刪 `users/{uid}/settings/fx`。**舊網域 `catsplit-app.web.app` 已清理**（LINE Callback URL 與 LIFF 端點已確認是 `catkeeper.org`）：`functions/index.js` 的 `ALLOWED_ORIGINS`、`scripts/storage/storage-cors.json`、`bind.test.js` 都移除了它；`index.html` 第一段內嵌腳本會把舊網域的任何網址（含 LINE 聊天室裡舊的邀請連結 `/group/…`、`/s/…`）導到 `https://catkeeper.org` 同一路徑，所以舊連結仍可用。**保留**：`catsplit-app.firebaseapp.com`（Firebase Auth 的登入網域，`VITE_FIREBASE_AUTH_DOMAIN`）、`http://localhost:5173`（本機模擬器跑的是同一份函式程式碼）。**Storage CORS 要手動重新套用**（改檔案不會生效）：Cloud Shell 執行 `gcloud storage buckets update gs://catsplit-app.firebasestorage.app --cors-file=storage-cors.json`。Google Cloud Console 的外部設定（OAuth 已授權的 JavaScript 來源、Firebase 網頁 API 金鑰的 HTTP referrer、Firebase Auth 已授權網域）裡的舊網域要由你自己移除。

**群組的信任模型與規則**（`firestore.rules` 的 `groups`）：群組是熟人協作的小圈子，**邀請連結即信任**，持有連結的人（含免註冊的訪客）就是成員。因此群組帳目（`expenses`、`incomes`、`settlements`）的規則只檢查「是成員」，不驗證欄位、成員（含訪客）也能刪，這是**已知且接受的取捨**，不要當成待修問題。在這個前提下，群組文件本身只防「結構被破壞」（`memberUpdateOk`）：
- 成員更新時只能動 `name`、`icon`、`color`、`coverUrl`、`archived`、`homeCurrency`、`budget`、`members`、`memberProfiles` 與七個彙總欄位（含 `categoryTotals`，是 map、鍵限定同一份分類清單）；**不能改 `baseCurrency`、`createdAt`、`createdBy`**（金額都以基準幣計算，改了全部帳目失真），也不能憑空加新欄位。
- 名稱 1～50 字、封面網址只收 `https`、封存是布林、母國貨幣是 3 碼、彙總欄位是數字或 map，型別要對。
- `memberProfiles`：**只有建立者能改別人的**（改名、移除成員）；其他成員只能改自己那一筆，而且名稱 1～50 字、頭像是 `null` 或 `https` 網址（≤1000 字）。以前任何成員都能改別人的名稱與頭像網址。
- **彙總數值對不對規則驗證不了**（成員本來就能新增任意帳目，數值會跟著變）；`recomputeGroupAggregates` 在編輯與刪除時會從原始帳目重算，漂移會自我修復。
- 新增會寫群組文件的欄位時，要同步放進 `memberUpdateOk` 的允許清單，否則規則會擋；測試在 `firestore-tests/groupUpdate.rules.mjs`。
- 規則測試在這個開發環境（有 Java）可以直接跑：`npx firebase-tools@13 emulators:exec --only firestore --project demo-catsplit "node --test \"firestore-tests/*.mjs\""`，等同 `npm run test:rules`。

**訪客入口的頻率限制**（`functions/rateLimit.js`、`guestLogin`）：不用登入就能呼叫的端點，限制「腳本大量亂打」，不是帳號安全機制。計數放 Firestore 的 `rateLimits/{key}`（固定時間窗；`firestore.rules` 全拒，只有 Admin SDK 讀寫），檢查失敗**放行**（不能因為限流壞了讓人進不來）。限制值（`GUEST_LIMITS`）：同一個 IP 任何訪客請求 120 次／10 分鐘；同一個 IP 新增訪客名字 20 個／小時；同一個群組新增訪客名字 30 個／小時（群組本身上限 50 人）。超過回 429 `{ error: 'rate_limited', retryAfterSec }` 並帶 `Retry-After`，前端 `GuestJoin` 顯示「操作太頻繁，請稍後再試」。
- **IP 取 `X-Forwarded-For` 的最後一個**（Cloud Run 把實際連線 IP 加在最後，前面的是用戶端自己填的，可偽造）；不存原始 IP，只存雜湊前 24 碼。這個假設沒在正式環境驗證過：**若最後一個其實是 Google 的代理 IP，所有人會共用同一個 IP 計數**，120 次／10 分鐘就變成全站上限。上線後若發現正常使用者被擋，先看 `rateLimits/guestAny_*` 有幾筆文件、`count` 增加得多快；只有一筆代表 IP 沒取對，要改 `clientIpFrom`。
- 文件有 `expireAt`，可到 Firestore 為 `rateLimits` 集合設 TTL 政策（欄位 `expireAt`）自動清除；沒設也只是文件慢慢累積，不影響功能。
- 端到端測試的檔案共用同一個模擬器專案（`demo-catsplit`），每個檔案開頭會清資料，所以 `npm run test:e2e` 的 `node --test` 加了 `--test-concurrency=1` 循序執行，不能改成平行；也要照「本機模擬器跑雲端函式」把 `NODE_OPTIONS` 設成 `emulator-mocks.mjs`（假冒 LINE 與 Google 驗證）再跑。
- 測試：`rateLimit.test.js`（純函式）、`functions/emulator-tests/rateLimit.mjs`（`npm run test:merge`，含並發 20 次只放行 5 次）、`functions/emulator-e2e/guest-rate-limit.mjs`（`npm run test:e2e`，走完整 HTTP 端點，含偽造 `X-Forwarded-For` 沒用）。

**CSP（內容安全政策）**：政策的唯一來源是 `functions/csp.js`（`buildCsp()`），`firebase.json` 的 18 個 App 路由規則（會回傳 `index.html` 的網址，**不含** `/__/`，Firebase Auth 的 iframe 與 handler 頁面會被政策弄壞）與 `sharePage` 函式（由函式回應，Hosting 標頭不會套用）都用它；`src/utils/hostingHeaders.test.js` 會比對兩邊一致，並確認每個路由都有。**目前是 `Content-Security-Policy-Report-Only`（只回報、不攔截）**。
- **內嵌腳本與樣式都已搬成外部檔**：`public/boot.js`（舊網域導向、分享連結換網址、主題，要在第一次繪製前同步執行）與 `public/boot.css`（開機畫面樣式），所以 `script-src` 沒有 `'unsafe-inline'`。網址的 `?v=` 由 `vite.config.js` 的 `bootAssets` 在建置時換成檔案內容的雜湊，`firebase.json` 對 `/boot.*` 設長期快取；**改這兩個檔案不用手動改版本號**。`index.html` 不能再加內嵌 `<script>` 或 `<style>`（測試會擋）。
- **`style-src` 放行 `'unsafe-inline'` 是因為 Google 登入**：它的腳本（`accounts.google.com/gsi/client`）會自己插入內嵌 `<style>` 與 `style` 屬性，不放行按鈕會壞；我們自己的程式不需要。內嵌樣式的風險遠低於內嵌腳本，`script-src` 維持嚴格（只有 `'self'`、Google 登入、reCAPTCHA、LINE 的 `*.line-scdn.net`）。
- **本機實測**（強制模式、淺色／深色／舊分享連結）零違規；`connect-src`（Firestore、Storage、Auth、雲端函式、匯率、假日、LIFF）與 App Check 的路徑要登入後才會走到，沒在本機驗證，靠 Report-Only 收集。
- **收集違規**：瀏覽器違反政策時會 POST 到雲端函式 `cspReport`（`report-uri`），整理後寫進 Cloud Logging（網址去掉查詢字串與 `#`，每個 IP 60 次／10 分鐘）。到 Google Cloud Console → Logging → Logs Explorer 搜尋 `csp-violation`，每筆有 `directive`（被擋的指令）、`blocked`（被擋的網址）、`document`（哪一頁）。LINE 內建瀏覽器沒有主控台，只能靠這個。
- **改成強制的步驟**：Report-Only 跑一到兩週（涵蓋 LINE 內建瀏覽器登入、外部瀏覽器登入、Google 登入、記帳、匯率、收據上傳、App Check 啟用後），沒有違規（或把合理的來源補進 `DIRECTIVES`）後，把 `functions/csp.js` 的 `CSP_HEADER_NAME` 改成 `Content-Security-Policy`，重新產生 `firebase.json` 的標頭（把 18 處舊的 `Content-Security-Policy-Report-Only` 鍵名與值換掉，測試會提醒漏的），部署。先確認再切，**不要一開始就強制**。
- 可以再收緊的地方（Report-Only 沒違規後再做）：`connect-src` 的 `https://*.line.me`、`https://*.line-scdn.net` 改成實際用到的主機；`img-src` 的 `https:` 無法收緊（頭像來自各種網址）。

**尚未完成**

- 公開上架：綁定正式網域、Search Console、LINE Developers 後台改為公開、可被搜尋的介紹頁與 meta 標籤、LINE 官方帳號入口。
- 小額捐款：選第三方管道（不自建金流），App 內與介紹頁放入口。
- App Check：程式已就緒（設 `VITE_APPCHECK_SITE_KEY` 才啟用）。啟用後先只看 metrics 一到兩週，確認正常流量都帶 token 再對 Firestore / Storage enforce。**不要一開始就 enforce**。
- 前端錯誤監控（Sentry 等）；接入後隱私權政策要補一句。
- Storage 備份：規模擴大後評估物件版本控制。
- 清除舊支出文件上不再使用的 `receiptUrl` 欄位。
- 想做的功能：一鍵開啟收款連結（收款連結要放 `groups/{id}/payInfo/{uid}`，不可放 `memberProfiles`）、逐項分帳、離線模式、經常性支出、多語言、收據 OCR。
