# 資料模型

日期：2026-11-23。依 `firestore.rules`、`storage.rules`、`src/`、`functions/` 的實際程式盤點，**描述現況**；「分析」與「待決議」是提案，不是已決定的事。改動資料結構時請同步更新本文件。

相關文件：身分與帳號合併見 [`identity-and-guests.md`](identity-and-guests.md)，架構見 [`architecture.md`](architecture.md)，個人記帳見 [`personal-ledger.md`](personal-ledger.md)。

## 1. 身分（uid）

所有資料的主鍵是 Firebase Auth 的 uid，目前有兩種格式（原本還有以 LINE userId 當 uid 的舊格式，2026-11-23 已全部轉成 `u_`，見 `operations.md`「已完成的一次性遷移」）：

| 格式 | 誰 | 說明 |
|---|---|---|
| `u_` + 20 位十六進位 | 所有一般帳號（Google、LINE） | 內部 uid，與任何登入方式無關 |
| `p_` + 20 位隨機字元 | 訪客（虛擬成員） | 只存在於群組的 `members`、`memberProfiles` 與帳目裡，由群組成員新增；訪客登入後的 Auth uid 也是這個 id。LINE userId 與內部 uid 都不含 `p_` 開頭，rules 靠這點分辨 |

「這個 uid 是誰、用什麼登入」由 `identities` 對照表記錄（見下）。

## 2. Firestore 集合總覽

