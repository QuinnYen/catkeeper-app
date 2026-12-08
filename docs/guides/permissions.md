# 使用者權限

日期：2026-12-04。功能已完成並結案：權限資料與 rules、設定頁顯示、收據辨識額度放寬、邀請碼兌換、管理員的邀請碼頁。

## 權限與對照表

| 權限（`role`） | 畫面名稱 | 誰 | 收據辨識 |
|---|---|---|---|
| `admin` | 管理員 | 只有維運者一人，只能在 Firestore Console 手動設定，邀請碼與管理頁都改不了 | 不限次數 |
| `vip` | VIP | 由管理員發放 | 不限次數 |
| `paid` | 付費用戶 | 小額付費者，目前由邀請碼兌換取得 | 個人每日 50 次、每月 500 次，全站每日上限與 free 共用（`PAID_LIMITS`） |
| `free` | 免費用戶 | 預設。沒有權限文件的人就是 free，不需要遷移 | 個人每日 10 次、每月 100 次，全站每日 500 次（`functions/receiptScan.js` 的 `LIMITS`） |

「不限次數」是個人與全站每日上限都不擋，但用量計數照寫。因此 vip 以上的辨識也會計入全站每日計數，量大時 free 使用者會先碰到全站上限；目前只有管理員一人是 vip 以上，影響可忽略。

新增權限差異時，在這張表加一欄或一列，並在 `functions/plan.js` 加對應的判斷函式（目前有 `hasUnlimitedScan`；收據辨識依權限選額度用 `functions/receiptScan.js` 的 `scanLimitsFor`），後端判斷、不要只靠前端。

## 資料

- 集合 `plans/{uid}`：`role`（`admin`、`vip`、`paid`、`free`）、`updatedAt`、`updatedBy`（`invite` 兌換邀請碼、`merge` 帳號合併、管理員頁面操作是管理員的 uid）。
- rules：本人可讀自己的，**客戶端一律不能寫**（含本人與訪客），否則等於能自己升級（`firestore-tests/plans.rules.mjs`）。
- 判斷一律在後端：`functions/plan.js` 的 `getRole`。讀不到、讀取出錯或值不認得都當 free（權限只會放寬額度，出錯時取較嚴的一邊）。
- 前端 `src/hooks/usePlan.js` 訂閱自己的 `plans/{uid}`，只用來顯示（設定頁名稱下方）。載入前先顯示 free。

## 與其他流程的關係

- **帳號合併**：兩邊取較高的權限留給保留帳號，被併入帳號的 `plans` 文件刪掉；改動前的內容存在 `mergeBackups` 的 `dropPlan`。
- **刪除我的資料**：一併刪掉 `plans/{uid}`。

## 設定管理員

管理員只有一人，沒有任何程式或頁面能設定或修改。在 Firestore Console 的 `plans` 集合新增文件，文件 id 是該帳號的 uid（`users` 集合裡看得到），欄位 `role`（字串）填 `admin`。設定後 App 的設定頁會即時顯示，不用重新登入。

## 邀請碼兌換

設定頁帳號分頁有「邀請碼」輸入框與綠色勾勾，呼叫雲端函式 `redeemInviteCode`（`functions/inviteCode.js`）。

- 資料：`inviteCodes/{碼}`，文件 id 就是正規化後的明碼，客戶端 rules 全拒。欄位 `role`（只能 `vip`、`paid`）、`maxUses`、`usedCount`、`usedBy`（已兌換的 uid）、`expireAtMs`、`createdAtMs`、`createdBy`、`note`。
- 碼：12 個字元，字元集去掉容易看錯的 I、O、0、1，輸入時不分大小寫、可帶空白與連字號（顯示格式 `XXXX-XXXX-XXXX`）。
- 兌換是單一交易（檢查、扣次數、寫 `plans/{uid}` 一起成功或失敗），搶最後一個名額時只有一人成功。
- **只升不降**：目前權限不低於碼的權限就拒絕（`not_an_upgrade`，不扣次數）。管理員因此不會被任何碼改動；碼本身發 `admin` 也會被拒（`code_invalid`）。降級只能在管理員頁的「使用者」分頁做。
- 同一個人不能重複兌換同一組碼（`already_redeemed`）。
- 頻率限制：每個帳號 10 次／10 分鐘、每個 IP 30 次／10 分鐘（超過回 429）。
- 用完最後一次後，到期日縮短到一天後；每日清除任務（`purge-merge-backups` 工作流程）會刪掉過期的邀請碼。
- 錯誤代碼：`code_not_found`（含格式不對）、`code_invalid`、`code_expired`、`code_used_up`、`already_redeemed`、`not_an_upgrade`、`rate_limited`。畫面上「不存在」與「不合法」都顯示「邀請碼不正確」。

## 管理員的邀請碼頁

設定頁帳號分頁，**只有 admin 看得到**「邀請碼管理」入口，網址 `/admin/invites`。頁面只是入口，真正的檢查在雲端函式 `adminAction`（`functions/adminOps.js`）：呼叫者的 `plans/{uid}.role` 必須是 `admin`，讀不到權限就當 free，所以出錯時是拒絕（403）。

三個分頁：
- **發放**：選權限（VIP、付費用戶，不能發管理員）、數量（1 到 50）、每碼可用次數（1 到 1000，預設 1）、到期日（選填，沒選就 30 天後，必須是未來，遠近不限）、備註（選填，30 字內）。產生後顯示碼，可複製全部。
- **管理**：列出現有的碼（新到舊，最多 200 筆，狀態分有效、已用完、已過期）。可複製、改到期日與可用次數（次數不能低於已使用的）、刪除。刪除不影響已經兌換的人。
- **使用者**：列出 admin、vip、paid 的人（名稱取暱稱優先），可改成 VIP、付費用戶或免費用戶（免費就是刪掉 `plans` 文件）。**管理員不能在這裡被修改**，也不能把別人設成管理員。

