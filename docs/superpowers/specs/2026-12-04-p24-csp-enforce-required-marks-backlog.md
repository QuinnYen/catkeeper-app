# CSP 改強制與必填紅星擴充

日期：2026-12-04　狀態：backlog（尚未動工；動工前先走設計流程）。

## A. CSP 由 Report-Only 改強制

現況：`index.html` 與 `sharePage` 送的是 `Content-Security-Policy-Report-Only`，違規報告由 `cspReport`（asia-east1）收進 Cloud Logging，Logs Explorer 搜尋 `csp-violation`。

- [ ] 收集一段時間（建議至少兩週）的違規報告，逐條分類：真的要放行、第三方外掛造成、可移除。
- [ ] 已知要處理：`browser-image-compression` 的 Web Worker 會從 `cdn.jsdelivr.net` 載入。選項：改成自己打包（worker 隨 App 一起發佈，連同 `worker-src` 收斂）、或在 `script-src`／`worker-src` 明確放行該網域。傾向前者，少一個第三方依賴。
- [ ] 確認 reCAPTCHA Enterprise（App Check）、Firebase Auth、LIFF、Gemini 辨識（走自己的雲端函式，不需放行）、Google Fonts 等實際用到的網域都在白名單內。
- [ ] 先在少數入口（例如只有 `sharePage`）切強制，觀察後再切 `index.html`。
- [ ] 切強制後保留 `report-uri`，上線第一週每天看一次違規報告；備好退回 Report-Only 的步驟。
- [ ] 更新 `docs/guides/operations.md` 的 CSP 段落。

## B. 必填紅星 `*` 擴充到其他表單

現況：新增／編輯支出表單的必填欄位（項目名稱、金額、逐項分帳、匯率）已有紅色 `*`（`RequiredMark`）。

- [ ] 盤點其他表單的必填欄位：建立群組、轉帳／結算、預算設定、重複性支出、收入／贊助、個人記帳。
- [ ] 沿用同一個 `RequiredMark` 元件，並確認 `aria-required` 一併加上。
- [ ] i18n 與無障礙：星號只當視覺提示，不放進 label 文字；螢幕報讀器靠 `aria-required`。
- [ ] 補一則簡短測試或手動檢查清單，避免之後新增欄位漏標。
