# Specs 與 Backlog 索引

取代原 `todo.md`（2026-11-14 移除）。已完成並上線的項目不保留 spec，長期說明在 `docs/guides/`。文件總索引見 [`docs/README.md`](../README.md)。`[ ]` 未開始　`[~]` 進行中。已完成的功能（P0 共用基礎、P1 多國語言、P2 網頁版置中、P3 收入、P4 預算第一版、P10 統計趨勢範圍、P11 CSV 匯出美化、P13 群組頁改版、P8 群組分類預算、P9 群組重複性支出與收入）見 `README.md` 與 `docs/`。

**每項完成時都要做**：`npm run lint`、`npm test`、`npm run build`；更新 `README.md` 功能清單與相關 `docs/`；涉及 rules 或 functions 的，**rules 與前端放在同一個 PR**（CI 推 `main` 就部署，新欄位沒有 rules 會在正式環境被拒絕）；rules 改動要有測試（`npm run test:rules`）並用兩個帳號實測（見 `docs/guides/operations.md`）。

## 其他 Backlog

| # | 項目 | 檔案 | 狀態 |
|---|---|---|---|
| P17 | 群組 Bot 與 LINE 群組綁定 | `2026-11-14-p17-line-group-bot-backlog.md` | [ ] |
| P19 | 離線使用（個人記帳優先；Firestore 離線快取、Service Worker 外殼） | `2026-11-26-p19-offline-backlog.md` | [ ] |
| P20 | App 化：上架 Google Play（TWA） | `2026-11-26-p20-app-packaging-backlog.md` | [ ] |
| P25 | 付費功能切割、購買管道、App 內贊助頁入口 | `2026-12-07-p25-paid-features-backlog.md` | [ ] |
| P26 | 外部 CSV 導入（一次性，已完成；程式暫留到 P28 完成） | `2026-12-07-p26-csv-import-backlog.md` | [x] 由 P28 接手 |
| P27 | PWA 桌面小工具（可行性調查） | `2026-12-07-p27-pwa-widget-backlog.md` | [ ] |
| P28 | 匯入／匯出 CSV（取代 JSON 備份；接手 P26） | `2026-12-10-p28-csv-import-export-backlog.md` | [ ] spec 草稿，待確認 |

編號對照見 [`docs/p-index.md`](../p-index.md)：新項目一律取總表最後一號的下一號，不重用舊編號。
