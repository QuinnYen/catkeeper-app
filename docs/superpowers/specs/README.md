# Specs 與 Backlog 索引

取代原 `todo.md`（2026-11-14 移除）。已完成並上線的設計與計畫（P14、P12、匯率頁）搬到 [`../archive/`](../archive/)。文件總索引見 [`docs/README.md`](../../README.md)。`[ ]` 未開始　`[~]` 進行中。已完成的功能（P0 共用基礎、P1 多國語言、P2 網頁版置中、P3 收入、P4 預算第一版、P10 統計趨勢範圍、P11 CSV 匯出美化、P13 群組頁改版）見 `README.md` 與 `docs/`。

**每項完成時都要做**：`npm run lint`、`npm test`、`npm run build`；更新 `README.md` 功能清單與相關 `docs/`；涉及 rules 或 functions 的，**rules 與前端放在同一個 PR**（CI 推 `main` 就部署，新欄位沒有 rules 會在正式環境被拒絕）；rules 改動要有測試（`npm run test:rules`）並用兩個帳號實測（見 `docs/guides/operations.md`）。

## 平台化路線

個人記帳、旅遊分帳、儲蓄目標、匯率計算整合，不依賴 LINE。依序：P14 → P12 → 匯率頁 → P18。架構決策（同一專案、`src/features/*` 功能模組分界、不拆微服務）見 P14 spec 開頭。

| # | 項目 | 檔案 | 狀態 |
|---|---|---|---|
| P14 | 獨立帳號：多種登入方式與帳號綁定 | [設計](../archive/2026-11-14-p14-identity-design.md)、[計畫](../archive/2026-11-23-p14-identity-plan.md) | 已完成並上線（2026-11-23） |
| P12 | 個人記帳（多帳本、帳戶、群組快照同步） | [設計](../archive/2026-11-14-p12-personal-ledger-design.md)、[計畫](../archive/2026-11-24-p12-ledger-plan.md)、現行說明 [個人記帳](../../guides/personal-ledger.md) | 已完成並上線（2026-11-25）：含設定頁四個分頁（基本、進階、分帳、資料）、固定收支、預算、年度檢視、CSV 與備份；待做項目見 guide 最後的「尚未做」 |
| — | 匯率頁與旅程記帳 | [設計](../archive/2026-11-26-fx-page-design.md)、現行說明 [個人記帳](../../guides/personal-ledger.md)「旅程帳目與匯率頁」；其他小功能仍在 `2026-11-14-fx-page-and-misc-backlog.md` | 已完成並上線（2026-11-26）：多列換算計算機、實付（免稅與刷卡）、旅程記帳、設定與自訂匯率、旅程垃圾桶（30 天自動清除） |
| P18 | 首頁大改版：四大功能整合 | `2026-11-14-p18-home-redesign-backlog.md` | 第一階段已完成（2026-11-24）：主導覽列與 `/fx` 佔位頁；摘要卡片、`src/features/*` 搬移可以開始 brainstorm（P12、匯率頁都已完成） |

## 其他 Backlog

| # | 項目 | 檔案 | 狀態 |
|---|---|---|---|
| P7 | 逐項分帳（第一階段手動逐項、第二階段收據辨識） | `2026-12-03-p7-itemized-split.md`；版面示意 `docs/superpowers/design/p7-mockups/`；辨識模型比較腳本 `scripts/receipt-eval/` | 第一階段已實作，待實機驗收；第二階段已實作，待實機驗收 |
| P8 | 分類預算 | `2026-11-14-p8-category-budget-backlog.md` | [ ] |
| P9 | 重複性支出 | `2026-11-14-p9-recurring-expense-backlog.md` | [ ] |
| P17 | 群組 Bot 與 LINE 群組綁定 | `2026-11-14-p17-line-group-bot-backlog.md` | [ ] |
| P19 | 離線使用（個人記帳優先；Firestore 離線快取、Service Worker 外殼） | `2026-11-26-p19-offline-backlog.md` | [ ] |
| P20 | App 化：上架 Google Play（TWA） | `2026-11-26-p20-app-packaging-backlog.md` | [ ] |
| P21 | 改名「貓掌櫃 CatKeeper」、自訂網域 `catkeeper.org` 與 Google OAuth 品牌驗證（已完成，Google 審核已通過） | `2026-11-30-p21-custom-domain-oauth-backlog.md` | 已完成 |
| P22 | 強化搜尋排名：`/learn/` 說明與教學靜態網站（取代 `about.html`；情境教學、功能說明、FAQ）、App 內入口、分享圖、效能 | `2026-12-01-p22-seo-ranking-backlog.md` | [~] 進行中，暫停（中英文說明網站已上線，待辦見該檔末段） |
| P23 | 結算建議改成真正的最少轉帳次數（現行算法在少數情況會多一筆；選項：修算法或改文字） | `2026-12-02-p23-settle-min-transfers-backlog.md` | [ ] |
| P24 | CSP 由 Report-Only 改強制；必填紅星 `*` 擴充到其他表單 | `2026-12-04-p24-csp-enforce-required-marks-backlog.md` | [ ] |
