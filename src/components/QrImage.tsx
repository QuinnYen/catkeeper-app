// 把掃描儲存的 QR Code 內容畫回圖片（qrcode 套件動態載入，只有看到 QR 時才下載）。圖片底色固定白色，深色模式下也要能被掃描
import { useEffect, useState } from 'react'

const QrImage = ({ text, size = 220, alt }: { text: string; size?: number; alt: string }) => {
  const [result, setResult] = useState({ text: '', src: '' })
  useEffect(() => {
    let cancelled = false
    import('qrcode')
      .then(({ default: QRCode }) => QRCode.toDataURL(text, { width: size * 2, margin: 2, errorCorrectionLevel: 'M' }))
      .then(url => { if (!cancelled) setResult({ text, src: url }) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [text, size])
  return (
    <div style={{ width: size, height: size, maxWidth: '100%', margin: '0 auto', background: '#fff', borderRadius: 6, overflow: 'hidden' }}>
      {result.text === text && <img src={result.src} alt={alt} width={size} height={size} style={{ display: 'block', width: '100%', height: '100%' }} />}
    </div>
  )
}

export default QrImage
