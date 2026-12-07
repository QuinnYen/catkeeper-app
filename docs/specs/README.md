# Specs 與 Backlog 索引

取代原 `todo.md`（2026-11-14 移除）。已完成並上線的項目不保留 spec，長期說明在 `docs/guides/`。文件總索引見 [`docs/README.md`](../README.md)。`[ ]` 未開始　`[~]` 進行中。已完成的功能（P0 共用基礎、P1 多國語言、P2 網頁版置中、P3 收入、P4 預算第一版、P10 統計趨勢範圍、P11 CSV 匯出美化、P13 群組頁改版、P8 群組分類預算）見 `README.md` 與 `docs/`。

**每項完成時都要做**：`npm run lint`、`npm test`、`npm run build`；更新 `README.md` 功能清單與相關 `docs/`；涉及 rules 或 functions 的，**rules 與前端放在同一個 PR**（CI 推 `main` 就部署，新欄位沒有 rules 會在正式環境被拒絕）；rules 改動要有測試（`npm run test:rules`）並用兩個帳號實測（見 `docs/guides/operations.md`）。

## 其他 Backlog

| # | 項目 | 檔案 | 狀態 |
|---|---|---|---|
| P9 | 重複性支出 | `2026-11-14-p9-recurring-expense-backlog.md` | [ ] |
| P17 | 群組 Bot 與 LINE 群組綁定 | `2026-11-14-p17-line-group-bot-backlog.md` | [ ] |
| P19 | 離線使用（個人記帳優先；Firestore 離線快取、Service Worker 外殼） | `2026-11-26-p19-offline-backlog.md` | [ ] |
| P20 | App 化：上架 Google Play（TWA） | `2026-11-26-p20-app-packaging-backlog.md` | [ ] |
| P21 | 付費功能切割、購買管道、App 內贊助頁入口 | `2026-12-07-p21-paid-features-backlog.md` | [ ] |
| P22 | 外部 CSV 導入（一次性，用完刪除） | `2026-12-07-p22-csv-import-backlog.md` | [ ] |
| P23 | PWA 桌面小工具（可行性調查） | `2026-12-07-p23-pwa-widget-backlog.md` | [ ] |

編號說明：P21–P23 是 2026-12-07 新加的項目。更早的文件裡也出現過這三個編號，意思不同：`docs/research/line-platform-research-2026-11.md` 的 P21–P23 是研究文件自己的 LINE 功能清單；`P23` 在程式註解與 `docs/guides/seo-maintenance.md` 指「最少轉帳次數演算法」（已完成）；P20 裡的「P21 已換好」指自訂網域（已完成）。