| 路徑 | 用途 | 客戶端讀 | 客戶端寫 | 後端寫 |
|---|---|---|---|---|
| `identities/{provider:subject}` | 登入身分對應到哪個 uid | 否 | 否 | 是 |
| `merges/{id}` | 帳號合併的進度與預覽 | 否 | 否 | 是 |
| `mergeBackups/{id}` | 合併前的備份，30 天後清除 | 否 | 否 | 是 |
| `linkCodes/{id}` | LINE 內一次性連結碼（只存雜湊），5 分鐘 | 否 | 否 | 是 |
| `rateLimits/{key}` | 沒登入就能呼叫的端點（目前是 `guestLogin`）的頻率限制計數 | 否 | 否 | 是 |
| `driveBackups/{uid}` | 雲端備份的憑證與狀態（Google Drive refresh token、`enabled`、`lastBackupAt`、`lastError`、`lastTxBackupAt`、`lastTxError`），見 `personal-ledger.md`「雲端備份」 | **否（連本人都不能）** | 否 | 是 |
| `aiUsage/{id}` | 收據辨識（`parseReceipt`）的用量計數：`global` 全站、`u_{uid}` 個人 | 否 | 否 | 是 |
| `plans/{uid}` | 使用者權限（admin、vip、paid、free），沒有文件就是 free；見[使用者權限](permissions.md) | **本人只能讀自己的** | 否 | 是 |
| `inviteCodes/{碼}` | 邀請碼（兌換後升級權限），文件 id 是明碼；見[使用者權限](permissions.md) | 否 | 否 | 是 |
| `users/{uid}` | 使用者的名稱、頭像、登入方式（顯示用快取） | **否**（rules 沒有開放） | 否 | 是 |
| `users/{uid}/settings/profile` | 全域暱稱 | 本人 | 本人（非訪客） | 合併時搬移 |
| `users/{uid}/settings/oaPrompt` | 官方帳號加好友提示旗標 | 本人 | 本人 | 合併時搬移 |
| `users/{uid}/paymentMethods/{auto}` | 收款方式 | 本人；公開的（`isPublic`）任何登入者 | 本人（非訪客） | — |
| `users/{uid}/spendMethods/{auto}` | 付款方式（信用卡等，記帳時選用） | 本人 | 本人（非訪客） | — |
| `users/{uid}/savingsGoals/{auto}` | 儲蓄目標 | 本人 | 本人（非訪客） | — |
| `users/{uid}/savingsGoals/{id}/entries/{auto}` | 存提款紀錄 | 本人 | 本人（非訪客） | — |
| `users/{uid}/ledgers/{id}` | 個人帳本（P12，已使用；說明見[個人記帳](personal-ledger.md)） | 本人 | 本人（非訪客）；客戶端不能刪，由後端 `deleteLedger` 刪 | 合併時搬移 |
| `users/{uid}/ledgers/{id}/accounts/{id}` | 帳本內的帳戶（含群組快照帳戶） | 本人 | 本人（非訪客） | 隨帳本搬移 |
| `users/{uid}/ledgers/{id}/recurring/{id}` | 固定收支與固定轉帳的規則 | 本人 | 本人（非訪客） | 隨帳本搬移 |
| `users/{uid}/ledgers/{id}/categories/{id}` | 帳本的類別（自訂與改過的清單；沒有文件時用預設清單） | 本人 | 本人（非訪客） | 隨帳本搬移 |
| `users/{uid}/ledgers/{id}/transactions/{id}` | 帳目（收入、支出、轉帳） | 本人 | 本人（非訪客） | 隨帳本搬移 |
| `users/{uid}/settings/fx` | 匯率換算頁的個人設定（小數位數、預設金額、符號、顯示幣別名稱 `showCurrencyName`、切換幣別保留金額 `keepAmountOnSwitch`、免稅、刷卡、服務費、外加稅、小費百分比、捷徑顯示開關 `showShortcuts`、自訂捷徑 `customShortcuts`、自訂匯率、換算列 `rowsByBase`（依帳本統計幣別各一份；舊版全域的 `rows` 當作 TWD 那一份，只讀不再寫））；欄位全部選填，缺少的用預設值 | 本人 | 本人（非訪客） | 合併時搬移；兩邊都有時自動保留較新的 |
| `users/{uid}/ledgers/{id}/trips/{auto}` | 旅程（匯率頁）：名稱、旅行地貨幣 `currency`、母國貨幣 `homeCurrency`（沒有就是帳本統計幣別）、預算 `budget`（選填，母國貨幣）、是否計入個人統計、垃圾桶時間（早期版本另有 `startDate`、`endDate`、`rows`、`payCurrency`，已不使用）；帳目以選填欄位 `tripId` 指向它 | 本人 | 本人（非訪客） | 隨帳本搬移 |
| `users/{uid}/ledgers/{id}/groupLinks/{groupId}` | 帳本連結的分帳群組 | 本人 | 本人（非訪客） | 隨帳本搬移（同群組衝突時取較早的 `linkedAt`） |
| `groups/{auto}` | 群組 | 見下 | 見下 | 搬移成員、刪除成員 |
| `groups/{id}/expenses/{auto}` | 支出 | 群組成員 | 群組成員 | 搬移成員 |
| `groups/{id}/incomes/{auto}` | 收入與贊助 | 群組成員 | 群組成員 | 搬移成員 |
| `groups/{id}/settlements/{auto}` | 轉帳（還款）紀錄 | 群組成員 | 群組成員 | 搬移成員 |
| `groups/{id}/recurring/{auto}` | 固定項目規則（P9，重複的支出與收入） | 群組成員 | 群組成員（rules 只擋明顯不合的形狀） | 搬移成員（含備份）、刪除群組時遞迴刪除 |

「{auto}」是 Firestore 自動產生的文件 id。`users/{uid}` 底下沒有 rules 的路徑一律拒絕。

### 2.1 `identities/{provider:subject}`

| 欄位 | 說明 |
|---|---|
| `uid` | 對應的內部 uid |
| `provider` | `line` 或 `google` |
| `subject` | 該提供者給的帳號識別碼（LINE userId、Google `sub`），不能用 email |
| `createdAt` | 建立時間 |
| `mergedFrom`、`createdByMerge` | 合併時改指向或補建才有 |

文件 id 是 `provider:subject`，所以查「這個 LINE 帳號是誰」是單次讀取。反向（「這個 uid 綁了哪些登入」）用 `where('uid', '==', uid)`。

### 2.1.1 `rateLimits/{key}` 與 `aiUsage/{id}`（只有後端能碰）