`adminAction` 的 action：`createCodes`、`listCodes`、`updateCode`、`deleteCode`、`listPlans`、`setUserRole`。log 只留 uid 與 action，不記碼。

## 匯出 CSV 是付費功能

群組帳目匯出（群組頁選單）與個人帳本 CSV 匯出（設定的資料分頁）只有 `paid`、`vip`、`admin` 能用；免費用戶點了會詢問是否前往贊助頁，訪客只提示需要登入帳號。個人帳本的 **JSON 備份與還原不受限**，資料仍然是使用者的。

- 前端：`hooks/useCsvGate.js`（提示與導向）、`utils/planAccess.js` 的 `canExportCsv`。
- 後端：LINE 內建瀏覽器走的 `exportCsv` 函式對 CSV 格式檢查 `functions/plan.js` 的 `hasCsvExport`，免費回 403 `paid_required`；JSON 備份格式不檢查。
- **一般瀏覽器的匯出是在前端組出檔案再下載，伺服器端擋不到**，所以這個限制在一般瀏覽器只是前端提示，懂的人可以繞過；LINE 內建瀏覽器則由伺服器端強制。

## 贊助頁（`/support`）

入口在頭像選單的「贊助」（`components/useAccountMenu.js`，訪客看不到；訪客直接開網址會被導回分帳列表）。頁面（`pages/SupportPage.jsx`）顯示目前權限、付費用戶得到什麼、贊助入口與邀請碼兌換（`InviteCodeCard`，與設定頁共用）。

- **贊助連結**：網頁版顯示 Buy Me a Coffee 連結（`https://buymeacoffee.com/catkeeper`），網址在 `src/config/support.js` 的 `SUPPORT_URL`；改成空字串時只顯示「贊助管道即將開放」。
- **Google Play（TWA）版**：`utils/twa.js` 的 `isTwa()` 用 `document.referrer` 是 `android-app://` 偵測（偵測到記在 `sessionStorage`），TWA 內一律不顯示外部連結，只顯示「應用程式內購買即將開放」（Play 政策不允許在 App 內導向外部付款，原生付款待 P20 上架時一起做）。
- 付款後取得權限：見下一節的自動發碼；webhook 沒設定好時仍可人工發邀請碼。

## 贊助自動發碼（Buy Me a Coffee webhook）

雲端函式 `bmcWebhook`（`functions/bmcWebhook.js`，端點在 `functions/index.js`）：贊助成功後自動產生一組 `paid` 邀請碼並寄到贊助者的 email，使用者在贊助頁輸入就升級。權限仍然只靠既有的兌換流程寫入 `plans/{uid}`，帳號合併時「取較高權限」的邏輯不用改。

- **驗簽**：標頭 `x-signature-sha256` 是 HMAC-SHA256（原始請求內容、Signing Secret）的十六進位字串，用定時比較；驗不過回 401。
- **處理的事件**：只有 `donation.created`（一次性贊助）與 `donation.refunded`。其他事件（會員、商品、每月贊助等）回 200 並忽略。`live_mode` 為 `false` 的測試事件只記 log，不發碼不寄信。
- **只處理一次**：以 `transaction_id`（沒有就用 BMC 付款 id）當文件 id 寫入 `bmcPayments/{id}`（含贊助者 email，rules 全拒客戶端）。同一筆重送不會再發碼。
- **邀請碼**：`role: paid`、1 次可用、60 天內有效（`CODE_VALID_DAYS`），`createdBy: 'bmc'`。與管理員頁發的碼同一個集合，管理頁看得到。
- **寄信**：用 Resend REST（`sendWithResend`），寄件人 `CatKeeper <noreply@catkeeper.org>`（`functions/index.js` 的 `MAIL_FROM`，網域要在 Resend 驗證過）。寄信失敗回 500，BMC 會在 15、30、45、60 分鐘後重送（最多 4 次，連續失敗 10 次會自動停用 webhook 並寄通知給你）；重送沿用同一組碼補寄。
- **沒有可用 email**：只記錄 `status: 'no_email'`，不發碼，要人工在 Firestore Console 查 `bmcPayments` 後用邀請碼頁發碼。
- **退款**（`donation.refunded`）：碼還沒兌換就刪除；已經兌換的只標記 `refunded_used`，**不自動降級**（降級在管理員頁的「使用者」分頁手動做）。
- **log**：只留事件類型、付款 id 與結果，不記 email 與邀請碼。
- **不設最低金額**：任何金額的一次性贊助都會發碼。

### 設定步驟（部署前一次性）

1. Resend：註冊、驗證網域 `catkeeper.org`（照畫面在 DNS 加紀錄）、建立 API 金鑰。
2. 存成 Firebase Secret：`firebase functions:secrets:set RESEND_API_KEY`，貼上金鑰。
3. 部署 functions 後，網址是 `https://asia-east1-catsplit-app.cloudfunctions.net/bmcWebhook`。
4. Buy Me a Coffee 後台「Integrations → Webhooks → New webhook」：填這個網址，勾選 `donation.created` 與 `donation.refunded`，存檔後複製詳情頁的 Signing Secret。
5. 存成 Secret：`firebase functions:secrets:set BMC_WEBHOOK_SECRET`，貼上 Signing Secret，再部署一次讓函式讀到。
6. 用後台的「Send test event」測試：應該回 200 且 log 出現 `bmcWebhook test event`（測試事件不會寄信）。實際寄信要用真的小額贊助驗證一次。

注意：輪替（Roll）Signing Secret 會讓舊密鑰立刻失效，要先更新 Firebase Secret 再輪替。
