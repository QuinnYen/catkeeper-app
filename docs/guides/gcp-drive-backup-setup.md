# Google Cloud 主控台設定：雲端備份（Drive appDataFolder）

> **狀態（2026-12-10）：以下步驟都已完成並驗證**（Drive API、同意畫面正式版含 `drive.appdata`、密鑰 `GOOGLE_OAUTH_CLIENT_SECRET`、Cloud Scheduler、部署用服務帳號的 Scheduler 管理員角色）。本檔留作日後重建環境或換專案時的步驟。
> 對象：維護者（非工程師也能照做）。專案 ID：`catsplit-app`。
> 這些步驟只能用你的 Google 帳號在 <https://console.cloud.google.com/> 操作，Claude 做不到。
> 標「未核對」的名稱是依官方文件推測，畫面若不同請以實際為準，並回報給 Claude。

## 步驟 0：確認在正確的專案
1. 開 <https://console.cloud.google.com/>，左上角專案選單選 `catsplit-app`。
2. 確認：右上或選單顯示的專案 ID 是 `catsplit-app`（與 `.firebaserc` 相同）。

## 步驟 1：啟用 Google Drive API
1. 選單 → 「API 和服務」→「程式庫」。
2. 搜尋 `Google Drive API` → 按「啟用」。
3. 驗證：「已啟用的 API 和服務」清單看得到 Google Drive API。

## 步驟 2：OAuth 同意畫面（Google Auth Platform）
官方說明：<https://support.google.com/cloud/answer/15544987>
新版介面左側有四區：品牌塑造 Branding、目標對象 Audience、用戶端 Clients、資料存取 Data Access（中文名稱未核對）。

1. **Branding**：應用程式名稱（貓掌櫃）、使用者支援電子郵件、
   應用程式首頁 `https://catkeeper.org`、隱私權政策 `https://catkeeper.org/privacy.html`、
   服務條款 `https://catkeeper.org/terms.html`、授權網域 `catkeeper.org`、開發人員聯絡信箱。
   說明：<https://support.google.com/cloud/answer/15549049>
2. **Data Access**：按「新增或移除範圍」，勾選或手動輸入
   `https://www.googleapis.com/auth/drive.appdata`（只能存取本 App 的隱藏資料夾，屬非敏感範圍，不需審查）。儲存。
3. **Audience**：使用者類型選「外部」；發布狀態從「測試」改成「**正式版 / In production**」。
   - 一定要改：測試狀態下的 refresh token 7 天就失效，自動備份會中斷。
   - 非敏感範圍通常不用送審；若畫面要求品牌驗證，照 <https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification> 辦。
4. 驗證：Audience 頁顯示「正式版」。

## 步驟 3：OAuth 用戶端（Clients）
說明：<https://support.google.com/cloud/answer/15549257>
1. 開啟既有的「Web 應用程式」用戶端（ID 開頭 `210729139240-84a2bkkvtklu8qkj0fqhrgh9qu8l8goi`）。
2. 「已授權的 JavaScript 來源」應有：
   `https://catkeeper.org`、`https://catsplit-app.firebaseapp.com`、`http://localhost:5173`。
3. 授權碼流程（彈窗模式）的 redirect URI 預設為呼叫頁面的來源（官方：<https://developers.google.com/identity/oauth2/web/guides/use-code-model>）。
   伺服器換 token 時的 redirect_uri 用 `postmessage`（官方文件未明載，實測連接成功）；若換了網域或用戶端，連接時出現 `redirect_uri_mismatch` 就回頭檢查這裡。
4. 在用戶端頁面按「新增密鑰」取得 client secret（只會顯示一次，不要貼到聊天或存進程式碼）。

## 步驟 4：把 client secret 存進 Secret Manager（PowerShell）
```powershell
cd <專案資料夾>
firebase login
firebase functions:secrets:set GOOGLE_OAUTH_CLIENT_SECRET --project catsplit-app
```
執行後會提示貼上密鑰（貼上後不會顯示）。密鑰名稱 `GOOGLE_OAUTH_CLIENT_SECRET` 是我預計使用的，完成後請告訴我「已設定」即可，不要貼內容。

## 步驟 5：啟用排程相關 API
- 「API 和服務」→「程式庫」啟用：**Cloud Scheduler API**、**Secret Manager API**（若已因其他密鑰啟用則略過）。
- Cloud Functions 第 2 代另需 Cloud Build、Cloud Run、Eventarc、Artifact Registry（部署過後通常已啟用）。
- 費用：Cloud Scheduler 每個帳單帳戶有免費額度（約 3 個工作免費，未核對，請看 <https://cloud.google.com/scheduler/pricing>）。

## 步驟 6：另外建議（與雲端備份無關但互補）
Firebase 主控台 → Firestore → 備份：設定每日排程（保留 7 天）與每週排程（保留 4～8 週）。

## 補充：部署用服務帳號要有 Cloud Scheduler 權限
部署排程函式（`driveBackupDaily`、`driveTxBackupWeekly`）時，GitHub Actions 用的服務帳號要有 `roles/cloudscheduler.admin`，否則部署會失敗；設定 secret 後函式的執行帳號也要能讀取（Secret Manager Secret Accessor）。
```bash
gcloud projects add-iam-policy-binding catsplit-app --member="serviceAccount:<服務帳號信箱>" --role="roles/cloudscheduler.admin"
```

## 常見錯誤
| 現象 | 原因 / 處理 |
|---|---|
| 備份約 7 天後失效 | 同意畫面仍是「測試」，改正式版後使用者要重新授權一次 |
| `redirect_uri_mismatch` | 來源或 redirect URI 與用戶端設定不一致 |
| `invalid_grant` | 使用者撤銷授權或 token 逾 6 個月未用；App 會標記停用並提示重新授權 |
| 看到「Google 尚未驗證這個應用程式」 | 品牌未驗證或仍在測試；`drive.appdata` 非敏感，通常正式版後不會出現 |
| `access_denied` | 測試狀態下使用者不在測試名單 |

## 分工
- 只能由有 Google Cloud 權限的人做：以上所有主控台操作、`firebase login`、設定 secret。
- 程式、測試、文件由 Claude 處理；任何人都不該把密鑰貼到聊天或存進程式碼。