| 集合 | 文件 id | 欄位 | 說明 |
|---|---|---|---|
| `rateLimits` | 端點名稱加雜湊 IP（`functions/rateLimit.js` 的 `limitKey`） | `start`（時間窗起點，毫秒）、`count`、`expireAt` | 固定時間窗計數。不存原始 IP。檢查出錯時**放行**（不能讓正常使用者進不來）。`expireAt` 可設 Firestore TTL 自動清除，沒設只是文件慢慢累積 |
| `aiUsage` | `global`、`u_` + uid（uid 本身也以 `u_` 開頭，所以會看到 `u_u_…`） | `day`、`dayCount`、`month`、`monthCount`、`updatedAt` | 收據辨識的額度。個人有每日與每月上限，全站只有每日上限。`day`、`month` 是期間字串（如 `2026-12-04`、`2026-12`），跨期自動歸零。呼叫模型前先在交易內扣，辨識失敗退還；Firestore 出錯時**拒絕**（不能繞過額度）。見 `operations.md`「收據辨識」 |

### 2.2 `users/{uid}`（顯示用快取，只有後端能碰）

| 欄位 | 說明 |
|---|---|
| `names.line`、`names.google` | 各登入方式取得的名稱 |
| `avatars.line`、`avatars.google` | 各登入方式取得的頭像網址（只收 https） |
| `name`、`avatar` | 顯示用，規則 LINE 優先、沒有才用 Google（`functions/profile.js`） |
| `provider` | 只在沒有 LINE 名字可退回時是 `google`，否則 `null`（用來要求首次設定暱稱） |
| `updatedAt` | 最後登入同步時間 |

舊資料可能沒有 `names`、`avatars`，只有 `name`、`avatar`（視為 LINE 的）。客戶端讀不到這份文件，所以兌換連結碼、合併完成後，名稱與頭像是由後端回應帶回去的。

### 2.3 `users/{uid}/…` 個人資料

| 集合 | 欄位 |
|---|---|
| `settings/profile` | `nickname`（1 到 20 字，rules 限制只能有這一個欄位） |
| `settings/oaPrompt` | `promptedAt`（timestamp） |
| `paymentMethods` | `providerId`、`value`（1 到 200 字）、`isPublic`、`createdAt` |
| `spendMethods` | `name`（1 到 20 字）、`type`（`cash`、`credit`、`mobile`、`debit`、`emoney`、`transit`）、`createdAt` |
| `savingsGoals` | `title`（1 到 50 字）、`targetAmount`、`currency`、`targetDate`（字串或 null）、`createdAt` |
| `savingsGoals/{id}/entries` | `type`（`save`、`withdraw`）、`amount`、`title`、`date`（字串）、`createdAt` |

只有**固定 id** 的文件（`settings/profile`、`settings/oaPrompt`、`settings/fx`）在帳號合併時會 id 衝突；其他都是自動 id，直接搬移。`oaPrompt` 與 `fx` 自動保留較新的，只有暱稱（`profile`）要使用者決定。

### 2.4 `groups/{id}`

| 欄位 | 說明 |
|---|---|
| `name`、`icon`、`iconColor`、`coverUrl` | 群組外觀；`coverUrl` 指向 Storage |
| `createdBy` | 建立者 uid，不可改；只有建立者能刪除群組、移除他人 |
| `members` | uid 陣列（含訪客 id），上限 50。是首頁查詢 `array-contains` 與 rules `isMemberOf` 的依據 |
| `memberProfiles` | `{ uid: { name, avatar, placeholder? } }`，**冗餘複本**，見 3.1 |
| `baseCurrency` | 群組基準幣別，帳目的 `amount` 都換算成這個幣別 |
| `homeCurrency` | 選填，母國幣，僅供參考換算 |
| `budget` | 選填，`{ amount, period: { type }, byCategory? }`；`byCategory` 是各內建支出分類（`food`、`transport`、`lodging`、`shopping`、`entertainment`、`daily`、`medical`、`other`）的上限，只計該分類的支出、不扣收入；rules 驗證形狀，分類鍵限定這 8 個代碼（沒有迴圈，無法驗證自訂文字當鍵）。自訂分類只計入總預算 |
| `archived` | 選填，是否封存 |
| `createdAt` | 建立時間 |
| `totalAmount`、`totalExpenses` | **彙總**：支出總額與筆數 |
| `totalIncome`、`incomeCount` | **彙總**：收入總額與筆數（贊助不計入） |
| `memberBalances` | **彙總**：`{ uid: 餘額 }`，正數代表別人欠他 |
| `memberExpenseCounts` | **彙總**：`{ uid: 參與分攤的支出筆數 }` |
| `categoryTotals` | **彙總**：`{ 分類代碼: 該分類支出總額 }`（基準幣，只含 8 個內建支出分類，不含收入與贊助）；給記帳頁的分類預算提示用，沒設過分類預算的舊群組可能沒有這個欄位 |

