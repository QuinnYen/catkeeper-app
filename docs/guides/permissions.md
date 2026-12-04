# 使用者權限

日期：2026-12-04。權限是第一階段（地基）：資料、rules、顯示、額度放寬已完成；邀請碼兌換與管理員頁面尚未做，見最後一節。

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

## 還沒做的部分（第 2、3 步）

- 設定頁帳號分頁的邀請碼輸入框與後端兌換函式。
- 管理員專用的「邀請碼」頁面：發放、管理、使用者（可降級）三個分頁。
- 邀請碼規則（已決定）：每組碼有到期日（沒選預設 30 天）與可用次數（預設 1）；不能發 `admin`，對管理員無效；存明碼並加頻率限制；用完或到期由每日清除任務刪除。
