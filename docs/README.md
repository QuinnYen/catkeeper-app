# 文件索引

分三類：**guides** 描述現在的程式（改功能時要同步更新）、**research** 是一次性研究（有日期，不會隨程式更新）、**specs** 是規劃（進行中與待辦的 backlog；已完成的 spec 不保留，長期說明放在 guides）。

## guides — 現行功能與維運

| 文件 | 內容 |
|---|---|
| [專案結構](guides/architecture.md) | 目錄說明、技術棧、PWA、網頁版版型 |
| [資料模型](guides/data-model.md) | Firestore 集合、欄位、索引、查詢與成本 |
| [身分與訪客](guides/identity-and-guests.md) | LINE／Google 登入、帳號綁定與合併、訪客與認領 |
| [安全與維運](guides/operations.md) | rules、CORS、換網域、備份、已知取捨與待辦 |
| [多國語言](guides/i18n.md) | 字典與 `t()`、語言判定、分類與付款方式代碼 |
| [暗黑模式](guides/theme.md) | 主題切換、`--cs-*` 顏色變數與 `check:colors` |
| [貨幣與匯率](guides/currency.md) | 貨幣清單、基準幣、母國貨幣、結算取整 |
| [逐項分帳與收據辨識](guides/itemized-split.md) | 逐項分帳的資料與計算規則、收據辨識流程、折扣與差額處理、限制 |
| [使用者權限](guides/permissions.md) | admin、vip、paid、free 的權限對照表、`plans` 資料與 rules、邀請碼兌換與管理員頁 |
| [收款方式](guides/payment-methods.md) | 支援的收款方式、資料結構、可見範圍 |
| [儲蓄目標](guides/savings-goals.md) | 頁面、資料結構、金額規則與刪除流程 |
| [個人記帳](guides/personal-ledger.md) | 多帳本、帳戶、多幣別帳目、圖表與預算、類別、固定收支、期間設定、群組同步、CSV 匯入匯出、雲端備份 |
| [雲端備份的 Google Cloud 設定](guides/gcp-drive-backup-setup.md) | Drive API、OAuth 同意畫面、密鑰、Cloud Scheduler 的設定步驟與常見錯誤（已完成，留作重建環境用） |
| [啟動速度](guides/startup-performance.md) | 登入快速路徑與載入策略 |
| [搜尋排名維護（SEO）](guides/seo-maintenance.md) | `/learn/` 說明網站的結構與維護、部署後與上線後的檢查清單、可再做的內容 |

## research — 研究報告

| 文件 | 內容 |
|---|---|
| [LINE 平台 API 研究（2026-11）](research/line-platform-research-2026-11.md) | LIFF、LINE Login、Messaging API、LINE MINI App、費用；P17 群組 Bot 的依據 |

## specs — 規劃

- [Specs 與 Backlog 索引](specs/README.md)：進行中與待辦項目（P17、P19 離線、P20 上架 Google Play、P25 付費功能（含 P28 雲端備份的待實測與後續）、P27 PWA 小工具等）；P 編號總表見 [p-index.md](p-index.md)。

## 整理規則

- 新功能上線後，要長期維護的說明放進 `guides/`；該功能的 spec 完成後直接刪除，並從 `specs/README.md` 的表格移除。
- 引用文件路徑時用 `docs/<分類>/<檔名>`，搬檔後用 grep 檢查舊路徑。
- 只改文件的 push 不會觸發部署（workflow 設定了 `paths-ignore`）。