存取規則：

- 單筆讀取：任何登入者（持有群組 id 即可看到，因為加入前要先看到名稱，見邀請連結）。
- 列表查詢：只能列出 `members` 含自己的群組。
- 建立：必須是非訪客，`members` 只有自己。
- 更新：成員可更新（不能改 `createdBy`；`budget` 成員都能改（結構由 `validBudget` 驗證）；成員名單一次只能少一人，本人退出或建立者移除）；非成員只能把自己加進去；成員可新增一位虛擬成員（`p_…`）。
- 刪除：只有建立者。刪除群組一律由後端處理（`deleteGroup` 端點，建立者才能呼叫；`detachMember` 對只有自己的群組也走同一個 `deleteGroupCompletely`），用 `recursiveDelete` 刪子集合與群組文件，並刪 Storage 的收據與封面。rules 仍保留「建立者可刪」，只是為了新舊版本部署期間相容，客戶端已不再直接刪。

### 2.5 `groups/{id}/expenses`、`incomes`、`settlements`

**expenses（支出）**

| 欄位 | 說明 |
|---|---|
| `title`、`category`、`note` | 內容 |
| `currency`、`originalAmount`、`exchangeRate` | 原幣別、原幣金額、對群組基準幣的匯率 |
| `amount` | 換算成群組基準幣後的總額 |
| `homeCurrency`、`homeRate` | 選填，記帳當下的母國幣匯率快照 |
| `payments` | `{ uid: 金額 }`，付款人與各自出資（基準幣） |
| `paymentMethod`、`paymentNote` | 付款方式類型與備註 |
| `splitType` | `equal`、`subset`、`shares`、`percentage`、`custom`、`items`（逐項，僅支出） |
| `splits` | `{ uid: 金額 }`，各人應分攤（基準幣） |
| `shares` | 選填，份數分帳時各人的份數 |
| `items` | 選填，只有 `splitType: 'items'`：`[{ name, amount, uids }]`，**原幣**金額，`uids` 為分攤該項的成員（已排除「不分攤」的付款人）；上限 50 項、名稱 30 字。結算與統計只讀 `splits`，不讀這個 |
| `fee` | 選填，只有逐項分帳：`{ amount, mode: 'proportional' \| 'equal' }`，稅金、服務費與整單折扣合計（原幣），**可為負數**（折扣大於稅服務費時；收據總計對不上時也會調整到這個欄位）。0 不儲存。`originalAmount` ＝品項加總＋`fee.amount`。改成別的分帳方式時 `items`、`fee` 會用 `deleteField` 清掉。群組帳目規則是信任模型，新增這兩個欄位不需要改 `firestore.rules` |
| `createdBy` | 記帳的人 |
| `createdAt` | **消費時間**（使用者可改；排序與月份篩選用它） |
| `hasTime` | 是否有真實時間（舊資料只有日期） |
| `addedAt` | 實際新增的時間 |
| `receiptPath` | 選填，收據在 Storage 的路徑 |
| `source` | 選填，固定項目補入的帳目才有：`{ type: 'recurring', ruleId, scheduled }`（`scheduled` 是原定日期）。明細、詳情與編輯頁標示「固定」；帳目 id 固定為 `r_{ruleId}_{scheduled}`，`createdBy` 是規則建立者，`hasTime` 為 `false` |

