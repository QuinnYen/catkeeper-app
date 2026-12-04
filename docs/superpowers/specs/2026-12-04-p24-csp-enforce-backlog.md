# P24 CSP 改強制

日期：2026-12-04　狀態：backlog（尚未動工；動工前先走設計流程）。必填紅星擴充已完成並移出本檔（2026-12-04）。

## CSP 由 Report-Only 改強制

現況：`index.html` 與 `sharePage` 送的是 `Content-Security-Policy-Report-Only`，違規報告由 `cspReport`（asia-east1）收進 Cloud Logging，Logs Explorer 搜尋 `csp-violation`。

- [ ] 收集一段時間（建議至少兩週）的違規報告，逐條分類：真的要放行、第三方外掛造成、可移除。
- [ ] 已知要處理：`browser-image-compression` 的 Web Worker 會從 `cdn.jsdelivr.net` 載入。選項：改成自己打包（worker 隨 App 一起發佈，連同 `worker-src` 收斂）、或在 `script-src`／`worker-src` 明確放行該網域。傾向前者，少一個第三方依賴。
- [ ] 確認 reCAPTCHA Enterprise（App Check）、Firebase Auth、LIFF、Gemini 辨識（走自己的雲端函式，不需放行）、Google Fonts 等實際用到的網域都在白名單內。
- [ ] 先在少數入口（例如只有 `sharePage`）切強制，觀察後再切 `index.html`。
- [ ] 切強制後保留 `report-uri`，上線第一週每天看一次違規報告；備好退回 Report-Only 的步驟。
- [ ] 更新 `docs/guides/operations.md` 的 CSP 段落。
