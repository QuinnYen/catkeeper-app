// App 內的更新公告（點版本號打開，見 components/LegalLinks.tsx）。只寫中文，英文介面也顯示同一份。
// 打包 aab 的 workflow 也讀這份當 Play 版本資訊。
// 使用者感受得到的改動上線時，在最上面加一行：[日期, 一句白話]。
export const CHANGELOG: readonly (readonly [date: string, text: string])[] = [
  ['2026-12-30', '開頁面時先顯示版面輪廓，不再只有「載入中」三個字'],
  ['2026-12-29', 'Android App 的贊助改用 Google Play 付款，也能恢復購買'],
  ['2026-12-28', '匯率旅程可以標示「已結束」'],
  ['2026-12-28', '按鈕和彈窗換了新外觀'],
  ['2026-12-24', '群組頁新增「今月」按鈕，一鍵回到本月'],
]