**incomes（收入、贊助）**：同支出，但付款欄位叫 `received`，另有 `isSponsorship`（贊助只動餘額，不算收入）。

### 2.5.1 `groups/{id}/recurring`（固定項目規則）

規則由所有成員新增、編輯、停用、刪除（UI 在編輯群組的「進階」分頁，每群組最多 20 條，**只在前端限制**，rules 無法替子集合計數）。成員開啟群組頁時補入漏掉的帳目，產生的是一般的 `expenses` 或 `incomes`（見上方 `source`）。

| 欄位 | 說明 |
|---|---|
| `kind` | `expense`、`income`（贊助不支援） |
| `title`、`category`、`note` | 名稱（上限 50 字）、分類（內建分類）、備註 |
| `currency`、`amount` | 規則的幣別與**原幣**金額；外幣在補入時用當下的最新匯率換算 |
| `paidBy` | `{ uid: 原幣金額 }`，支出的付款人或收入的收款人 |
| `splitType` | `equal`、`subset`、`shares`、`percentage`、`custom`（沒有逐項）；收入規則同樣要有（餘額是收款減分攤） |
| `splitUids`、`shares`、`percentages`、`customAmounts` | 分帳參數：`equal` 都不存（補入時均分給當時所有成員），`subset` 只有 `splitUids`，`shares`／`percentage` 有名單與對應的 map，`custom` 只有 `customAmounts` |
| `frequency`、`startDate`、`monthDay` | `daily`、`weekly`、`monthly`、`yearly`；起始日（建立後不可改）；每月幾日（1–28，0 是月末，只有每月才有） |
| `endMode`、`endDate`、`endCount` | `never`、`date`、`count`。次數結束不記已產生幾筆：第 `endCount` 次的原定日期由起始日算出，當作結束日（上限 999 次） |
| `enabled` | 是否啟用；停用期間不補，重新啟用時 `generatedThrough` 設成昨天 |
| `generatedThrough` | 已補到哪個原定日期（防重複與補入進度），**只由補入交易與重新啟用更新**，編輯規則時不動 |
| `createdBy`、`createdAt`、`updatedAt` | 建立者與時間 |

rules：成員可讀、刪；建立與更新要求 `kind`、`title`（1–100 字）、`frequency`、`amount > 0` 的形狀正確。補入對群組文件的更新只動既有的彙總欄位，沿用 `memberUpdateOk()`。

**settlements（轉帳）**：`from`、`to`、`amount`、`currency`、`originalAmount?`、`exchangeRate?`、`paymentMethod`、`note`、`settledBy`、`settledAt`、`createdAt`。

## 3. 冗餘資料與一致性

這是資料模型裡最需要留意的部分：同一個事實存在多處，由誰維護、怎麼修復要說清楚。

### 3.1 冗餘清單

| 冗餘資料 | 真正來源 | 誰維護 | 可能的漂移 | 修復手段 |
|---|---|---|---|---|
| `groups.memberProfiles[uid].name、avatar` | 使用者的暱稱（`settings/profile`）與 `users/{uid}` | **各人的前端**登入時同步到自己所在的每個群組（`useSyncMemberProfile`）；加入時寫入一份 | 使用者換暱稱後沒開 App，別人看到的還是舊的；訪客與已退出者沒有來源 | 使用者再開 App 就會同步；沒有後端修復 |
| `groups.memberBalances`、`memberExpenseCounts`、`totalAmount`、`totalExpenses`、`totalIncome`、`incomeCount`、`categoryTotals` | 三個子集合的全部帳目 | **客戶端**：新增時在同一個 batch 用 `increment` 更新；編輯與刪除時用 `recomputeGroupAggregates`（交易內重讀全部帳目並重算） | 新增靠「增量」，與重算的結果理論上相同；歷史上合併時出過 `memberExpenseCounts` 重複計算的 bug | 客戶端 `recomputeGroupAggregates`（任何編輯或刪除會觸發）；**維運工具** `functions/scripts/check-aggregates.mjs`（GitHub Actions「Check group aggregates」，dry-run 列出差異、`--apply` 寫回，見 `operations.md`） |
| `users/{uid}.name、avatar、provider` | `names`、`avatars`、各登入方式 | 後端每次登入 | 規則固定，不應漂移 | 下次登入自動校正 |
| 帳目裡的 `exchangeRate`、`homeRate` | 當時的匯率 | 記帳時寫入 | 刻意保存的快照，不是漂移 | — |

