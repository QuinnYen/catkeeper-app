// 邀請成員彈窗：QR Code ＋ 各種分享方式。要新增方式（Email、其他平台…）就在 actions 加一筆。
import { useEffect, useState, type ComponentType } from 'react'
import { X, Copy, Check, Pin } from 'lucide-react'
import LineIcon from './LineIcon'
import { useI18n } from '../i18n/I18nProvider'
import { buildLineMessages } from '../utils/shareContent'
import BackClose from './BackClose'
import type { ShareContent } from '../utils/shareContent'
import type liffType from '../config/liff'

interface InviteModalProps {
  content: ShareContent
  text: string
  liff?: typeof liffType | null
  onClose: () => void
}

const InviteModal = ({ content, text, liff, onClose }: InviteModalProps) => {
  const { t } = useI18n()
  const { enterUrl: url, title } = content
  const [qr, setQr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let cancelled = false
    // 產生 QR Code 的套件只有開邀請彈窗才需要，用到才下載
    import('qrcode')
      .then(({ default: QRCode }) => QRCode.toDataURL(url, { width: 480, margin: 1, color: { dark: '#3d2b1f', light: '#ffffff' } }))
      .then(dataUrl => { if (!cancelled) setQr(dataUrl) })
      .catch(e => console.warn('QR code generation failed', e))
    return () => { cancelled = true }
  }, [url])

  const canLineShare = !!liff?.isApiAvailable?.('shareTargetPicker')

  // 外部：先自動複製連結，再彈出系統內建分享框（瀏覽器不支援就只複製）
  const externalShare = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      if (!navigator.share) prompt(t('invite.copyPrompt'), url)
    }
    if (!navigator.share) return
    try {
      await navigator.share({ title, text, url })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') console.warn('navigator.share failed', e)
    }
  }

  const lineShare = async () => {
    try {
      await liff!.shareTargetPicker([{ type: 'text', text: `${text}\n${url}` }])
    } catch (e) {
      console.warn('shareTargetPicker failed', e)
    }
  }

  // 貼到群組當入口：不帶「邀請」字眼的卡片，平常進來記帳用（卡片只有 LINE 看得到）
  const entryShare = async () => {
    try {
      await liff!.shareTargetPicker(buildLineMessages(content))
    } catch (e) {
      console.warn('shareTargetPicker failed', e)
    }
  }

  const actions: { key: string; label: string; Icon: ComponentType<{ size?: number; color?: string }>; onClick: () => void }[] = [
    canLineShare && { key: 'line', label: t('invite.shareLine'), Icon: LineIcon, onClick: lineShare },
    canLineShare && { key: 'entry', label: t('invite.shareEntry'), Icon: Pin, onClick: entryShare },
    { key: 'external', label: copied ? t('invite.copied') : t('invite.copyLink'), Icon: copied ? Check : Copy, onClick: externalShare },
  ].filter((a): a is Exclude<typeof a, false> => !!a)

  return (
    <div
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
    >
      <BackClose onClose={onClose} />
      <div
        onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, background: 'var(--cs-card)', borderRadius: '20px 20px 0 0', padding: 20, paddingBottom: 28 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--cs-text)' }}>{t('invite.title')}</div>
          <button onClick={onClose} aria-label={t('invite.close')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex' }}>
            <X size={20} color="var(--cs-text-sub)" />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: 18 }}>
          <div style={{ width: 200, height: 200, borderRadius: 6, border: '0.5px solid var(--cs-border)', background: 'var(--cs-card)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {qr
              ? <img src={qr} alt={t('invite.qrAlt')} style={{ width: '100%', height: '100%' }} />
              : <span style={{ fontSize: 12, color: 'var(--cs-text-sub)' }}>{t('invite.generating')}</span>}
          </div>
          <div style={{ fontSize: 12, color: 'var(--cs-text-sub)', marginTop: 8 }}>{t('invite.scanHint')}</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {actions.map(({ key, label, Icon, onClick }) => (
            <button
              key={key}
              onClick={onClick}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 6, border: '0.5px solid var(--cs-border)', background: 'var(--cs-soft)', fontSize: 14, color: 'var(--cs-text)', cursor: 'pointer', textAlign: 'left' }}
            >
              <Icon size={18} color="var(--cs-rc-stamp)" />{label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export default InviteModal
