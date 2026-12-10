# P28 匯入／匯出 CSV 與雲端備份

日期：2026-12-10　狀態：**已實作並部署，Quinn 驗證了雲端備份連接；其餘待實測**（見最後「待實測」）。
長期說明在 [`docs/guides/personal-ledger.md`](../guides/personal-ledger.md)（CSV 格式與流程、雲端備份、維護者內部資訊）與 [`docs/guides/permissions.md`](../guides/permissions.md)（付費閘門）；Google Cloud 前置設定在 [`docs/guides/gcp-drive-backup-setup.md`](../guides/gcp-drive-backup-setup.md)。本檔只留決定與取捨的紀錄，驗證完成後可刪除（已完成的項目不保留 spec）。

## 已決定（Quinn，2026-12-10）

- **只用 CSV 做匯入匯出**，格式固定、不隨語言變、表頭固定英文、帶帳目 `id`，匯出的檔案可原樣再匯入（依表頭名稱對應，不依欄位順序）。
- **只接受本系統匯出的 CSV**：一次性匯入（P26）與舊格式都已移除，其他格式回「這不是由本系統匯出的 CSV」。P26 的轉換器可由 git `cb06064` 取回。
- 第一版只做支出與收入（轉帳與群組快照不匯出）；整個帳本與單一旅程是同一套邏輯（旅程篩選）。
- **收費**：匯出 CSV 付費（`useCsvGate`），**匯入免費**；雲端備份免費。付費區塊用 `PaidSection`（免費者淺橘＋「付費」標籤，已付費中性＋「已解鎖」，載入中中性）。
- **入口**統一在「設定 → 帳號」（登入方式下面）；舊的三處入口已刪，記帳設定「資料」分頁只留前往連結。
- 匯出前彈窗選範圍：全部、本月、上個月、今年、過去 30 天、自訂；另有旅程篩選。「本月／今年」以當天為基準並依帳本的月開始日、年開始月。
- 欄位順序：人看得懂的在前、系統用的在後（見 personal-ledger.md）。
- **空帳號匯入**：預覽列出旅程／帳戶／自訂類別三張對應表，預設「依檔案新建」，可改對應現有項目；帳戶期初餘額可補填（預設 0，CSV 帶不了期初餘額）；統計幣別與檔案不同時以帳本統計幣別重算，缺匯率的列要按「以目前匯率補算」；多幣別旅程每筆保持原幣別。
- **JSON 備份與還原完全移除**（含 `exportCsv` 的 json 格式）。影響：手上有舊 JSON 檔的人無法再還原。
- **雲端備份**：免費、自動，存到使用者自己 Google 雲端硬碟的隱藏資料夾（appDataFolder，`drive.appdata`）；設定檔每天一次，帳目每週一次（CSV，保留 4 份）；還原只補缺、不覆蓋。卡片極簡：只顯示「帳本設定」與時間，按鈕「同步／還原／中斷」。**帳目備份刻意不對使用者顯示**（見 personal-ledger.md「維護者內部資訊」）。

## 實作概要

| 項目 | 位置 |
|---|---|
| CSV 匯入匯出 | `src/features/fx/tripCsv/*`（`export.js`、`parse.js`、`plan.js`、`write.js`、`exportRange.js`、`TripCsvPanel.jsx`、`AccountCsvSection.jsx`、`importBridge.js`） |
| 雲端備份前端 | `src/features/cloudBackup/*`（`settingsBackup.js`、`googleCode.js`、`write.js`、`CloudBackupCard.jsx`、`RestoreDialog.jsx`）、`src/utils/driveBackupApi.js` |
| 雲端備份後端 | `functions/driveBackup.js`；`functions/index.js` 的 `connectDrive`、`disconnectDrive`、`driveStatus`、`driveBackupNow`、`readDriveBackups`、排程 `driveBackupDaily`（03:00）、`driveTxBackupWeekly`（04:00，每人間隔至少 6 天） |
| 憑證 | `driveBackups/{uid}`（refresh token，`firestore.rules` 全拒絕，測試 `firestore-tests/driveBackups.rules.mjs`）；密鑰 `GOOGLE_OAUTH_CLIENT_SECRET`（Secret Manager）。刪帳號與帳號合併都會撤銷 token 並刪憑證（合併為盡力而為，不擋合併） |

取捨與限制：
- 授權用 GIS `initCodeClient` 彈窗，伺服器換 token 的 `redirect_uri` 用 `postmessage`（Google 官方文件未明載，實測連接成功）。LINE 內建瀏覽器擋授權彈窗，連接按鈕停用並提示改用手機瀏覽器。
- 沒有做 refresh token 的應用層加密（靠 Firestore 預設加密＋客戶端全拒絕）；要加密需再多一把金鑰。
- OAuth 同意畫面必須是「正式版」，否則 refresh token 7 天失效；撤銷或 6 個月未用會 `invalid_grant`，卡片顯示需重新授權。
- 帳目備份：單帳本最多 5 萬筆（最新優先），CSV 超過 4MB 走 resumable 上傳，函式 1GiB／540 秒、480 秒時間預算，沒做完的人隔天補；每人每帳本各自處理，失敗互不影響。已刪除帳本的舊備份檔不會自動清。
- 設定備份只**新增缺少的項目**，不更新現有項目；欄位白名單目前漏了幾個欄位，見 [P25 的雲端備份調查](2026-12-07-p25-paid-features-backlog.md)。

## 待實測（Quinn）

- 設定備份：連接、同步、還原（補缺）、中斷（已驗證連接）。
- 每日與每週排程確實執行（函式日誌 `driveBackupDaily`、`driveTxBackupWeekly`）。
- 帳目備份檔真的出現在隱藏資料夾，且（開啟開關後）能經匯入預覽還原。
- 帳號合併後被併入帳號的憑證已清除（emulator 測試 `npm run test:merge`）。
- 匯出（日期範圍、旅程篩選）、匯入預覽與寫入、LINE 內建瀏覽器匯出下載、手機窄版面。
- Quinn 另外在 Firebase 啟用 Firestore 排程備份（每日留 7 天、每週留 4–8 週）。
