// 掃描收款 QR Code：開相機即時辨識，也可以從相簿選圖（相機被拒、LINE 內建瀏覽器不支援時的備案）。解出文字後呼叫 onResult(text)。
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Image as ImageIcon, X } from 'lucide-react'
import Modal, { centerStyle } from './Modal'
import { useI18n } from '../i18n/I18nProvider'
import { decodeQrFromImageFile, decodeQrFromSource, QR_MAX_LENGTH } from '../utils/qrDecode'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'


interface QrScanProps { onResult: (text: string) => void; onClose: () => void }

// 相機畫面放在彈窗裡面的元件：彈窗內容比外層晚一步掛上，開相機時 <video> 要已經存在
const QrScanBody = ({ onResult, onClose }: QrScanProps) => {
  const { t } = useI18n()
  const videoRef = useRef<HTMLVideoElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [cameraOn, setCameraOn] = useState(false)

  const accept = (text: string) => {
    if (!text) return false
    if (text.length > QR_MAX_LENGTH) { setError(t('pay.qr.tooLong')); return false }
    onResult(text)
    return true
  }

  useEffect(() => {
    let stream: MediaStream | undefined
    let timer: ReturnType<typeof setInterval> | undefined
    let stopped = false
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError(t('pay.qr.noCamera')); return }
      try {
        // 解析度太低（預設常是 640x480）時小字的收款碼看不清楚、也不容易對焦，所以要求 720p 以上
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      } catch {
        setError(t('pay.qr.noCamera'))
        return
      }
      if (stopped) { stream.getTracks().forEach(tr => tr.stop()); return }
      // 有支援的裝置要求連續自動對焦（Android Chrome）；不支援就維持預設
      const track = stream.getVideoTracks()[0]
      const caps = (track?.getCapabilities?.() ?? {}) as { focusMode?: string[] }
      if (caps.focusMode?.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {})
      const video = videoRef.current!
      video.srcObject = stream
      await video.play().catch(() => {})
      setCameraOn(true)
      let busy = false
      timer = setInterval(async () => {
        if (busy || !video.videoWidth) return
        busy = true
        try {
          const text = await decodeQrFromSource(video, video.videoWidth, video.videoHeight)
          if (text && !stopped && accept(text)) stopped = true
        } catch { /* 這一格解不出來，等下一格 */ }
        busy = false
      }, 250)
    }
    start()
    return () => {
      stopped = true
      clearInterval(timer)
      stream?.getTracks().forEach(tr => tr.stop())
    }
    // accept 只用到 onResult 與 t；掃描迴圈只在開啟時建立一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    try {
      const text = await decodeQrFromImageFile(file)
      if (!text) setError(t('pay.qr.notFound'))
      else accept(text)
    } catch {
      setError(t('pay.qr.notFound'))
    }
  }

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <div style={{ flex: 1, fontSize: 14, fontWeight: 500, color: 'var(--cs-text)' }}>{t('pay.qr.scanTitle')}</div>
        <IconButton onClick={onClose} aria-label={t('common.cancel')}><X size={18} color="var(--cs-text-sub)" /></IconButton>
      </div>
      <div style={{ position: 'relative', background: '#000', borderRadius: 6, aspectRatio: '1 / 1', overflow: 'hidden', display: cameraOn ? 'block' : 'none' }}>
        <video ref={videoRef} playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
      {!cameraOn && !error && <div style={{ fontSize: 13, color: 'var(--cs-text-sub)', textAlign: 'center', padding: '24px 0' }}>{t('pay.qr.starting')}</div>}
      {error && <div style={{ fontSize: 12, color: 'var(--cs-danger)' }}>{error}</div>}
      <div style={{ fontSize: 11, color: 'var(--cs-text-mute)' }}>{t('pay.qr.hint')}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button variant="outline" size="lg" style={{ flex: 1 }} onClick={() => fileRef.current?.click()}><ImageIcon size={16} />{t('pay.qr.pickImage')}</Button>
      </div>
      <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} style={{ display: 'none' }} />
    </>
  )
}

// busy：點遮罩不關閉（避免掃描中誤觸）
const QrScanModal = (props: QrScanProps) => {
  const { t } = useI18n()
  return (
    <Modal onClose={props.onClose} label={t('pay.qr.scanTitle')} busy zIndex={300} style={{ ...centerStyle(360), background: 'var(--cs-card)', borderRadius: 6, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <QrScanBody {...props} />
    </Modal>
  )
}

export default QrScanModal
