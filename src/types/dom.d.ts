// 瀏覽器非標準但本專案會用到的 API
interface Navigator {
  /** Network Information API（Chrome／Android）；saveData 是「節省流量」模式 */
  connection?: { saveData?: boolean }
  /** iOS Safari 加到主畫面後才有（PWA standalone） */
  standalone?: boolean
}
