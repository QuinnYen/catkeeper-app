# 使用者權限

日期：2026-12-04。已完成：權限資料、rules、顯示、額度放寬、邀請碼兌換、管理員的邀請碼頁面。

## 權限與對照表

| 權限（`role`） | 畫面名稱 | 誰 | 收據辨識 |
|---|---|---|---|
| `admin` | 管理員 | 只有維運者一人，只能用 shell 設定，邀請碼與降級都碰不到 | 不限次數 |
| `vip` | VIP | 由管理員發放 | 不限次數 |
| `paid` | 付費用戶 | 預留給之後的小額付費，**目前與 free 完全相同** | 與 free 相同 |
| `free` | 免費用戶 | 預設。沒有權限文件的人就是 free，不需要遷移 | 個人每日 10 次、每月 100 次，全站每日 500 次（`functions/receiptScan.js` 的 `LIMITS`） |

「不限次數」是個人與全站每日上限都不擋，但用量計數照寫。因此 vip 以上的辨識也會計入全站每日計數，量大時 free 使用者會先碰到全站上限；目前只有管理員一人是 vip 以上，影響可忽略。

新增權限差異時，在這張表加一欄或一列，並在 `functions/plan.js` 加對應的判斷函式（目前只有 `hasUnlimitedScan`），後端判斷、不要只靠前端。

## 資料

- 集合 `plans/{uid}`：`role`（`admin`、`vip`、`paid`、`free`）、`updatedAt`、`updatedBy`（`shell`、`merge`，之後有管理頁就是操作者 uid）。
- rules：本人可讀自己的，**客戶端一律不能寫**（含本人與訪客），否則等於能自己升級（`firestore-tests/plans.rules.mjs`）。
- 判斷一律在後端：`functions/plan.js` 的 `getRole`。讀不到、讀取出錯或值不認得都當 free（權限只會放寬額度，出錯時取較嚴的一邊）。
- 前端 `src/hooks/usePlan.js` 訂閱自己的 `plans/{uid}`，只用來顯示（設定頁名稱下方）。載入前先顯示 free。

## 與其他流程的關係

- **帳號合併**：兩邊取較高的權限留給保留帳號，被併入帳號的 `plans` 文件刪掉；改動前的內容存在 `mergeBackups` 的 `dropPlan`。
- **刪除我的資料**：一併刪掉 `plans/{uid}`。

## 用 Cloud Shell 設定權限

不需要安裝任何東西，在 Google Cloud Console 開 Cloud Shell（確認專案是 `catsplit-app`），改 `UID` 與 `ROLE` 後貼上：

```bash
UID_TO_SET=u_xxxxxxxxxxxxxxxxxxxx   # Firestore 的 users 集合裡看到的文件 id
ROLE=admin                          # admin | vip | paid | free
curl -s -X PATCH \
  "https://firestore.googleapis.com/v1/projects/catsplit-app/databases/(default)/documents/plans/${UID_TO_SET}?updateMask.fieldPaths=role&updateMask.fieldPaths=updatedBy&updateMask.fieldPaths=updatedAt" \
  -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  -H "Content-Type: application/json" \
  -d "{\"fields\":{\"role\":{\"stringValue\":\"${ROLE}\"},\"updatedBy\":{\"stringValue\":\"shell\"},\"updatedAt\":{\"timestampValue\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}}}"
```

回應有 `"name": ".../plans/u_xxx"` 就是成功；回 `PERMISSION_DENIED` 代表 Cloud Shell 登入的帳號沒有 Firestore 寫入權限。改回 free 把 `ROLE` 換成 `free` 即可（或在 Console 直接刪掉那份文件）。設定後 App 的設定頁會即時顯示新權限，不用重新登入。

## 邀請碼兌換

設定頁帳號分頁有「邀請碼」輸入框與綠色勾勾，呼叫雲端函式 `redeemInviteCode`（`functions/inviteCode.js`）。

- 資料：`inviteCodes/{碼}`，文件 id 就是正規化後的明碼，客戶端 rules 全拒。欄位 `role`（只能 `vip`、`paid`）、`maxUses`、`usedCount`、`usedBy`（已兌換的 uid）、`expireAtMs`、`createdAtMs`、`createdBy`、`note`。
- 碼：12 個字元，字元集去掉容易看錯的 I、O、0、1，輸入時不分大小寫、可帶空白與連字號（顯示格式 `XXXX-XXXX-XXXX`）。
- 兌換是單一交易（檢查、扣次數、寫 `plans/{uid}` 一起成功或失敗），搶最後一個名額時只有一人成功。
- **只升不降**：目前權限不低於碼的權限就拒絕（`not_an_upgrade`，不扣次數）。管理員因此不會被任何碼改動；碼本身發 `admin` 也會被拒（`code_invalid`）。降級只能在之後的管理員頁面做。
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

### 不用管理頁，直接用 Cloud Shell 建碼（備用）

```bash
CODE=TESTAAAAAAA2   # 12 個字元，只能用 A-H J-N P-Z 與 2-9（沒有 I、O、0、1）
ROLE=vip            # vip | paid
EXPIRE_MS=$(( ($(date +%s) + 7*86400) * 1000 ))
curl -s -X PATCH \
  "https://firestore.googleapis.com/v1/projects/catsplit-app/databases/(default)/documents/inviteCodes/${CODE}" \
  -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  -H "Content-Type: application/json" \
  -d "{\"fields\":{\"role\":{\"stringValue\":\"${ROLE}\"},\"maxUses\":{\"integerValue\":\"1\"},\"usedCount\":{\"integerValue\":\"0\"},\"usedBy\":{\"arrayValue\":{}},\"expireAtMs\":{\"integerValue\":\"${EXPIRE_MS}\"},\"createdBy\":{\"stringValue\":\"shell\"}}}"
```

用另一個帳號（不是管理員）在設定頁輸入 `TESTAAAAAAA2` 測試。管理員自己輸入會得到「權限已不低於這組邀請碼」。
