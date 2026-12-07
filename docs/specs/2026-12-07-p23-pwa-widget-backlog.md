# P23 PWA 桌面小工具（可行性調查）

日期：2026-12-07　狀態：backlog（只有概要，先做可行性調查再決定要不要做）

目標：調查貓掌櫃這個 PWA 能不能做出「桌面小工具」（例如顯示本月支出、預算進度、一鍵新增帳目的捷徑），以及值不值得做。

## 初步了解（未查證，調查時要用官方文件與實機確認）

- **Windows 11**：Microsoft Edge 支援 PWA 小工具（manifest 的 `widgets` 成員，內容用 Adaptive Cards 描述，由 Service Worker 提供資料）。只限 Windows 11 的 Edge，不是跨平台標準。
- **Android**：PWA 本身做不出主畫面小工具。若 P20 用 TWA 上架，TWA 也不提供小工具；要做得改寫原生 Android 程式（App Widget），範圍與 P20「不重寫程式」的原則衝突。
- **iOS**：PWA 沒有小工具能力，要原生 App。
- 較輕量的替代：manifest 的 `shortcuts`（長按 App 圖示出現「新增支出」等捷徑）。Android 的 Chrome 與部分桌面瀏覽器支援，實作簡單，可以先評估這個。

## 要調查的事

1. 目前主要使用者用什麼裝置（手機為主，且多半在 LINE 內開啟）：LINE 內建瀏覽器根本不是 PWA 環境，小工具對他們沒有作用。
2. Windows 11 Edge 的小工具要不要做：使用者族群是否夠大。
3. `shortcuts` 是否足以滿足「快速新增」的需求。
4. 若真要 Android 小工具，是否值得獨立成 P20 之後的原生專案。

## 預期結論的方向

- 先確認需求場景，再決定。很可能的結果是：先做 `manifest.webmanifest` 的 `shortcuts`（成本低），桌面小工具暫不做或只列為 P20 之後的選項。

## 相關

- [P20 App 化](2026-11-26-p20-app-packaging-backlog.md)
- [P19 離線使用](2026-11-26-p19-offline-backlog.md)：小工具需要 Service Worker 提供資料，與離線外殼的設計會互相影響。