### 3.2 設計上的特徵與限制

- **餘額是增量寫入，不是每次重算。** 好處是新增帳目只動一個文件；風險是增量邏輯與重算邏輯必須永遠一致（`computeMemberBalances`）。
- **轉帳（settlements）只更新 `memberBalances`**，不動其他彙總。
- **名稱有兩個地方**：`users/{uid}.name`（後端、顯示用快取，客戶端讀不到）與 `settings/profile.nickname`（客戶端可寫的暱稱）。畫面上的名稱 = 暱稱優先，否則 `users.name`；`users/{uid}.name` 實際上只用在後端回應（兌換連結碼、合併完成）。
- **成員的歷史名稱存在帳目裡嗎？** 沒有：帳目只存 uid，名稱靠 `memberProfiles` 查。成員退出時，後端把他轉成群組內的訪客名字（`placeholder`），帳目 uid 跟著改，才不會變成找不到名字。
- **uid 與登入方式無關**：uid 看不出是用 LINE 還是 Google 登入的，要知道某個 uid 綁了哪些登入，必須查 `identities`。
## 4. Cloud Storage

| 路徑 | 內容 | 讀 | 寫 | 清理 |
|---|---|---|---|---|
| `receipts/{groupId}/{expenseId}/{file}` | 支出收據照片，5 MB 內，圖片 | 群組成員 | 群組成員 | 刪除群組時由客戶端或後端刪整個前綴 |
| `groups/{groupId}/cover/{file}` | 群組封面，2 MB 內，圖片 | 群組成員 | 群組成員 | 同上 |
| `exports/{groupId}/{random}.csv`、`exports/{uid}/{ledgerId}/{random}.csv`（個人帳本） | LINE 內匯出 CSV 用的暫存檔 | 簽名網址 | 後端 | bucket 生命週期規則 1 天後刪除 |

## 5. 查詢與索引

| 查詢 | 位置 | 說明 |
|---|---|---|
| `groups where members array-contains uid order by createdAt desc` | 首頁、設定頁 | 需要複合索引 |
| `groups/{id}/{expenses,incomes,settlements} order by createdAt desc`，加月份範圍 `createdAt >=、<` | 群組頁 | 單一欄位範圍加排序，內建索引即可；「全部」會載入整個子集合 |
| 各子集合 `order by createdAt limit 1` | 群組頁 | 取得最早與最晚月份 |
| `users/{uid}/paymentMethods where isPublic == true` | 轉帳頁 | 看對方的公開收款方式 |
| `identities where uid == uid` | 後端（合併、刪除、列出） | 反查 |
| `groups where members array-contains uid` | 後端（合併、退出） | 反查成員所在群組 |

複合索引定義放在 `firestore.indexes.json`（2026-11-23 起進版本控制，目前只有首頁那一條）。**CI 的部署指令沒有包含 `firestore:indexes`**（避免部署帳號權限不足時連帶讓函式部署失敗），新增或修改索引要手動部署：`firebase deploy --only firestore:indexes --project catsplit-app`。部署只會建立檔案裡有的索引，不會刪掉主控台已存在的其他索引（非互動模式不會自動刪除，要刪需另外加 `--force`）。

## 6. 分析：資料量變大時會發生什麼（推論，未實測）

目前的規模很小（LINE 使用者 6 位），以下是依程式結構的推論，不是量測結果。

