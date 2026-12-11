// 貨幣的圓形國旗（圖檔在 public/flags/，見該資料夾的 README.txt）。裝飾用：旁邊一定有代碼或名稱，所以 alt 留空。
// 圖檔載入失敗（離線又沒有瀏覽器快取）時留一個同大小的空位，版面不會跳動。
import { useState } from 'react'
import { CURRENCIES } from '../config/currencies'

// 換圖檔時加一，網址的 ?v= 才會變（firebase.json 對 /flags/** 設一年快取）
export const FLAG_VERSION = 1

const CurrencyFlag = ({ code, size = 20 }: { code: string; size?: number }) => {
  const [failed, setFailed] = useState(false)
  const country = CURRENCIES.find((c) => c.code === code)?.country
  const box = { width: size, height: size, flexShrink: 0, borderRadius: '50%' }
  if (!country || failed) return <span aria-hidden="true" style={box} />
  return (
    <img
      src={`/flags/${country}.svg?v=${FLAG_VERSION}`} alt="" width={size} height={size} loading="lazy" decoding="async" draggable={false}
      onError={() => setFailed(true)}
      style={{ ...box, objectFit: 'cover', boxShadow: '0 0 0 0.5px var(--cs-border)' }}
    />
  )
}

export default CurrencyFlag
