# Specs 與 Backlog 索引

取代原 `todo.md`（2026-11-14 移除）。已完成並上線的項目不保留 spec，長期說明在 `docs/guides/`。文件總索引見 [`docs/README.md`](../../README.md)。`[ ]` 未開始　`[~]` 進行中。已完成的功能（P0 共用基礎、P1 多國語言、P2 網頁版置中、P3 收入、P4 預算第一版、P10 統計趨勢範圍、P11 CSV 匯出美化、P13 群組頁改版）見 `README.md` 與 `docs/`。

**每項完成時都要做**：`npm run lint`、`npm test`、`npm run build`；更新 `README.md` 功能清單與相關 `docs/`；涉及 rules 或 functions 的，**rules 與前端放在同一個 PR**（CI 推 `main` 就部署，新欄位沒有 rules 會在正式環境被拒絕）；rules 改動要有測試（`npm run test:rules`）並用兩個帳號實測（見 `docs/guides/operations.md`）。

## 其他 Backlog

| # | 項目 | 檔案 | 狀態 |
|---|---|---|---|
| P8 | 分類預算 | `2026-11-14-p8-category-budget-backlog.md` | [ ] |
| P9 | 重複性支出 | `2026-11-14-p9-recurring-expense-backlog.md` | [ ] |
| P17 | 群組 Bot 與 LINE 群組綁定 | `2026-11-14-p17-line-group-bot-backlog.md` | [ ] |
| P19 | 離線使用（個人記帳優先；Firestore 離線快取、Service Worker 外殼） | `2026-11-26-p19-offline-backlog.md` | [ ] |
| P20 | App 化：上架 Google Play（TWA） | `2026-11-26-p20-app-packaging-backlog.md` | [ ] |
| P21 | 改名「貓掌櫃 CatKeeper」、自訂網域 `catkeeper.org` 與 Google OAuth 品牌驗證（已完成，Google 審核已通過） | `2026-11-30-p21-custom-domain-oauth-backlog.md` | 已完成 |
| P22 | 強化搜尋排名：`/learn/` 說明與教學靜態網站（取代 `about.html`；情境教學、功能說明、FAQ）、App 內入口、分享圖、效能 | `2026-12-01-p22-seo-ranking-backlog.md` | [~] 進行中，暫停（中英文說明網站已上線，待辦見該檔末段） |
| P24 | CSP 由 Report-Only 改強制（需先收集至少兩週違規報告） | `2026-12-04-p24-csp-enforce-backlog.md` | [ ] |
