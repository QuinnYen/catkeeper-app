// 解出 QR Code 的文字：優先用瀏覽器內建的 BarcodeDetector（Chrome／Android），沒有（iOS Safari、Firefox）就動態載入 jsQR。
// 兩個入口：decodeQrFromImageFile（相簿選圖或拍照）、decodeQrFromSource（相機畫面的一格）

// 收款碼內容可能很長（例如銀行轉帳 QR），但不應該無上限；與 firestore.rules 的 qr 上限一致
export const QR_MAX_LENGTH = 1000

interface QrDetector { detect(source: CanvasImageSource): Promise<{ rawValue?: string }[]> }
interface QrDetectorCtor {
  new (options: { formats: string[] }): QrDetector
  getSupportedFormats?: () => Promise<string[]>
}
const detectorCtor = () => (globalThis as { BarcodeDetector?: QrDetectorCtor }).BarcodeDetector

let detectorPromise: Promise<QrDetector | null> | undefined
const getDetector = (): Promise<QrDetector | null> => {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const Detector = detectorCtor()
      if (typeof Detector !== 'function') return null
      try {
        const formats = await Detector.getSupportedFormats?.()
        if (formats && !formats.includes('qr_code')) return null
        return new Detector({ formats: ['qr_code'] })
      } catch {
        return null
      }
    })()
  }
  return detectorPromise
}

// 從 canvas 解碼；回傳文字或 null
const decodeCanvas = async (canvas: HTMLCanvasElement): Promise<string | null> => {
  const detector = await getDetector()
  if (detector) {
    try {
      const codes = await detector.detect(canvas)
      if (codes[0]?.rawValue) return codes[0].rawValue
    } catch { /* 改用 jsQR */ }
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const { data, width, height } = ctx!.getImageData(0, 0, canvas.width, canvas.height)
  const { default: jsQR } = await import('jsqr')
  return jsQR(data, width, height, { inversionAttempts: 'attemptBoth' })?.data || null
}

const MAX_SIDE = 1600

// source：HTMLImageElement 或 HTMLVideoElement（含寬高）；縮到最長邊 1600 以內再解碼，避免大圖拖慢
export const decodeQrFromSource = async (source: CanvasImageSource, width: number, height: number) => {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  canvas.getContext('2d', { willReadFrequently: true })!.drawImage(source, 0, 0, canvas.width, canvas.height)
  return decodeCanvas(canvas)
}

export const decodeQrFromImageFile = async (file: Blob) => {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return await decodeQrFromSource(img, img.naturalWidth, img.naturalHeight)
  } finally {
    URL.revokeObjectURL(url)
  }
}