| 面向 | 目前做法 | 規模變大的影響 |
|---|---|---|
| 首頁 | 單一查詢列出自己的群組，即時訂閱 | 群組數多時每個群組文件都會被讀；群組文件內含完整 `memberProfiles` 與彙總，單份不大（成員上限 50）。影響與「自己的群組數」成正比，與全站用戶數無關 |
| 群組頁 | 依月份範圍載入帳目 | 單月帳目多沒問題；選「全部」會載入整個群組歷史 |
| 編輯、刪除帳目 | `recomputeGroupAggregates` 讀取三個子集合**全部**文件 | 單次成本與該群組歷史帳目數成正比；活躍的長期群組會越來越貴、越來越慢 |
| 同步名稱頭像 | 每個人在登入時寫入自己所在的每個群組 | 寫入量與「自己的群組數」成正比，每次改暱稱都會觸發 |
| 刪除群組 | 後端 `recursiveDelete`（2026-11-23 起；原本客戶端用單一 `writeBatch`，帳目超過約 499 筆會刪不掉） | 已沒有 500 筆上限。已用 600 筆帳目的群組在模擬器實測刪除成功 |
| 帳號合併、刪除我的資料 | 後端掃 `groups where members array-contains` 再逐一搬移 | 與自己的群組數、帳目數成正比，有 Cloud Functions 逾時風險（合併已分階段可重試） |
| 個人記帳（P12，2026-11-25 上線） | 帳本巢狀在 `users/{uid}/ledgers/{id}` 底下，不放彙總在父文件；月檢視查單月帳目（即時訂閱），趨勢與年檢視一次性讀取各月／整年帳目，匯出與備份讀整個帳本 | 帳目沒有數量上限，**讀取量隨帳目數線性成長**（每天 20 筆的人看一次年度約讀 7,000 筆），目前用量遠低於免費額度；刪除與合併走後端 `recursiveDelete`／分批。細節與升級路徑見[個人記帳](personal-ledger.md) |

## 7. 待決議（提案，尚未決定）

依重要性排序，每項都可以獨立決定與執行。

1. ~~把複合索引放進版本控制~~ 已完成（2026-11-23）。檔案內容依程式裡的查詢寫成，尚未與主控台現有索引逐一比對；要比對可執行 `firebase firestore:indexes --project catsplit-app` 匯出現有索引。
2. ~~彙總的整批重算與檢查工具~~ 已完成（2026-11-23），做成 GitHub Actions 維運工具而不是後端端點：不新增對外的權限面，且與 App 共用同一份重算函式。
3. ~~**P12 資料結構先設計再動手**~~ 已完成（2026-11-25），結果見[個人記帳](personal-ledger.md)：個人帳目有自己的欄位（單一金額、統計金額、帳戶影響），不重用群組的 `payments`／`splits`；不存彙總（月總額用查詢計算）；與群組帳目互通用「快照」（固定 id、可匯入成一般帳目）。當時要決定的是
   - 個人帳目是否與群組帳目共用同一套欄位（`payments`、`splits` 是群組專用，個人帳目只需要單一金額）。
   - 彙總要不要存（建議個人帳目的月總額用查詢計算，或另存**每月一份**的小文件，不要放在一個持續成長的父文件）。
   - 與群組帳目互通用「快照」還是「參照」。
4. **名稱的單一來源**：決定 `users/{uid}.name` 與 `settings/profile.nickname` 的分工，以及是否讓 `memberProfiles` 繼續由客戶端寫。
5. **`memberProfiles` 的更新方式**：如果要降低「各人前端寫每個群組」的成本，可改成後端在名稱變更時觸發；代價是多一個後端函式。
6. ~~刪除群組統一走後端~~ 已完成（2026-11-23）。
7. ~~統一 uid 格式~~ 已完成（2026-11-23）：新的 LINE 使用者直接用 `u_`，舊使用者已全部轉移並驗證（餘額經群組彙總檢查仍一致），**舊格式的相容程式與一次性遷移工具已移除**（git 歷史 `00e87f3` 可取回）。
