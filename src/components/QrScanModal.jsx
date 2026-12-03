// 掃描收款 QR Code：開相機即時辨識，也可以從相簿選圖（相機被拒、LINE 內建瀏覽器不支援時的備案）。解出文字後呼叫 onResult(text)。
import { useEffect, useRef, useState } from 'react'
import { Image as ImageIcon, X } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'
import { decodeQrFromImageFile, decodeQrFromSource, QR_MAX_LENGTH } from '../utils/qrDecode'

const btn = { flex: 1, padding: '11px 0', borderRadius: 6, border: '0.5px solid var(--cs-border)', background: 'var(--cs-card)', color: 'var(--cs-text)', fontSize: 14, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }

const QrScanModal = ({ onResult, onClose }) => {
  const { t } = useI18n()
  const videoRef = useRef(null)
  const fileRef = useRef(null)
  const [error, setError] = useState('')
  const [cameraOn, setCameraOn] = useState(false)

  const accept = (text) => {
    if (!text) return false
    if (text.length > QR_MAX_LENGTH) { setError(t('pay.qr.tooLong')); return false }
    onResult(text)
    return true
  }

  useEffect(() => {
    let stream
    let timer
    let stopped = false
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError(t('pay.qr.noCamera')); return }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      } catch {
        setError(t('pay.qr.noCamera'))
        return
      }
      if (stopped) { stream.getTracks().forEach(tr => tr.stop()); return }
      const video = videoRef.current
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

  const handleFile = async (e) => {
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
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: 'var(--cs-card)', borderRadius: 6, width: '100%', maxWidth: 360, padding: 16, display: 'flex', flexDirection: 'column', gap: 12, boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div style={{ flex: 1, fontSize: 14, fontWeight: 500, color: 'var(--cs-text)' }}>{t('pay.qr.scanTitle')}</div>
          <button onClick={onClose} aria-label={t('common.cancel')} style={{ background: 'none', border: 'none', padding: 4, cursor: 'pointer', display: 'flex' }}><X size={18} color="var(--cs-text-sub)" /></button>
        </div>
        <div style={{ position: 'relative', background: '#000', borderRadius: 6, aspectRatio: '1 / 1', overflow: 'hidden', display: cameraOn ? 'block' : 'none' }}>
          <video ref={videoRef} playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </div>
        {!cameraOn && !error && <div style={{ fontSize: 13, color: 'var(--cs-text-sub)', textAlign: 'center', padding: '24px 0' }}>{t('pay.qr.starting')}</div>}
        {error && <div style={{ fontSize: 12, color: 'var(--cs-danger)' }}>{error}</div>}
        <div style={{ fontSize: 11, color: 'var(--cs-text-mute)' }}>{t('pay.qr.hint')}</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => fileRef.current?.click()} style={btn}><ImageIcon size={16} />{t('pay.qr.pickImage')}</button>
        </div>
        <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} style={{ display: 'none' }} />
      </div>
    </div>
  )
}

export default QrScanModal
